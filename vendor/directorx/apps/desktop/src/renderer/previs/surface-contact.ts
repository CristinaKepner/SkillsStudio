import * as THREE from "three";
import { MeshBVH, type HitPointInfo } from "three-mesh-bvh";
import type { SurfaceContactRequest, SurfaceContactSample, SurfaceTargetPart } from "@dx/contracts";
import { evaluateScene, type SceneDocument, type StageMeshData } from "@dx/previs";
import { ProgramProjection } from "./projection";

type ContactInput = Pick<SurfaceContactRequest, "actorId" | "sourcePart" | "target" | "shotId" | "timesUs" | "toleranceM">;
type Region = Exclude<SurfaceTargetPart, "body" | "torso">;
type Surface = { geometry: THREE.BufferGeometry; skinned: boolean };
const triangleRegions = new WeakMap<THREE.BufferGeometry, Map<Region, number[]>>();
const triangleLimit = 200_000;
const identity = new THREE.Matrix4();

function boneRegion(name: string): Region | undefined {
  if (/^(left|right)(Hand|Thumb|Index|Middle|Ring|Pinky)/.test(name)) return name.startsWith("left") ? "leftHand" : "rightHand";
  if (/^(left|right)LowerArm$/.test(name)) return name.startsWith("left") ? "leftForearm" : "rightForearm";
  if (/^(left|right)(Foot|Toe)/.test(name)) return name.startsWith("left") ? "leftFoot" : "rightFoot";
  if (/^(pelvis|spine)$/.test(name)) return "pelvis";
  if (/^(spine1|torso|(?:left|right)Shoulder)$/.test(name)) return "chest";
  if (/^(neck|head|headTop)$/.test(name)) return "head";
  return undefined;
}

function regionsOf(mesh: THREE.SkinnedMesh): Map<Region, number[]> {
  const { geometry } = mesh;
  const cached = triangleRegions.get(geometry);
  if (cached) return cached;
  const parts = new Map<Region, number[]>();
  const bones = mesh.skeleton.bones.map(bone => boneRegion(bone.name));
  const skinIndex = geometry.getAttribute("skinIndex");
  const skinWeight = geometry.getAttribute("skinWeight");
  const positions = geometry.getAttribute("position");
  const dominant = Array.from({ length: positions.count }, (_, i) => {
    let largest = 0, part: Region | undefined;
    for (let component = 0; component < 4; component++) {
      const weight = skinWeight.getComponent(i, component);
      if (weight > largest) {
        largest = weight;
        part = bones[skinIndex.getComponent(i, component)];
      }
    }
    return part;
  });
  const { index } = geometry;
  for (let t = 0; t < (index?.count ?? positions.count); t += 3) {
    const a = dominant[index?.getX(t) ?? t], b = dominant[index?.getX(t + 1) ?? t + 1], c = dominant[index?.getX(t + 2) ?? t + 2];
    const part = a === b || a === c ? a : b === c ? b : undefined;
    if (!part) continue;
    const list = parts.get(part) ?? [];
    list.push(t);
    parts.set(part, list);
  }
  triangleRegions.set(geometry, parts);
  return parts;
}

/** Bake only the selected anatomical region, using the same vertex deformation as the renderer. */
function bakeSurface(root: THREE.Object3D, part?: SurfaceTargetPart): Surface | "surface-too-large" | undefined {
  const positions: number[] = [], indices: number[] = [];
  const position = new THREE.Vector3();
  let skinned = false, tooLarge = false;
  root.traverseVisible(object => {
    if (tooLarge || !(object instanceof THREE.Mesh)) return;
    const mesh = object;
    const isSkin = mesh instanceof THREE.SkinnedMesh;
    if (part && part !== "body" && !isSkin) return;
    skinned ||= isSkin;
    const { index } = object.geometry;
    const vertexCount = object.geometry.getAttribute("position").count;
    const all = (index?.count ?? vertexCount) / 3;
    const regions = isSkin && part && part !== "body" ? regionsOf(mesh) : undefined;
    const selected = part === "torso"
      ? [...regions?.get("chest") ?? [], ...regions?.get("pelvis") ?? []]
      : regions && part && part !== "body" ? regions.get(part) ?? [] : undefined;
    if (indices.length / 3 + (selected?.length ?? all) > triangleLimit) { tooLarge = true; return; }
    const remap = new Int32Array(vertexCount).fill(-1);
    function appendVertex(corner: number) {
      const old = index?.getX(corner) ?? corner;
      if (remap[old]! === -1) {
        mesh.getVertexPosition(old, position).applyMatrix4(mesh.matrixWorld);
        remap[old] = positions.length / 3;
        positions.push(position.x, position.y, position.z);
      }
      indices.push(remap[old]!);
    }
    const mirrored = object.matrixWorld.determinant() < 0;
    for (let i = 0; i < (selected?.length ?? all); i++) {
      const t = selected?.[i] ?? i * 3;
      appendVertex(t);
      appendVertex(t + (mirrored ? 2 : 1));
      appendVertex(t + (mirrored ? 1 : 2));
    }
  });
  if (tooLarge) return "surface-too-large";
  if (!indices.length) return undefined;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return { geometry, skinned };
}

function containsSourceVertex(target: MeshBVH, source: THREE.BufferGeometry): boolean {
  const box = target.getBoundingBox(new THREE.Box3());
  const points = source.getAttribute("position");
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(.807, .429, .401).normalize());
  for (let i = 0; i < points.count; i++) {
    ray.origin.fromBufferAttribute(points, i);
    if (!box.containsPoint(ray.origin)) continue;
    const hits = target.raycast(ray, THREE.DoubleSide).map(hit => hit.distance).sort((a, b) => a - b);
    // Shared triangle edges can contribute duplicate hits at exactly the same distance.
    const crossings = hits.filter((v, i) => i === 0 || v - hits[i - 1]! > 1e-7).length;
    if (crossings % 2) return true;
  }
  return false;
}

function compareSurfaces(source: Surface, target: Surface, timeUs: number, toleranceM: number, closedPrimitive: boolean): SurfaceContactSample {
  const sourceBvh = new MeshBVH(source.geometry);
  source.geometry.boundsTree = sourceBvh;
  const targetBvh = new MeshBVH(target.geometry);
  const sourceHit = {} as HitPointInfo;
  const hit = targetBvh.closestPointToGeometry(source.geometry, identity, undefined, sourceHit, 1e-8);
  if (!hit) return { timeUs, status: "unavailable", reason: "empty-surface" };
  const { geometry } = target;
  const position = geometry.getAttribute("position"), index = geometry.getIndex()!;
  const triangle = new THREE.Triangle(...([0, 1, 2].map(corner =>
    new THREE.Vector3().fromBufferAttribute(position, index.getX(hit.faceIndex * 3 + corner)),
  ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]));
  return {
    timeUs,
    status: hit.distance <= 1e-8 ? "intersects"
      : closedPrimitive && containsSourceVertex(targetBvh, source.geometry) ? "contained"
      : hit.distance <= toleranceM ? "near" : "separated",
    distanceM: hit.distance,
    sourcePoint: sourceHit.point.toArray(),
    targetPoint: hit.point.toArray(),
    targetNormal: triangle.getNormal(new THREE.Vector3()).toArray(),
    targetGeometry: target.skinned ? "skinned" : "mesh",
  };
}

export function sampleSurfaceContact(scene: SceneDocument, request: ContactInput, meshes: ReadonlyMap<string, StageMeshData>) {
  const target = request.target.kind === "object" ? request.target : undefined;
  const toleranceM = request.toleranceM ?? .015;
  const projection = new ProgramProjection();
  const projectedScene = { ...scene, objects: scene.objects.filter(o => o.id === request.actorId || o.id === target?.objectId) };
  try {
    projection.setMeshes(meshes, projectedScene);
    const samples: SurfaceContactSample[] = request.timesUs.map(timeUs => {
      const frame = evaluateScene(scene, timeUs, { shotId: request.shotId });
      const visible = frame.objects.filter(o => o.visible && (o.id === request.actorId || o.id === target?.objectId));
      const actor = visible.find(o => o.id === request.actorId), counterpart = visible.find(o => o.id === target?.objectId);
      if (!actor || (target ? !counterpart : !frame.environment.groundVisible)) return { timeUs, status: "unavailable", reason: "not-visible" };
      if (counterpart?.assetId && scene.meshAssets?.some(a => a.id === counterpart.assetId) && !meshes.has(counterpart.assetId))
        return { timeUs, status: "unavailable", reason: "missing-mesh" };
      projection.update({ ...frame, objects: visible, lights: [], environment: {
        ...frame.environment, atmosphere: undefined, groundVisible: !target && frame.environment.groundVisible,
      } });
      const actorRoot = projection.instances.get(actor.id)!;
      const targetRoot = target ? projection.instances.get(target.objectId)! : projection.groundSurface!;
      if (!actorRoot.getObjectByName("Alpha mannequin") ||
          (target?.part && target.part !== "body" && !targetRoot.getObjectByName("Alpha mannequin")))
        return { timeUs, status: "unavailable", reason: "not-skinned" };
      const source = bakeSurface(actorRoot, request.sourcePart);
      const surface = bakeSurface(targetRoot, target?.part);
      try {
        if (source === "surface-too-large" || surface === "surface-too-large")
          return { timeUs, status: "unavailable", reason: "surface-too-large" };
        if (!source || !surface) return { timeUs, status: "unavailable", reason: "empty-surface" };
        const closedPrimitive = !!counterpart && !counterpart.assetId && ["box", "sphere", "cylinder"].includes(counterpart.kind);
        return compareSurfaces(source, surface, timeUs, toleranceM, closedPrimitive);
      } finally {
        if (source && source !== "surface-too-large") source.geometry.dispose();
        if (surface && surface !== "surface-too-large") surface.geometry.dispose();
      }
    });
    return { toleranceM, samples };
  } finally {
    projection.dispose();
  }
}
