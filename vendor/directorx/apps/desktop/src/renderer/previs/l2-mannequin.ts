import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { transformMatrix, type EvaluatedObject } from "@dx/previs";

let model: THREE.Group | undefined;
let loading: Promise<void> | undefined;
const sharedGeometry = new WeakSet<THREE.BufferGeometry>();
export const isL2MannequinGeometry = (geometry: THREE.BufferGeometry): boolean => sharedGeometry.has(geometry);

/** The bundled skin already uses the stage's anatomical joint IDs and metre units. */
export function loadL2Mannequin(bytes: () => Promise<ArrayBuffer>): Promise<void> {
  return loading ??= (async () => {
    const { scene } = await new GLTFLoader().parseAsync(await bytes(), "");
    scene.traverse(node => {
      if (node instanceof THREE.SkinnedMesh) sharedGeometry.add(node.geometry);
    });
    model = scene;
  })().catch(error => { loading = undefined; throw error; });
}

interface JointBinding {
  bone: THREE.Object3D;
  skinPosition: THREE.Vector3;
  stagePosition: THREE.Vector3;
  stageToSkin: THREE.Quaternion;
  parentSkinToStage: THREE.Quaternion;
}

export class L2Mannequin extends THREE.Group {
  private readonly bones = new Map<string, JointBinding>();
  private readonly angles = new THREE.Euler();
  private readonly meshes: THREE.SkinnedMesh[] = [];
  private readonly soles = new Map<string, { bone: THREE.Object3D; skin: THREE.Vector3[]; stage: THREE.Vector3[] }>();
  private readonly actorInverse = new THREE.Matrix4();
  private readonly jointMatrix = new THREE.Matrix4();
  private readonly localMatrix = new THREE.Matrix4();

  static get ready(): boolean {
    return model !== undefined;
  }

  static create(material: THREE.MeshStandardMaterial): L2Mannequin {
    if (!model) throw new Error("Alpha mannequin has not been prepared");
    return new L2Mannequin(model, material);
  }

  private constructor(source: THREE.Group, material: THREE.MeshStandardMaterial) {
    super();
    this.name = "Alpha mannequin";
    const display = clone(source);
    let skin: THREE.Skeleton | undefined;
    display.traverse(node => {
      if (node instanceof THREE.Bone || node.name === "motionRoot") {
        const stageToSkin = new THREE.Quaternion();
        const stagePosition = new THREE.Vector3();
        if (node instanceof THREE.Bone) {
          stageToSkin.fromArray(node.userData.stageToSkinRotation);
          stagePosition.fromArray(node.userData.stageBindPosition);
          if (node.userData.skinSole) {
            const points = (values: number[][]) => values.map(v => new THREE.Vector3().fromArray(v));
            this.soles.set(node.name, { bone: node, skin: points(node.userData.skinSole), stage: points(node.userData.stageSole) });
          }
        }
        const parentSkinToStage = new THREE.Quaternion();
        if (node.parent instanceof THREE.Bone) {
          parentSkinToStage.fromArray(node.parent.userData.stageToSkinRotation).invert();
        }
        this.bones.set(node.name === "motionRoot" ? "root" : node.name, {
          bone: node, stagePosition, skinPosition: node.position.clone(), stageToSkin, parentSkinToStage,
        });
      }
      if (node instanceof THREE.SkinnedMesh) {
        // The converter remaps both source meshes to this single set of 65 inverse binds.
        node.skeleton = skin ??= node.skeleton;
        node.material = material;
        node.castShadow = node.receiveShadow = true;
        node.frustumCulled = false;
        this.meshes.push(node);
      }
    });
    this.add(display);
  }

  update(actor: EvaluatedObject): void {
    // Apply rotation relative to the two bind poses. The Alpha fingers and limbs keep
    // their own pivots and lengths. Only authored position deltas move those pivots.
    for (const joint of actor.skeleton!.joints) {
      const { bone, stagePosition, skinPosition, stageToSkin, parentSkinToStage } = this.bones.get(joint.id)!;
      const pose = actor.pose?.[joint.id];
      bone.position.fromArray(joint.position).sub(stagePosition).applyQuaternion(parentSkinToStage).add(skinPosition);
      this.angles.set(
        joint.rotation[0] + (pose?.[0] ?? 0),
        joint.rotation[1] + (pose?.[1] ?? 0),
        joint.rotation[2] + (pose?.[2] ?? 0),
      );
      bone.quaternion.setFromEuler(this.angles).premultiply(parentSkinToStage).multiply(stageToSkin);
    }
    this.matchSoleHeight(actor);
    for (const mesh of this.meshes) {
      Object.assign(mesh, { boundingBox: null, boundingSphere: null });
    }
  }

  // Transfer the authored foot height between different shoes. Work in actor space so
  // a jump, step or elevated parent can still place both feet above the ground.
  private matchSoleHeight(actor: EvaluatedObject): void {
    this.actorInverse.fromArray(actor.worldMatrix).invert();
    const lowest = (points: THREE.Vector3[], world: THREE.Matrix4) => {
      const e = this.localMatrix.multiplyMatrices(this.actorInverse, world).elements;
      let bottom = Infinity;
      for (const p of points) bottom = Math.min(bottom, e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]);
      return bottom;
    };
    let skin = Infinity, stage = Infinity;
    for (const joint of actor.joints) {
      const sole = this.soles.get(joint.id);
      if (!sole) continue;
      sole.bone.updateWorldMatrix(true, false);
      skin = Math.min(skin, lowest(sole.skin, sole.bone.matrixWorld));
      stage = Math.min(stage, lowest(sole.stage, this.jointMatrix.fromArray(transformMatrix(joint.world))));
    }
    const root = this.bones.get("root")!.bone;
    root.position.y += stage - skin - root.userData.soleBindDifference;
  }
}
