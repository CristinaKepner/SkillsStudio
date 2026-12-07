import type {
  Region,
  SceneDocument,
  Skeleton,
  StageCamera,
  StageDocument,
  StageObject,
  Vec3,
} from "./types";
import { identityTransform } from "./math";
import { walkingSkeleton } from "./walking-rig";
export const newPrevisId = (): string => globalThis.crypto.randomUUID();
export function humanoidSkeleton(): Skeleton {
  return walkingSkeleton();
}

export function createObject(
  kind: StageObject["kind"] = "box",
  name = "Object",
  id = newPrevisId(),
): StageObject {
  return {
    id,
    name,
    kind,
    transform: identityTransform(),
    size: kind === "character" ? [0.6, 1.8, 0.4] : [1, 1, 1],
    visible: true,
    collision: kind !== "group",
    keyframes: [],
    ...(kind === "character"
      ? { skeleton: humanoidSkeleton(), pose: {}, poseKeyframes: [] }
      : {}),
  };
}
export function createCamera(name = "Camera", id = newPrevisId()): StageCamera {
  return {
    id,
    name,
    position: [4, 3, 5],
    target: [0, 1, 0],
    fov: 45,
    near: 0.05,
    far: 1000,
    motion: { type: "fixed", startUs: 0, endUs: 2_000_000 },
  };
}
export function createRegion(name = "Region", id = newPrevisId()): Region {
  return {
    id,
    name,
    description: "",
    vertices: [
      [-2, -2],
      [2, -2],
      [2, 2],
      [-2, 2],
    ],
    minY: 0,
    maxY: 3,
  };
}
export function createScene(
  name = "Scene 1",
  sceneId = newPrevisId(),
): SceneDocument {
  return {
    sceneId,
    revision: 0,
    name,
    objects: [],
    cameras: [createCamera()],
    shots: [],
    regions: [],
    lights: [
      {
        id: newPrevisId(),
        name: "Key",
        type: "directional",
        position: [4, 8, 5],
        target: [0, 0, 0],
        intensity: 3,
        color: "#ffffff",
      },
      {
        id: newPrevisId(),
        name: "Fill",
        type: "ambient",
        position: [0, 0, 0],
        target: [0, 0, 0],
        intensity: 1.5,
        color: "#ffffff",
      },
    ],
    environment: {
      background: "#d9dde0",
      groundColor: "#c8c9ca",
      groundVisible: true,
      groundSize: 30,
    },
    planning: { goal: "", beats: [], shotArrangement: "" },
    tasks: [],
    receipts: [],
    exports: [],
    exportSettings: { width: 1280, height: 720, fps: 30 },
  };
}
export const createStage = (sceneId?: string): StageDocument => ({
  schemaVersion: 1,
  scenes: [createScene("Scene 1", sceneId)],
});
/** Authored here from primitives; contains no upstream models, textures or code. */
export function createTemplate(sceneId = newPrevisId()): SceneDocument {
  const s = createScene("Two-shot rehearsal", sceneId);
  const box = (
    name: string,
    size: Vec3,
    position: Vec3,
    kind: StageObject["kind"] = "box",
  ) => {
    const o = createObject(kind, name);
    o.size = size;
    o.transform.position = position;
    s.objects.push(o);
    return o;
  };
  box("Floor", [8, 0.12, 6], [0, -0.06, 0], "ground");
  box("Back wall", [8, 3, 0.15], [0, 1.5, -3]);
  box("Left wall", [0.15, 3, 6], [-4, 1.5, 0]);
  // The front and right are open; a doorway is built as solids, never one hollow box collider.
  box("Right wall rear", [0.15, 3, 2.5], [4, 1.5, -1.75]);
  box("Right wall front", [0.15, 3, 2], [4, 1.5, 2]);
  box("Door lintel", [0.15, 0.6, 1.5], [4, 2.7, 0.25]);
  box("Table", [1.4, 0.8, 0.8], [0.8, 0.4, -0.2]);
  const actor = box("Performer", [0.6, 1.8, 0.4], [-1.5, 0, 0.6], "character");
  actor.keyframes = [
    { timeUs: 0, position: [-1.5, 0, 0.6] },
    { timeUs: 2_000_000, position: [0.1, 0, 0.6], ease: "smooth" },
  ];
  const cup = box("Cup", [0.16, 0.22, 0.16], [0.8, 0.91, -0.2], "cylinder");
  cup.color = "#eceef0";
  const a = createCamera("Wide");
  a.position = [2.8, 2.4, 4];
  a.target = [-0.5, 0.9, 0];
  const b = createCamera("Closer");
  b.position = [2.4, 1.7, 2.7];
  b.target = [0.1, 1, 0.5];
  b.motion = {
    type: "dolly",
    startUs: 1_000_000,
    endUs: 2_000_000,
    from: [2.4, 1.7, 2.7],
    to: [1.7, 1.55, 2.1],
  };
  s.cameras = [a, b];
  s.shots = [
    {
      id: newPrevisId(),
      name: "01 · Establish",
      cameraId: a.id,
      inUs: 0,
      outUs: 1_000_000,
      speed: 1,
    },
    {
      id: newPrevisId(),
      name: "02 · Approach",
      cameraId: b.id,
      inUs: 1_000_000,
      outUs: 2_000_000,
      speed: 1,
    },
  ];
  s.planning = {
    goal: "Rehearse a two-shot approach to the table.",
    beats: [
      { id: newPrevisId(), text: "Enter", timeUs: 0 },
      { id: newPrevisId(), text: "Reach the table", timeUs: 1_900_000 },
    ],
    shotArrangement: "Wide, then a closer moving camera.",
  };
  return s;
}
