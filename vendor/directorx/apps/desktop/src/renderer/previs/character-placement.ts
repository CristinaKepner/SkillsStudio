import * as THREE from "three";
import { evaluateScene, type SceneDocument, type StageMeshData, type StageObject, type Vec3 } from "@dx/previs";
import { CameraMarkers } from "./camera-editing";
import { disposeTree, ProgramProjection } from "./projection";
import { placementId, placementOperations, type PendingPlacement } from "./entity-placement";
import { placementOnSurface, placementTargets } from "./placement-surface";

/** Cursor previews are editor helpers only; one final click creates the authored entity. */
export class EntityPlacement {
  readonly group = new THREE.Group();
  private objectId: string | null = null;
  private point: Vec3 | null = null;
  private targets: ReturnType<typeof placementTargets> = [];
  private body: THREE.Box3 | null = null;
  private groundSize = 0;
  constructor() { this.group.name = "Pending entity placement"; this.group.visible = false; }
  get position(): Vec3 | null { return this.point ? [...this.point] : null; }
  hide() { this.point = null; this.group.visible = false; }
  setPending(scene: SceneDocument, pending: PendingPlacement | null, meshes?: ReadonlyMap<string, StageMeshData>,
    instances: Iterable<THREE.Object3D> = []) {
    this.targets = pending ? placementTargets(instances) : [];
    this.groundSize = scene.environment.groundVisible ? scene.environment.groundSize : -1;
    if (this.objectId === (pending ? placementId(pending) : null)) return;
    disposeTree(this.group); this.group.clear(); this.objectId = pending ? placementId(pending) : null;
    this.point = null; this.body = null; this.group.visible = false;
    if (!pending) return;
    const operation = placementOperations(pending, [0, 0, 0])[0]!;
    if (operation.op === "object.add") {
      const projection = new ProgramProjection();
      projection.setMeshes(meshes);
      projection.update(evaluateScene({ ...scene, objects: [operation.object], lights: [], cameras: [],
        environment: { ...scene.environment, groundVisible: false } }, 0));
      const root = projection.instances.get(operation.object.id)!;
      // Includes the asset's original pivot, nonuniform scale and the performer's feet.
      this.body = new THREE.Box3().setFromObject(root, true);
      root.removeFromParent(); projection.dispose(); this.group.add(root);
      // Helpers render in a separate scene. Give the preview its own light so source
      // materials remain legible instead of becoming black silhouettes while placing.
      const key = new THREE.DirectionalLight(0xffffff, 2);
      key.position.set(-3, 6, 4);
      this.group.add(new THREE.AmbientLight(0xffffff, .8), key, key.target);
    } else if (operation.op === "camera.add") {
      const markers = new CameraMarkers();
      const cameras = evaluateScene({ ...scene, objects: [], cameras: [operation.camera] }, 0).cameras;
      markers.update(cameras, scene.exportSettings.width / scene.exportSettings.height, operation.camera.id);
      this.group.add(markers.group);
    } else if (operation.op === "light.add") {
      const light = operation.light;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.14, 16, 12), new THREE.MeshBasicMaterial({ color: light.color }));
      bulb.position.fromArray(light.position); this.group.add(bulb);
      const rays: THREE.Vector3[] = [];
      for (const direction of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) for (const sign of [-1, 1]) {
        rays.push(new THREE.Vector3(...direction).multiplyScalar(sign * .22).add(bulb.position),
          new THREE.Vector3(...direction).multiplyScalar(sign * .38).add(bulb.position));
      }
      this.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rays), new THREE.LineBasicMaterial({ color: 0xffffff })));
      this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), bulb.position.clone()]), new THREE.LineBasicMaterial({ color: 0xffffff })));
    } else if (operation.op === "region.add") {
      const { vertices, minY, maxY } = operation.region;
      const lines: THREE.Vector3[] = [];
      vertices.forEach(([x, z], i) => {
        const next = vertices[(i + 1) % vertices.length]!;
        for (const y of [minY, maxY]) lines.push(new THREE.Vector3(x, y, z), new THREE.Vector3(next[0], y, next[1]));
        lines.push(new THREE.Vector3(x, minY, z), new THREE.Vector3(x, maxY, z));
      });
      this.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0x47b8d1 })));
      const floor = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(vertices.map(([x, z]) => new THREE.Vector2(x, -z)))),
        new THREE.MeshBasicMaterial({ color: 0x47b8d1, side: THREE.DoubleSide, transparent: true, opacity: .22 }));
      floor.rotation.x = -Math.PI / 2; floor.position.y = minY + .012; this.group.add(floor);
    }
    const materials = new Set<THREE.Material>();
    this.group.traverse(child => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) materials.add(material);
      }
    });
    for (const material of materials) { material.transparent = true; material.opacity *= .58; material.depthWrite = false; }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.26, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; this.group.add(ring);
  }
  setObject(scene: SceneDocument, object: StageObject | null, meshes?: ReadonlyMap<string, StageMeshData>) {
    this.setPending(scene, object ? { kind: "object", object } : null, meshes);
  }
  move(ray: THREE.Raycaster): Vec3 | null {
    const hit = this.objectId && placementOnSurface(ray, this.targets, this.body, this.groundSize);
    if (!hit) { this.hide(); return null; }
    this.point = hit.toArray() as Vec3;
    this.group.position.fromArray(this.point); this.group.visible = true;
    return [...this.point];
  }
  dispose() { disposeTree(this.group); this.group.clear(); this.group.removeFromParent(); }
}

export { EntityPlacement as CharacterPlacement };
