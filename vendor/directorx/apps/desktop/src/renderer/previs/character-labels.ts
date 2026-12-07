import * as THREE from "three";
import type { EvaluatedScene } from "@dx/previs";

type CharacterLabel = {
  element: HTMLDivElement;
  name: HTMLSpanElement;
  dot: HTMLSpanElement;
  root: THREE.Object3D;
  anchor: THREE.Vector3;
  visible: boolean;
};

/** Editor-only nameplates. Anchors reuse evaluated bones and follow live object/view transforms. */
export class CharacterLabels {
  private labels = new Map<string, CharacterLabel>();
  private inverse = new THREE.Matrix4();
  private point = new THREE.Vector3();
  constructor(private host: HTMLElement) {}

  setFrame(frame: EvaluatedScene, instances: ReadonlyMap<string, THREE.Object3D>): void {
    const present = new Set<string>();
    for (const object of frame.objects) {
      if (object.kind !== "character") continue;
      const root = instances.get(object.id);
      if (!root) continue;
      present.add(object.id);
      let label = this.labels.get(object.id);
      if (!label) {
        const element = this.host.ownerDocument.createElement("div");
        element.className = "stage-character-label";
        element.dataset.testid = "stage-character-label";
        element.dataset.objectId = object.id;
        element.hidden = true;
        const dot = this.host.ownerDocument.createElement("span");
        dot.className = "stage-character-label-dot";
        dot.setAttribute("aria-hidden", "true");
        const name = this.host.ownerDocument.createElement("span");
        name.className = "stage-character-label-name";
        element.append(dot, name); this.host.append(element);
        label = { element, name, dot, root, anchor: new THREE.Vector3(), visible: object.visible };
        this.labels.set(object.id, label);
      }
      label.root = root;
      label.visible = object.visible;
      label.name.textContent = object.name;
      label.element.title = object.name;
      label.dot.style.backgroundColor = object.color ?? "#8b8b8b";
      const head = object.joints.find(joint => joint.id === "headTop")
        ?? object.joints.find(joint => joint.id === "head");
      if (head) {
        label.anchor.fromArray(head.position);
        if (head.id !== "headTop") label.anchor.y += head.radius;
      } else {
        label.anchor.fromArray(object.world.position);
        label.anchor.y += object.size[1] * Math.abs(object.world.scale[1]);
      }
      root.updateWorldMatrix(true, false);
      label.anchor.applyMatrix4(this.inverse.copy(root.matrixWorld).invert());
      if (!object.visible) label.element.hidden = true;
    }
    for (const [id, label] of this.labels) {
      if (present.has(id)) continue;
      label.element.remove(); this.labels.delete(id);
    }
  }

  update(camera: THREE.PerspectiveCamera, visible: boolean): void {
    const width = this.host.clientWidth, height = this.host.clientHeight;
    camera.updateMatrixWorld();
    for (const label of this.labels.values()) {
      if (!visible || !label.visible || !label.root.visible || width <= 0 || height <= 0) {
        label.element.hidden = true; continue;
      }
      label.root.updateWorldMatrix(true, false);
      this.point.copy(label.anchor).applyMatrix4(label.root.matrixWorld).project(camera);
      const shown = this.point.z >= -1 && this.point.z <= 1
        && Math.abs(this.point.x) < 0.98 && Math.abs(this.point.y) < 0.98;
      label.element.hidden = !shown;
      if (!shown) continue;
      label.element.style.left = `${(this.point.x + 1) * width / 2}px`;
      label.element.style.top = `${(1 - this.point.y) * height / 2 - 8}px`;
    }
  }

  dispose(): void {
    for (const label of this.labels.values()) label.element.remove();
    this.labels.clear();
  }
}
