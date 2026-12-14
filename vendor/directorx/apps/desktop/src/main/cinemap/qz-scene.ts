import { randomUUID } from "node:crypto";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";
import { PNG } from "pngjs";
import { StageMeshStore } from "@dx/local-core";
import {
  createObject,
  createScene,
  validateScene,
  type PropMaterial,
  type SceneDocument,
  type StageMeshData,
  type Vec3,
} from "@dx/previs";
import type { CinemapProgress } from "../../shared/cinemap";
import type { CinemapBundledInput } from "./bundled";
import type { CinemapPreparedScene } from "./worker";

interface ArchiveEntry {
  id: string;
  name: string;
  description: string;
  scope: string;
  camera?: { position: number[]; target: number[]; fov: number; near?: number; far?: number };
}
type Image = NonNullable<StageMeshData["diffuseMaps"]>[number];
type SourceMaterial = T.MeshStandardMaterial;
const round = (n: number) => Math.round(n * 1e6) / 1e6;

async function loadScene(bytes: Buffer) {
  if (
    bytes.length < 28 ||
    bytes.toString("ascii", 0, 4) !== "glTF" ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length ||
    bytes.toString("ascii", 16, 20) !== "JSON"
  )
    throw Error("Invalid archived GLB");
  const end = 20 + bytes.readUInt32LE(12);
  if (end + 8 > bytes.length || bytes.toString("ascii", end + 4, end + 8) !== "BIN\0")
    throw Error("Missing scene geometry");
  const meta = JSON.parse(bytes.toString("utf8", 20, end));
  if (
    meta.buffers?.some((b: { uri?: string }) => b.uri !== undefined) ||
    meta.images?.some(
      (i: { uri?: string; bufferView?: number }) => i.uri !== undefined || !Number.isInteger(i.bufferView),
    )
  )
    throw Error("Scene contains external files");
  const manager = new T.LoadingManager();
  manager.setURLModifier(() => {
    throw Error("External scene resource");
  });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const images = new Map<number, Image>();
  loader.register(() => ({
    name: "DirectorXEmbeddedImages",
    loadTexture: async (index) => {
      const image = meta.images?.[meta.textures[index]?.source],
        view = meta.bufferViews[image?.bufferView];
      if (!view || image.mimeType !== "image/png" || view.buffer !== 0)
        throw Error("Unsupported embedded scene image");
      const sampler = meta.samplers?.[meta.textures[index].sampler];
      const offset = end + 8 + (view.byteOffset ?? 0);
      const png = bytes.subarray(offset, offset + view.byteLength);
      if (png.length < 24 || png.readUInt32BE(16) > 2048 || png.readUInt32BE(20) > 2048)
        throw Error("Invalid scene image size");
      // Some exported bufferViews include the GLB four-byte alignment padding after IEND.
      const trailer = Buffer.from("0000000049454e44ae426082", "hex");
      const lastChunk = png.lastIndexOf(trailer);
      if (lastChunk < 0 || png.length - lastChunk - trailer.length > 3) throw Error("Invalid embedded PNG");
      const { width, height, data } = PNG.sync.read(png.subarray(0, lastChunk + trailer.length));
      images.set(index, {
        width,
        height,
        rgba: data.toString("base64"),
        repeatS: sampler?.wrapS !== 33071,
        repeatT: sampler?.wrapT !== 33071,
      });
      const texture = new T.Texture();
      texture.userData.index = index;
      return texture;
    },
  }));
  const gltf = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  gltf.scene.updateMatrixWorld(true);
  return { root: gltf.scene, images };
}

function triangles(mesh: T.Mesh) {
  const attr = mesh.geometry.index ?? mesh.geometry.getAttribute("position");
  return Math.floor(attr.count / 3) * (mesh instanceof T.InstancedMesh ? mesh.count : 1);
}

/** Preserve named sets as editable objects. Split the editor's organizational folders into their children. */
function namedSets(root: T.Object3D) {
  const sets: T.Object3D[] = [];
  function collect(node: T.Object3D) {
    if (
      node === root ||
      (!(node instanceof T.Mesh) &&
        (/^(场景|地面系统|地形系统|地面|地块|水面系统|terrain_tiles|ground_tiles|Scene)$/iu.test(node.name) ||
          (node.children.length > 1 && node.children.every((child) => /^\d{3}_/.test(child.name))) ||
          (node.children.length > 64 && !node.userData.objectId)))
    ) {
      node.children.forEach(collect);
    } else {
      let hasMesh = false;
      node.traverseVisible((child) => {
        if (child instanceof T.Mesh) hasMesh = true;
      });
      if (hasMesh) sets.push(node);
    }
  }
  collect(root);
  return sets;
}

interface Faces {
  source: T.Mesh;
  material: SourceMaterial;
  indices: Uint32Array;
}
function faceReader(ratio: number) {
  const cache = new WeakMap<T.BufferGeometry, Uint32Array>();
  return (mesh: T.Mesh): Faces => {
    const geometry = mesh.geometry,
      position = geometry.getAttribute("position");
    let indices = cache.get(geometry);
    if (!indices) {
      indices = geometry.index
        ? Uint32Array.from(geometry.index.array)
        : Uint32Array.from({ length: position.count }, (_, i) => i);
      if (indices.length % 3 !== 0) throw Error("Scene mesh is not triangulated");
      if (ratio < 1 && indices.length > 48) {
        const positions = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i++)
          positions.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
        const count = Math.max(48, Math.floor((indices.length * ratio) / 3) * 3);
        const [reduced] = MeshoptSimplifier.simplify(indices, positions, 3, count, 0.02);
        if (reduced.length) indices = reduced;
      }
      cache.set(geometry, indices);
    }
    // Each GLTFLoader child represents a single glTF primitive with its own material.
    if (Array.isArray(mesh.material)) throw Error("Unsupported scene primitive material array");
    return { source: mesh, material: mesh.material as SourceMaterial, indices };
  };
}

class ScenePart {
  readonly mesh: StageMeshData = {
    format: "moss.stage-mesh/1",
    positions: [],
    indices: [],
    materials: [],
    groups: [],
  };
  readonly bounds = new T.Box3();
  private normals: number[] = [];
  private colors: number[] = [];
  private uvs: number[] = [];
  private maps: Image[] = [];
  private materialSlots = new Map<string, number>();
  private perMaterial: number[][] = [];
  private hasColor = false;
  private hasNormals = true;
  readonly point = new T.Vector3();
  readonly normal = new T.Vector3();
  constructor(private images: Map<number, Image>) {}

  add(faces: Faces, matrix: T.Matrix4, start: number, end: number, materialKey: string, tint?: T.Color) {
    const { mesh } = this,
      geo = faces.source.geometry;
    let slot = this.materialSlots.get(materialKey);
    if (slot === undefined) {
      const source = faces.material,
        c = source.color ?? new T.Color(0xffffff);
      const mat: PropMaterial = {
        name: (source.name || "Material").slice(0, 256),
        color: c.toArray().map(round),
        roughness: source.roughness ?? 1,
        metalness: source.metalness ?? 0,
        opacity: source.opacity,
        clearcoat: 0,
        clearcoatRoughness: 1,
      };
      slot = mesh.materials.push(mat) - 1;
      this.materialSlots.set(materialKey, slot);
      this.maps.push(source.map ? (this.images.get(source.map.userData.index) ?? null) : null);
      this.perMaterial.push([]);
    }
    const idx = this.perMaterial[slot]!,
      pos = geo.getAttribute("position"),
      norm = geo.getAttribute("normal"),
      color = geo.getAttribute("color"),
      uv = geo.getAttribute("uv");
    this.hasColor ||= Boolean(color || tint);
    this.hasNormals &&= Boolean(norm);
    const mapping = new Map<number, number>(),
      normalMatrix = new T.Matrix3().getNormalMatrix(matrix),
      mirrored = matrix.determinant() < 0;
    const corner = (original: number) => {
      const found = mapping.get(original);
      if (found !== undefined) return found;
      const next = mesh.positions.length / 3;
      mapping.set(original, next);
      this.point.fromBufferAttribute(pos, original).applyMatrix4(matrix);
      this.bounds.expandByPoint(this.point);
      mesh.positions.push(this.point.x, this.point.y, this.point.z);
      if (norm) {
        this.normal.fromBufferAttribute(norm, original).applyNormalMatrix(normalMatrix);
        this.normals.push(this.normal.x, this.normal.y, this.normal.z);
      }
      this.colors.push(
        Math.round(255 * (color?.getX(original) ?? 1) * (tint?.r ?? 1)),
        Math.round(255 * (color?.getY(original) ?? 1) * (tint?.g ?? 1)),
        Math.round(255 * (color?.getZ(original) ?? 1) * (tint?.b ?? 1)),
      );
      this.uvs.push(round(uv?.getX(original) ?? 0), round(uv?.getY(original) ?? 0));
      return next;
    };
    for (let i = start; i < end; i += 3) {
      const a = corner(faces.indices[i]!),
        b = corner(faces.indices[i + 1]!),
        c = corner(faces.indices[i + 2]!);
      idx.push(a, mirrored ? c : b, mirrored ? b : c);
    }
  }
  save(
    scene: SceneDocument,
    name: string,
    store: StageMeshStore,
    assets: Map<string, string>,
    origin: string,
  ) {
    const { mesh } = this;
    if (!mesh.materials.length) return;
    const size = this.bounds.getSize(new T.Vector3()).max(new T.Vector3(0.00011, 0.00011, 0.00011)),
      center = this.bounds.getCenter(new T.Vector3());
    for (let i = 0; i < mesh.positions.length; i += 3) {
      this.point.fromArray(mesh.positions, i).sub(center).divide(size);
      mesh.positions[i] = round(this.point.x);
      mesh.positions[i + 1] = round(this.point.y);
      mesh.positions[i + 2] = round(this.point.z);
      if (this.hasNormals) {
        this.normal.fromArray(this.normals, i).multiply(size).normalize();
        this.normals[i] = round(this.normal.x);
        this.normals[i + 1] = round(this.normal.y);
        this.normals[i + 2] = round(this.normal.z);
      }
    }
    for (const [slot, indices] of this.perMaterial.entries()) {
      mesh.groups.push({ start: mesh.indices.length, count: indices.length, materialIndex: slot });
      for (const id of indices) mesh.indices.push(id);
    }
    if (this.hasNormals) mesh.normals = this.normals;
    if (this.hasColor) mesh.vertexColors = Buffer.from(this.colors).toString("base64");
    if (this.maps.some(Boolean)) {
      mesh.diffuseMaps = this.maps;
      mesh.uvs = this.uvs;
    }
    const { hash } = store.importMesh(mesh);
    let assetId = assets.get(hash);
    if (!assetId) {
      assetId = randomUUID();
      assets.set(hash, assetId);
      scene.meshAssets!.push({ id: assetId, name, source: origin, hash });
    }
    const object = createObject("box", name);
    object.size = size.toArray();
    object.transform.position = center.toArray();
    object.assetId = assetId;
    scene.objects.push(object);
  }
}

export async function prepareQzScene(
  bytes: Buffer,
  input: Omit<CinemapBundledInput, "bundleRoot">,
  entry: ArchiveEntry,
  progress: (p: CinemapProgress) => void,
): Promise<CinemapPreparedScene> {
  const { root, images } = await loadScene(bytes);
  const sets = namedSets(root);
  if (!sets.length) throw Error("Archive contains no visible mesh");
  let triangleCount = 0;
  for (const set of sets)
    set.traverseVisible((node) => {
      if (node instanceof T.Mesh) triangleCount += triangles(node);
    });
  const ratio = Math.min(1, 650_000 / triangleCount);
  await MeshoptSimplifier.ready;
  const facesFor = faceReader(ratio),
    scene = createScene(entry.name, input.sceneId),
    assets = new Map<string, string>();
  scene.environment.groundVisible = false;
  scene.meshAssets = [];
  const store = new StageMeshStore(input.geometryRoot);
  const allBounds = new T.Box3(),
    world = new T.Matrix4(),
    transform = new T.Matrix4(),
    tint = new T.Color();
  const origin = "Cinemap archive / " + entry.id;
  let part = new ScenePart(images),
    used = 0,
    lastName = "";
  const flush = () => {
    if (used) {
      part.save(scene, lastName, store, assets, origin);
      allBounds.union(part.bounds);
    }
    part = new ScenePart(images);
    used = 0;
  };
  // Bound the document object count even for archives containing thousands of individual set pieces.
  const groupSize = Math.ceil(sets.length / 1000);
  for (const [i, set] of sets.entries()) {
    if (i % groupSize === 0) {
      flush();
      lastName = (set.userData.name || set.name || entry.name).slice(0, 220);
    }
    set.traverseVisible((node) => {
      if (!(node instanceof T.Mesh)) return;
      const faces = facesFor(node),
        instances = node instanceof T.InstancedMesh ? node.count : 1;
      const key = faces.material.uuid;
      for (let j = 0; j < instances; j++) {
        if (node instanceof T.InstancedMesh) {
          node.getMatrixAt(j, transform);
          world.multiplyMatrices(node.matrixWorld, transform);
        } else world.copy(node.matrixWorld);
        const color =
          node instanceof T.InstancedMesh && node.instanceColor
            ? (node.getColorAt(j, tint), tint)
            : undefined;
        for (let start = 0; start < faces.indices.length; ) {
          if (used >= 75_000 || part.mesh.materials.length >= 128) flush();
          const end = Math.min(faces.indices.length, start + 75_000 - used);
          part.add(faces, world, start, end, key, color);
          used += end - start;
          start = end;
        }
      }
    });
    if (i % 10 === 0 || i === sets.length - 1)
      progress({
        stage: "objects",
        message: "准备场景模型",
        current: i + 1,
        total: sets.length,
        templateId: entry.id,
      });
  }
  flush();
  const camera = scene.cameras[0]!,
    radius = allBounds.getSize(new T.Vector3()).length(),
    center = allBounds.getCenter(new T.Vector3());
  camera.target = entry.camera ? (entry.camera.target.slice(0, 3) as Vec3) : center.toArray();
  camera.position = entry.camera
    ? (entry.camera.position.slice(0, 3) as Vec3)
    : center
        .clone()
        .add(new T.Vector3(0.65, 0.5, 0.65).multiplyScalar(Math.max(radius, 1)))
        .toArray();
  camera.fov = entry.camera?.fov ?? 45;
  camera.near = T.MathUtils.clamp(entry.camera?.near ?? camera.near, .005, 10);
  camera.far = Math.max(
    1000,
    entry.camera?.far ?? 0,
    2 * radius + new T.Vector3(...camera.position).distanceTo(center),
  );
  validateScene(scene);
  const warnings = ratio < 1 ? ["已为实时预演简化高密度网格。"] : [];
  return { scene, warnings, stats: { objects: scene.objects.length, meshes: scene.meshAssets.length } };
}
