import * as THREE from "three";
import type { EvaluatedJoint } from "@dx/previs";

/** Reusable solid mannequin: articulated limbs/fingers with chest, pelvis, head, palms and feet. */
export class CharacterRigMesh extends THREE.Group {
  private parts = new Map<string, THREE.Mesh>();
  private sphere = new THREE.SphereGeometry(1, 16, 10);
  private cylinder = new THREE.CylinderGeometry(1, 1, 1, 12);
  private inverse = new THREE.Matrix4();
  private transform = new THREE.Matrix4();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private center = new THREE.Vector3();
  private size = new THREE.Vector3();
  private partRotation = new THREE.Quaternion();
  private partUp = new THREE.Vector3(0, 1, 0);

  constructor(private material: THREE.MeshStandardMaterial) {
    super();
    this.name = "Articulated whitebox mannequin";
  }

  private part(id: string, jointId: string, round = true) {
    let mesh = this.parts.get(id);
    if (!mesh) {
      mesh = new THREE.Mesh(round ? this.sphere : this.cylinder, this.material);
      mesh.name = id; mesh.userData.jointId = jointId;
      mesh.matrixAutoUpdate = false; mesh.castShadow = mesh.receiveShadow = true;
      this.parts.set(id, mesh); this.add(mesh);
    }
    mesh.visible = true;
    return mesh;
  }

  private place(mesh: THREE.Mesh) {
    this.transform.compose(this.center, this.partRotation, this.size);
    mesh.matrix.multiplyMatrices(this.inverse, this.transform);
    mesh.matrixWorldNeedsUpdate = true;
  }

  private link(id: string, jointId: string, start: THREE.Vector3, end: THREE.Vector3,
    width: number, depth: number, round: boolean, extraLength = 0) {
    const delta = end.clone().sub(start), length = delta.length();
    if (length < 1e-7) return;
    this.center.copy(start).add(end).multiplyScalar(0.5);
    this.partRotation.setFromUnitVectors(this.partUp, delta.multiplyScalar(1 / length));
    this.size.set(width, round ? length * 0.5 + extraLength : length, depth);
    this.place(this.part(id, jointId, round));
  }

  /** Joints are world-evaluated; remove the parent matrix so object transforms are applied exactly once. */
  update(joints: readonly EvaluatedJoint[], rootWorldMatrix: THREE.Matrix4): void {
    this.inverse.copy(rootWorldMatrix).invert();
    const byId = new Map(joints.map(joint => [joint.id, joint]));
    const scale = Math.max(1e-6, (byId.get("pelvis")?.radius ?? 0.13) / 0.13);
    for (const mesh of this.parts.values()) mesh.visible = false;
    const position = (id: string, output = new THREE.Vector3()) => {
      const joint = byId.get(id);
      return joint ? output.fromArray(joint.position) : null;
    };
    const bodyEnds: Record<string, string> = { pelvis: "spine", spine: "spine1", spine1: "torso", torso: "neck", head: "headTop" };

    for (const joint of joints) {
      if (joint.id === "root" || joint.id === "headTop" || (bodyEnds[joint.id] && byId.has(bodyEnds[joint.id]!))) continue;
      this.center.fromArray(joint.position); this.partRotation.identity(); this.size.setScalar(joint.radius);
      this.place(this.part(`joint:${joint.id}`, joint.id));
      const parent = joint.parentId ? byId.get(joint.parentId) : null;
      if (!parent || parent.id === "root" || /(?:Toe|ToeEnd)$/.test(joint.id)) continue;
      this.a.fromArray(parent.position); this.b.fromArray(joint.position);
      const radius = /(?:Thumb|Index|Middle|Ring|Pinky)/.test(joint.id) ? 0.007 * scale : joint.radius;
      this.link(`limb:${joint.id}`, joint.id, this.a, this.b, radius, radius, false);
    }

    const body = (id: string, endId: string, width: number, depth: number, extra = 0) => {
      if (!position(id, this.a) || !position(endId, this.b)) return;
      this.link(`body:${id}`, id, this.a, this.b, width * scale, depth * scale, true, extra * scale);
    };
    body("pelvis", "spine", 0.145, 0.10, 0.055);
    body("spine", "spine1", 0.115, 0.085, 0.045);
    body("spine1", "torso", 0.145, 0.095, 0.05);
    body("torso", "neck", 0.165, 0.10, 0.035);
    body("neck", "head", 0.045, 0.045);
    body("head", "headTop", 0.095, 0.085);

    for (const side of ["left", "right"]) {
      const hand = position(`${side}Hand`, this.a);
      const knuckles = ["Index", "Middle", "Ring", "Pinky"].map(finger => byId.get(`${side}${finger}1`)).filter(Boolean) as EvaluatedJoint[];
      if (hand && knuckles.length) {
        this.b.set(0, 0, 0);
        for (const joint of knuckles) this.b.add(new THREE.Vector3().fromArray(joint.position));
        this.b.multiplyScalar(1 / knuckles.length);
        this.link(`palm:${side}`, `${side}Hand`, this.a, this.b, 0.037 * scale, 0.021 * scale, true, 0.015 * scale);
      }
      if (position(`${side}Foot`, this.a) && position(`${side}Toe`, this.b))
        this.link(`foot:${side}`, `${side}Foot`, this.a, this.b, 0.052 * scale, 0.039 * scale, true, 0.035 * scale);
      if (position(`${side}Toe`, this.a) && position(`${side}ToeEnd`, this.b))
        this.link(`toes:${side}`, `${side}Toe`, this.a, this.b, 0.05 * scale, 0.025 * scale, true, 0.012 * scale);
    }
    this.updateMatrixWorld(true);
  }
}
