import * as THREE from "three";
import { canAimLight, LIGHT_SHAPE, type StageLight } from "@dx/previs";
import { coneGuide, lightRotation } from "./stage-lights";

const BULB = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 18h6m-5 3h4M8 14c-4-4-1-11 4-11s8 7 4 11l-1 2H9z"/></svg>';

function coneOutline() {
  const vertices: number[] = [];
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16, b = (i + 1) * Math.PI / 16;
    vertices.push(Math.cos(a), Math.sin(a), -1, Math.cos(b), Math.sin(b), -1);
    if (i % 8 === 0) vertices.push(0, 0, 0, Math.cos(a), Math.sin(a), -1);
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
}

/** Editor-only light anchors remain legible without appearing in rendered footage. */
export class LightMarkers {
  readonly aim = new THREE.Group();
  private readonly arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), undefined, 1.2, 0xffb544, .25, .13);
  private readonly outlineMaterial = new THREE.LineBasicMaterial({ color: 0xffb544 });
  private readonly cone = new THREE.LineSegments(coneOutline(), this.outlineMaterial);
  private readonly panel = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute("position",
    new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)), this.outlineMaterial);
  selected?: StageLight;
  private lights: StageLight[] = [];
  private labels = new Map<string, HTMLButtonElement>();
  constructor(private host: HTMLElement, private onSelect: (id: string) => void) {
    this.aim.add(this.arrow, this.cone, this.panel);
    this.setAim();
  }
  setAim(light?: StageLight) {
    this.selected = light;
    this.arrow.visible = !!light && canAimLight(light.type);
    this.cone.visible = light?.type === "spot";
    this.panel.visible = light?.type === "area";
    if (!light || !this.arrow.visible) return;
    this.aim.position.fromArray(light.position);
    this.aim.quaternion.copy(lightRotation(light));
    if (this.cone.visible) {
      const { radius, depth } = coneGuide(light.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default);
      this.cone.scale.set(radius, radius, depth);
    }
    if (this.panel.visible) this.panel.scale.set(light.areaWidth ?? LIGHT_SHAPE.areaWidth.default, light.areaHeight ?? LIGHT_SHAPE.areaHeight.default, 1);
  }
  setLights(lights: StageLight[], selectedId: string | null = null) {
    this.lights = lights;
    this.setAim(lights.find(light => light.id === selectedId));
    const ids = new Set(lights.map(light => light.id));
    for (const [id, button] of this.labels) if (!ids.has(id)) { button.remove(); this.labels.delete(id); }
    for (const light of lights) {
      let button = this.labels.get(light.id);
      if (!button) {
        button = this.host.ownerDocument.createElement("button");
        button.type = "button"; button.className = "stage-light-marker";
        button.hidden = true;
        button.dataset.testid = "stage-light-marker"; button.dataset.lightId = light.id;
        button.dataset.stageSelectionId = light.id;
        button.innerHTML = BULB;
        button.addEventListener("pointerdown", event => event.stopPropagation());
        button.addEventListener("click", event => { event.stopPropagation(); this.onSelect(light.id); });
        this.labels.set(light.id, button); this.host.append(button);
      }
      button.title = light.name; button.setAttribute("aria-label", light.name);
      button.setAttribute("aria-pressed", String(light.id === selectedId));
      button.style.setProperty("--light-color", light.color);
    }
  }
  update(camera: THREE.PerspectiveCamera, visible: boolean, draft?: { id: string; position: THREE.Vector3 } | null) {
    this.aim.visible = visible;
    camera.updateMatrixWorld();
    for (const light of this.lights) {
      const button = this.labels.get(light.id)!;
      const point = draft?.id === light.id ? draft.position.clone() : new THREE.Vector3().fromArray(light.position);
      point.project(camera);
      button.hidden = !visible || point.z < -1 || point.z > 1 || Math.abs(point.x) > 0.98 || Math.abs(point.y) > 0.98;
      if (button.hidden) continue;
      button.style.left = `${(point.x + 1) * this.host.clientWidth / 2}px`;
      button.style.top = `${(1 - point.y) * this.host.clientHeight / 2}px`;
    }
  }
  dispose() { this.aim.removeFromParent(); this.arrow.dispose(); this.cone.geometry.dispose(); this.panel.geometry.dispose(); this.outlineMaterial.dispose(); for (const button of this.labels.values()) button.remove(); this.labels.clear(); }
}
