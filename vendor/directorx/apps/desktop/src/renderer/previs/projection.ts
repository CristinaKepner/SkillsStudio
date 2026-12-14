import * as THREE from "three";
import { applyLightPose, createStageEmitter } from "./stage-lights";
import {
  LIGHT_SHAPE,
  evaluateAtmosphere,
  terrainAssetKind,
  getStagePathPreset,
  type StageAtmosphere,
  type CameraFocus,
  evaluateProgram,
  evaluatePreview,
  getPropMesh,
  isMotionCompatibleCharacter,
  shorelineMeshes,
  shorelineVertexColors,
  type EvaluatedScene,
  type PreviewSample,
  type WhiteModelTier,
  type SceneDocument,
  type Vec3,
  type PropMesh,
  type StageMeshData,
  type StageLight,
} from "@dx/previs";
import { LensDepthRenderer } from "./lens-depth-renderer";
import { AtmosphereView } from "./atmosphere-view";
import { terrainPaintTextures } from "./terrain-paint-material";
import { bakeFlatModelingNormals } from "./modeling-normals";
import { CharacterRigMesh } from "./character-rig";
import { SimpleCharacterRigMesh } from "./simple-character-rig";
import { L2Mannequin, isL2MannequinGeometry } from "./l2-mannequin";
import { reportGraphicsAdapter } from "./graphics";

/** Insert the filtered biome colour before any user paint is composited over it. */
function applyShoreColor(material: THREE.MeshPhysicalMaterial) {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-shore";
  const enabled = { value: 1 };
  material.userData.shoreColor = enabled;
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.uniforms.shoreColorEnabled = enabled;
    shader.vertexShader = "attribute vec4 shoreColor; varying vec4 vShoreColor;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvShoreColor = shoreColor;");
    shader.fragmentShader = "varying vec4 vShoreColor; uniform float shoreColorEnabled;\n" +
      shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb = diffuseColor.rgb * (1.0 - vShoreColor.a * shoreColorEnabled) + vShoreColor.rgb * shoreColorEnabled;`);
  };
}

function decodeBytes(encoded: string) {
  return Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
}

/** Evaluated content carries the same character colors into editing, clean previews and export. */
export class ProgramProjection {
  readonly scene = new THREE.Scene();
  readonly instances = new Map<string, THREE.Group>();
  groundSurface: THREE.Mesh | undefined;
  private optics = new LensDepthRenderer();
  private weather = new AtmosphereView();
  private weatherSurfaces = new Set<string>();
  private content = new THREE.Group();
  private lights = new Map<string, THREE.Light>();
  private characters = new Map<string, { root: THREE.Group; rig: CharacterRigMesh | L2Mannequin | SimpleCharacterRigMesh;
    tier: WhiteModelTier; material: THREE.MeshStandardMaterial }>();
  private props = new Map<string, { weatherSurface: boolean; assetId: string; source: PropMesh | StageMeshData; root: THREE.Group; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial[]> }>();
  private meshes: ReadonlyMap<string, StageMeshData> = new Map();
  /** Build-in animation: object id → start time (ms). Pieces drop into place one after another. */
  private reveal = new Map<string, number>();
  private revealTotal = 0;
  private revealName = "";
  private geometries = new Map<PropMesh | StageMeshData, { geometry: THREE.BufferGeometry; users: number; paint?: ReturnType<typeof terrainPaintTextures>; maps?: (THREE.DataTexture | null)[] }>();
  constructor() {
    this.scene.add(this.content, this.weather.root);
  }
  private surfaceInputs?: { meshes?: ReadonlyMap<string, StageMeshData>; scene?: SceneDocument };
  setMeshes(meshes?: ReadonlyMap<string, StageMeshData>, scene?: SceneDocument): void {
    if (this.surfaceInputs?.meshes === meshes && this.surfaceInputs?.scene === scene) return;
    this.meshes = meshes && scene ? shorelineMeshes(scene, meshes) : meshes ?? new Map();
    if (this.surfaceInputs?.scene !== scene) {
      const groundAssets = new Set(scene?.meshAssets?.filter(asset => terrainAssetKind(asset) === "terrain").map(asset => asset.id));
      this.weatherSurfaces = new Set(scene?.objects.filter(object => (object.stagePath && getStagePathPreset(object.stagePath.presetId)?.kind === "road")
        || (object.assetId && groundAssets.has(object.assetId))).map(object => object.id));
    }
    this.surfaceInputs = { meshes, scene };
  }
  private releaseProp(id: string): void {
    const prop = this.props.get(id)!;
    prop.root.removeFromParent();
    prop.mesh.material.forEach(material => material.dispose());
    const shared = this.geometries.get(prop.source)!;
    if (--shared.users === 0) { shared.geometry.dispose(); shared.paint?.dispose(); shared.maps?.forEach(map => map?.dispose()); this.geometries.delete(prop.source); }
    this.props.delete(id);
  }
  update(frame: EvaluatedScene, editorColors?: Readonly<Record<string, string>>, atmosphereDraft?: StageAtmosphere): void {
    const objectsById = new Map(frame.objects.map(object => [object.id, object]));
    const l2Mannequins = new Set(L2Mannequin.ready ? frame.objects
      .filter(object => (object.whiteModelTier ?? "L2") === "L2" && isMotionCompatibleCharacter(object))
      .map(object => object.id) : []);
    // A detailed character has dozens of joints. Retain its GPU geometry while scrubbing or playing.
    for (const [id, character] of this.characters) {
      character.root.removeFromParent();
      const object = objectsById.get(id);
      if (object?.kind !== "character" || character.tier !== (object.whiteModelTier ?? "L2")
        || l2Mannequins.has(id) !== (character.rig instanceof L2Mannequin)) {
        disposeTree(character.root); this.characters.delete(id);
      }
    }
    // Library meshes stay on the GPU during playback; replacement/deletion releases them.
    for (const [id, prop] of this.props) {
      prop.root.removeFromParent();
      const object = objectsById.get(id);
      const source = object?.assetId ? this.meshes.get(object.assetId) ?? getPropMesh(object.assetId) : undefined;
      if (!object || object.kind !== "box" || source !== prop.source || this.weatherSurfaces.has(id) !== prop.weatherSurface) {
        this.releaseProp(id);
      }
    }
    disposeTree(this.content);
    this.scene.remove(this.content);
    this.content = new THREE.Group();
    this.scene.add(this.content);
    this.instances.clear();
    this.scene.background = new THREE.Color(frame.environment.background);
    const weather = evaluateAtmosphere(atmosphereDraft ?? frame.environment.atmosphere, frame.timeUs);
    this.weather.update(this.scene, weather);
    this.groundSurface = undefined;
    if (frame.environment.groundVisible) {
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(
          frame.environment.groundSize,
          frame.environment.groundSize,
        ),
        new THREE.MeshStandardMaterial({
          color: frame.environment.groundColor,
          roughness: 1,
        }),
      );
      if (weather) this.weather.dress(ground.material);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.015;
      ground.receiveShadow = true;
      this.content.add(ground);
      this.groundSurface = ground;
    }
    this.lights.clear();
    for (const light of frame.lights) {
      const l = createStageEmitter(light);
      if (weather && (light.type === "ambient" || light.type === "directional")) l.intensity *= weather.ambientScale;
      applyLightPose(l, light);
      if (l instanceof THREE.DirectionalLight || l instanceof THREE.SpotLight) this.content.add(l.target);
      this.content.add(l);
      this.lights.set(light.id, l);
    }
    for (const object of frame.objects) {
      const cached = this.characters.get(object.id);
      const cachedProp = this.props.get(object.id);
      const propGeometry = object.kind === "box" && object.assetId
        ? this.meshes.get(object.assetId) ?? getPropMesh(object.assetId) : undefined;
      // A missing imported asset must never silently become a box in a final video.
      if (object.assetId && frame.meshAssets?.some(asset => asset.id === object.assetId) && !propGeometry)
        throw new Error(`Scene model is not loaded: ${object.name}`);
      const root = cached?.root ?? cachedProp?.root ?? new THREE.Group();
      root.name = object.name;
      root.userData.objectId = object.id;
      root.userData.kind = object.kind;
      root.matrixAutoUpdate = false;
      root.matrix.fromArray(object.worldMatrix);
      root.matrix.decompose(root.position, root.quaternion, root.scale);
      root.visible = object.visible;
      if (this.reveal.has(object.id)) root.userData.revealBase = root.matrix.clone();
      else delete root.userData.revealBase;
      root.updateMatrixWorld(true);
      const material = propGeometry ? undefined : cached?.material ?? new THREE.MeshStandardMaterial({
        color: editorColors?.[object.id] ?? object.color ?? "#d7d6d2",
        roughness: 0.88,
      });
      material?.color.set(editorColors?.[object.id] ?? object.color ?? "#d7d6d2");
      if (object.kind === "character") {
        const tier = object.whiteModelTier ?? "L2";
        const rig = cached?.rig ?? (tier === "L2"
          ? (l2Mannequins.has(object.id) ? L2Mannequin.create(material!) : new CharacterRigMesh(material!))
          : new SimpleCharacterRigMesh(tier, material!));
        if (!cached) {
          root.add(rig);
          root.userData.whiteModelTier = tier;
          this.characters.set(object.id, { root, rig, tier, material: material! });
        }
        if (rig instanceof L2Mannequin) rig.update(object);
        else rig.update(object.joints, root.matrixWorld);
      }
      else if (propGeometry) {
        let mesh = cachedProp?.mesh;
        if (!mesh) {
          let shared = this.geometries.get(propGeometry);
          if (!shared) {
            let geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.Float32BufferAttribute(propGeometry.positions, 3));
            geometry.setIndex(Array.from(propGeometry.indices));
            const { uvs, vertexColors } = propGeometry as StageMeshData;
            if (uvs) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
            if (vertexColors) geometry.setAttribute("color", new THREE.Uint8BufferAttribute(decodeBytes(vertexColors), 3, true));
            const shore = shorelineVertexColors(propGeometry as StageMeshData);
            if (shore) geometry.setAttribute("shoreColor", new THREE.BufferAttribute(shore, 4));
            const normals = (propGeometry as StageMeshData).normals;
            if (normals) geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
            else geometry.computeVertexNormals();
            for (const group of propGeometry.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
            geometry = bakeFlatModelingNormals(geometry, propGeometry.materials);
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();
            const { terrainPaint } = propGeometry as StageMeshData;
            const maps = (propGeometry as StageMeshData).diffuseMaps?.map(image => {
              if (!image) return null;
              const texture = new THREE.DataTexture(decodeBytes(image.rgba), image.width, image.height);
              texture.colorSpace = THREE.SRGBColorSpace;
              texture.wrapS = image.repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
              texture.wrapT = image.repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
              texture.magFilter = THREE.LinearFilter;
              texture.minFilter = THREE.LinearMipmapLinearFilter;
              texture.generateMipmaps = true;
              texture.needsUpdate = true;
              return texture;
            });
            shared = { geometry, users: 0, paint: terrainPaint && terrainPaintTextures(terrainPaint), maps };
            this.geometries.set(propGeometry, shared);
          }
          shared.users++;
          const materials = propGeometry.materials.map((source, index) => new THREE.MeshPhysicalMaterial({
            map: shared!.maps?.[index] ?? null, vertexColors: shared!.geometry.hasAttribute("color"),
            name: source.name,
            color: new THREE.Color().setRGB(source.color[0]!, source.color[1]!, source.color[2]!, THREE.LinearSRGBColorSpace),
            roughness: source.roughness, metalness: source.metalness, opacity: source.opacity,
            transparent: source.opacity < 1, depthWrite: source.opacity === 1,
            clearcoat: source.clearcoat, clearcoatRoughness: source.clearcoatRoughness,
            polygonOffset: !!source.depthBias,
            polygonOffsetFactor: source.depthBias ?? 0,
            polygonOffsetUnits: source.depthBias ?? 0,
            flatShading: !(propGeometry as StageMeshData).normals, side: THREE.DoubleSide,
          }));
          if (shared.paint) materials.forEach(material => shared!.paint!.apply(material));
          if (shared.geometry.hasAttribute("shoreColor")) materials.forEach(applyShoreColor);
          const weatherSurface = this.weatherSurfaces.has(object.id);
          if (weatherSurface) materials.forEach(material => this.weather.dress(material));
          mesh = new THREE.Mesh(shared.geometry, materials);
          root.add(mesh);
          this.props.set(object.id, { weatherSurface, assetId: object.assetId!, source: propGeometry, root, mesh });
        }
        // An explicit object color remains an override; removing it restores the source palette.
        const override = editorColors?.[object.id] ?? object.color;
        mesh.material.forEach((material, index) => {
          const source = propGeometry.materials[index]!;
          if (material.userData.terrainPaintColor) material.userData.terrainPaintColor.value = override ? 0 : 1;
          if (material.userData.shoreColor) material.userData.shoreColor.value = override ? 0 : 1;
          if (override) material.color.set(override);
          else material.color.setRGB(source.color[0]!, source.color[1]!, source.color[2]!, THREE.LinearSRGBColorSpace);
        });
        mesh.scale.fromArray(object.size);
      }
      else if (object.kind !== "group") {
        const [x, y, z] = object.size;
        const geometry =
          object.kind === "sphere"
            ? new THREE.SphereGeometry(0.5, 24, 16)
            : object.kind === "cylinder"
              ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
              : new THREE.BoxGeometry(1, 1, 1);
        const mesh = new THREE.Mesh(geometry, material!);
        mesh.scale.set(x, y, z);
        root.add(mesh);
      } else material?.dispose();
      root.traverse((child) => {
        child.userData.objectId = object.id;
      });
      this.instances.set(object.id, root);
      this.content.add(root);
    }
    this.scene.updateMatrixWorld(true);
  }
  /** Queue pieces to be placed in this order, a beat apart, starting after a short pause. */
  revealObjects(ids: readonly string[], now = performance.now()): void {
    if (!ids.length) return;
    if (!this.reveal.size) this.revealTotal = 0;
    // About five seconds however big the set: a room's pieces one by one, a town's in a quick sweep.
    const gap = Math.max(1, Math.min(380, 5200 / ids.length));
    const begin = Math.max(now + 200, ...[...this.reveal.values()].map(start => start + gap));
    ids.forEach((id, index) => this.reveal.set(id, begin + index * gap));
    this.revealTotal += ids.length;
  }
  get revealing(): boolean { return this.reveal.size > 0; }
  /** Put every queued piece straight into its final place. */
  finishReveal(): void {
    for (const id of this.reveal.keys()) {
      const root = this.instances.get(id), base = root?.userData.revealBase as THREE.Matrix4 | undefined;
      if (!root || !base) continue;
      root.matrix.copy(base);
      root.visible = root.userData.revealVisible ?? root.visible;
      root.updateMatrixWorld(true);
    }
    this.reveal.clear();
  }
  /** Advance the build-in animation; returns the piece being placed and the count so far, or null. */
  tickReveal(now: number): { name: string; done: number; total: number } | null {
    if (!this.reveal.size) return null;
    const DURATION = 520, scratch = new THREE.Matrix4(), lift = new THREE.Matrix4();
    let current: { name: string; start: number } | null = null, pending = 0;
    for (const [id, start] of this.reveal) {
      const root = this.instances.get(id);
      const t = (now - start) / DURATION;
      if (!root) { if (t >= 1) this.reveal.delete(id); else pending++; continue; }
      const base = (root.userData.revealBase ??= root.matrix.clone()) as THREE.Matrix4;
      if (root.userData.revealVisible === undefined) {
        // Pieces hidden at this moment (an actor of a later shot) are not announced or animated.
        if (!root.visible) { this.reveal.delete(id); this.revealTotal--; delete root.userData.revealBase; continue; }
        root.userData.revealVisible = true;
      }
      if (t >= 1) {
        root.matrix.copy(base);
        root.visible = root.userData.revealVisible;
        delete root.userData.revealBase; delete root.userData.revealVisible;
        root.updateMatrixWorld(true);
        this.reveal.delete(id);
        continue;
      }
      pending++;
      if (t <= 0) { root.visible = false; continue; }
      root.visible = root.userData.revealVisible;
      // Ease out with a slight overshoot, dropping the last 0.8 m onto its mark.
      const c = 1.4, k = t - 1, grow = Math.max(.001, 1 + (c + 1) * k ** 3 + c * k ** 2);
      const drop = .8 * (1 - t) ** 3;
      scratch.copy(base).multiply(lift.makeScale(grow, grow, grow));
      root.matrix.copy(lift.makeTranslation(0, drop, 0).multiply(scratch));
      root.updateMatrixWorld(true);
      if (!current || start > current.start) current = { name: root.name, start };
    }
    if (!this.reveal.size) return null;
    if (current) this.revealName = current.name;
    return { name: this.revealName, done: this.revealTotal - pending, total: this.revealTotal };
  }
  render(renderer:THREE.WebGLRenderer, camera:THREE.PerspectiveCamera, focus?:CameraFocus) {
    let distance=focus?.distanceM;
    if (focus?.mode==="subject" && focus.subjectId) {
      const subject=this.instances.get(focus.subjectId);
      if (subject) {
        const point=subject.getWorldPosition(new THREE.Vector3());
        if (subject.userData.kind==="character") point.y+=1;
        camera.updateMatrixWorld(true);
        distance=Math.max(.05,-point.applyMatrix4(camera.matrixWorldInverse).z);
      }
    }
    this.optics.render(renderer,this.scene,camera,focus,distance);
  }
  previewLightSize(light: StageLight): void {
    const emitter = this.lights.get(light.id);
    if (emitter instanceof THREE.SpotLight) emitter.angle = THREE.MathUtils.degToRad((light.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default) / 2);
    if (emitter instanceof THREE.RectAreaLight) {
      emitter.width = light.areaWidth ?? LIGHT_SHAPE.areaWidth.default;
      emitter.height = light.areaHeight ?? LIGHT_SHAPE.areaHeight.default;
    }
  }
  previewLightPose(light: StageLight): void {
    const emitter = this.lights.get(light.id);
    if (emitter) applyLightPose(emitter, light);
  }
  dispose(): void {
    this.lights.clear();
    this.optics.dispose();
    this.weather.dispose();
    disposeTree(this.content);
    this.instances.clear();
    this.characters.clear();
    this.props.clear();
    for (const shared of this.geometries.values()) { shared.paint?.dispose(); shared.maps?.forEach(map => map?.dispose()); }
    this.geometries.clear();
    this.meshes = new Map();
    this.surfaceInputs = undefined;
  }
}

export function disposeTree(root: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) skeletons.add(obj.skeleton);
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Line
    ) {
      if (!isL2MannequinGeometry(obj.geometry)) geometries.add(obj.geometry);
      (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(
        (m: THREE.Material) => materials.add(m),
      );
    }
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach((m) => m.dispose());
  skeletons.forEach(skeleton => skeleton.dispose());
}

export function applyCamera(
  camera: THREE.PerspectiveCamera,
  spec: {
    position: Vec3;
    target: Vec3;
    fov: number;
    near: number;
    far?: number;
    rollDeg?: number;
  },
  aspect: number,
): void {
  camera.position.fromArray(spec.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(new THREE.Vector3().fromArray(spec.target));
  if (spec.rollDeg) camera.rotateZ(THREE.MathUtils.degToRad(spec.rollDeg));
  camera.fov = spec.fov;
  camera.near = spec.near;
  camera.far = spec.far ?? 1000;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

/** Shared by preview and the isolated, fixed-size export window. Never creates editor layers. */
export function createProgramRenderer(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  meshes?: ReadonlyMap<string, StageMeshData>,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  reportGraphicsAdapter(renderer, "program");
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const projection = new ProgramProjection();
  const camera = new THREE.PerspectiveCamera();
  return {
    render(scene: SceneDocument, frame: number): void {
      projection.setMeshes(meshes, scene);
      const evaluated = evaluateProgram(scene, frame, scene.exportSettings.fps);
      projection.update(evaluated);
      applyCamera(camera, evaluated.camera, width / height);
      projection.render(renderer,camera,evaluated.camera.focus);
    },
    renderPreview(
      scene: SceneDocument,
      request: PreviewSample,
    ): void {
      projection.setMeshes(meshes, scene);
      const evaluated = evaluatePreview(
        scene,
        request,
        scene.exportSettings.fps,
      );
      projection.update(evaluated);
      applyCamera(camera, evaluated.camera, width / height);
      projection.render(renderer,camera,evaluated.camera.focus);
    },
    dispose(): void {
      projection.dispose();
      renderer.dispose();
    },
  };
}
