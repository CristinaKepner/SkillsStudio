import * as THREE from "three";

/** Working distance for dollying the view. Read the visible program meshes, excluding editor overlays. */
export class ViewportZoom {
  private readonly bounds = new THREE.Box3();
  private readonly ray = new THREE.Raycaster();
  private readonly size = new THREE.Vector3();
  private readonly surfaces: THREE.Mesh[] = [];
  private readonly hits: THREE.Intersection[] = [];
  private dirty = true;

  constructor(private scene: THREE.Scene) {}

  invalidate() { this.dirty = true; }

  distance(camera: THREE.PerspectiveCamera, target: THREE.Vector3): number {
    if (this.dirty) {
      this.bounds.makeEmpty();
      this.surfaces.length = 0;
      const box = new THREE.Box3();
      this.scene.updateMatrixWorld();
      this.scene.traverseVisible(object => {
        if (!(object instanceof THREE.Mesh)) return;
        if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
        box.copy(object.geometry.boundingBox!).applyMatrix4(object.matrixWorld);
        if (box.isEmpty()) return;
        this.bounds.union(box);
        this.surfaces.push(object);
      });
      this.bounds.getSize(this.size);
      this.dirty = false;
    }

    if (!this.surfaces.length) return Math.max(1, camera.position.distanceTo(target));
    const span = Math.max(this.size.x, this.size.y, this.size.z);
    const outside = this.bounds.distanceToPoint(camera.position);
    // Limit the speed to the working scale of the set, even when looking along a long street.
    const horizon = Math.max(outside, span / 2, 1);
    this.ray.ray.origin.copy(camera.position);
    camera.getWorldDirection(this.ray.ray.direction);
    this.ray.far = Infinity;
    for (const surface of this.surfaces) {
      this.hits.length = 0;
      surface.raycast(this.ray, this.hits);
      for (const hit of this.hits) this.ray.far = Math.min(this.ray.far, hit.distance);
    }
    // Looking into empty sky still lets the user traverse the set. Looking at a nearby
    // surface immediately slows the next step, even after a long flight from the orbit target.
    return Number.isFinite(this.ray.far) ? Math.min(this.ray.far, horizon) : Math.max(outside, span / 8, 1);
  }
}
