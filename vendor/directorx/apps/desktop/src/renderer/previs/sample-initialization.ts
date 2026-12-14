import { createSampleScene, createScene, type PrevisOperation, type SceneDocument } from "@dx/previs";

type SampleStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ApplySample = (operations: PrevisOperation[]) => Promise<boolean>;
const completed = new Set<string>();
const inFlight = new Map<string, Promise<boolean>>();

export function sampleInitializationKey(projectId: string, _branchId: string, nodeId: string, sceneId: string): string {
  // Undo can change branches. Initialization belongs to the scene identity, not its history branch.
  return `moss.stage-sample.v1:${JSON.stringify([projectId, nodeId, sceneId])}`;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}
function withoutGeneratedIds(scene: SceneDocument) {
  const { sceneId: _sceneId, ...rest } = scene;
  return {
    ...rest,
    cameras: scene.cameras.map(({ id: _id, ...camera }) => camera),
    lights: scene.lights.map(({ id: _id, ...light }) => light),
  };
}
const pristine = stable(withoutGeneratedIds(createScene()));

/** Never infer emptiness just from missing meshes: a custom camera, light or plan is authored work. */
export function canInitializeSample(scene: SceneDocument): boolean {
  return scene.revision === 0 && stable(withoutGeneratedIds(scene)) === pristine;
}

/** One ordinary core batch, preserving the scene ID and the existing CAS/undo path. */
export function sampleOperations(scene: SceneDocument): PrevisOperation[] {
  if (!canInitializeSample(scene)) throw new Error("Sample initialization requires an untouched default scene");
  const sample = createSampleScene(scene.sceneId);
  return [
    ...scene.cameras.map((camera): PrevisOperation => ({ op: "camera.delete", cameraId: camera.id })),
    ...scene.lights.map((light): PrevisOperation => ({ op: "light.delete", lightId: light.id })),
    ...sample.objects.map((object): PrevisOperation => ({ op: "object.add", object })),
    ...sample.cameras.map((camera): PrevisOperation => ({ op: "camera.add", camera })),
    ...sample.regions.map((region): PrevisOperation => ({ op: "region.add", region })),
    ...sample.shots.map((shot): PrevisOperation => ({ op: "shot.add", shot })),
    ...sample.lights.map((light): PrevisOperation => ({ op: "light.add", light })),
    ...sample.tasks.map((task): PrevisOperation => ({ op: "task.add", task })),
    { op: "environment.set", environment: sample.environment },
    { op: "planning.set", planning: sample.planning },
    { op: "exportSettings.set", settings: sample.exportSettings },
    { op: "scene.rename", name: sample.name },
  ];
}

function defaultStorage(): SampleStorage | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}
function readMarker(storage: SampleStorage | undefined, key: string): boolean {
  try { return storage?.getItem(key) === "1"; } catch { return false; }
}
function mark(storage: SampleStorage | undefined, key: string, value: boolean): void {
  try {
    if (value) storage?.setItem(key, "1");
    else storage?.removeItem(key);
  } catch { /* Runtime memory still prevents repeated initialization if storage is unavailable. */ }
}

/** A durable claim survives undo/remount; a failed batch releases it for an explicit later retry. */
export function ensureSampleOnce(
  key: string,
  scene: SceneDocument,
  apply: ApplySample,
  options: { force?: boolean; storage?: SampleStorage } = {},
): Promise<boolean> {
  if (!canInitializeSample(scene)) return Promise.resolve(false);
  const pending = inFlight.get(key);
  if (pending) return pending;
  const storage = options.storage ?? defaultStorage();
  if (!options.force && (completed.has(key) || readMarker(storage, key))) return Promise.resolve(false);
  completed.add(key);
  mark(storage, key, true);
  let succeeded = false;
  // Defer the callback until the in-flight entry exists, including synchronous failures.
  const request = Promise.resolve()
    .then(() => apply(sampleOperations(scene)))
    .then((result) => { succeeded = result; return result; })
    .finally(() => {
      inFlight.delete(key);
      if (!succeeded) {
        completed.delete(key);
        mark(storage, key, false);
      }
    });
  inFlight.set(key, request);
  return request;
}
