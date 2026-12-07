import * as THREE from "three";
import { createObject, createScene, evaluateScene, type EvaluatedJoint, type WhiteModelTier } from "@dx/previs";

type SimpleTier = Exclude<WhiteModelTier, "L2">;
type Piece = { mesh: THREE.Mesh; from: string; to: string; bend?: string };

let standingJoints: ReadonlyMap<string, EvaluatedJoint> | undefined;
function referenceJoints(): ReadonlyMap<string, EvaluatedJoint> {
  if (!standingJoints) {
    const scene = createScene("Simple mannequin reference", "simple-mannequin-reference");
    scene.objects = [createObject("character", "Reference", "reference")];
    standingJoints = new Map(evaluateScene(scene, 0).objects[0]!.joints.map(joint => [joint.id, joint]));
  }
  return standingJoints;
}

/** L1 limbs are rigid cylinders pivoted at the shoulders and hips. */
export class SimpleCharacterRigMesh extends THREE.Group {
  private readonly pieces: Piece[] = [];
  private readonly inverseRoot = new THREE.Matrix4();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly localUp = new THREE.Vector3(0, 1, 0);

  constructor(tier: SimpleTier, material: THREE.MeshStandardMaterial) {
    super();
    this.name = `White model ${tier}`;
    const sphere = new THREE.SphereGeometry(1, 16, 12);
    const cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
    const add = (name: string, geometry: THREE.BufferGeometry, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.scale.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      this.add(mesh);
      return mesh;
    };
    if (tier === "L0") {
      add("Cylinder torso", cylinder, .23, 1.52, .23).position.y = .76;
      add("Sphere head", sphere, .15, .15, .15).position.set(0, 1.65, .04);
      return;
    }
    this.pieces.push({ mesh: add("Ellipsoid torso", sphere, .20, .34, .14), from: "pelvis", to: "neck" });
    this.pieces.push({ mesh: add("Sphere head", sphere, .122, .122, .122), from: "head", to: "headTop" });
    for (const side of ["left", "right"]) {
      this.pieces.push(
        { mesh: add(side + "Arm", cylinder, .055, .60, .055), from: side + "UpperArm", to: side + "Hand", bend: side + "LowerArm" },
        { mesh: add(side + "Leg", cylinder, .068, .965, .068), from: side + "Thigh", to: side + "Foot", bend: side + "Shin" },
      );
    }
  }

  update(joints: readonly EvaluatedJoint[], rootWorldMatrix: THREE.Matrix4): void {
    if (!this.pieces.length) return;
    this.inverseRoot.copy(rootWorldMatrix).invert();
    const byId = new Map(joints.map(joint => [joint.id, joint]));
    const followsPose = this.pieces.every(({ from, to }) => byId.has(from) && byId.has(to));
    const source = followsPose ? byId : referenceJoints();
    const readLocal = (joint: EvaluatedJoint, point: THREE.Vector3) => {
      point.fromArray(joint.position);
      if (followsPose) point.applyMatrix4(this.inverseRoot);
    };
    for (const { mesh, from, to, bend } of this.pieces) {
      readLocal(source.get(from)!, this.from);
      readLocal(source.get(to)!, this.to);
      this.axis.subVectors(this.to, this.from);
      if (bend) {
        // A folded pose can put the wrist at the shoulder. The upper arm still gives a direction.
        const middle = source.get(bend);
        if (this.axis.lengthSq() < 1e-12 && middle) {
          readLocal(middle, this.to);
          this.axis.subVectors(this.to, this.from);
        }
        if (this.axis.lengthSq() < 1e-12) this.axis.set(0, -1, 0);
        this.axis.normalize();
        mesh.position.copy(this.from).addScaledVector(this.axis, mesh.scale.y / 2);
      } else {
        mesh.position.copy(this.from).lerp(this.to, .5);
        this.axis.normalize();
      }
      if (this.axis.lengthSq()) mesh.quaternion.setFromUnitVectors(this.localUp, this.axis);
      else mesh.quaternion.identity();
    }
  }
}
