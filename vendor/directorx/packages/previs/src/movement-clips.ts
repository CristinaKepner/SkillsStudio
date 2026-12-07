import type { PrevisOperation, SceneDocument, StageObject, TransformKeyframe } from "./types";
const ACTION_TIME_LIMIT_US = 86_400_000_000;

export type MovementTarget = { kind: "object" | "camera"; id: string };
export interface MovementClip extends MovementTarget {
  clipId: string;
  name: string;
  startUs: number;
  endUs: number;
  keyCount: number;
}
const channels = ["position", "rotation", "scale"] as const;
const equal = (a: readonly number[] | undefined, b: readonly number[]) => !!a && a.every((value, i) => value === b[i]);

/** Include the evaluator's implicit base anchor so moving a curve also moves its start. */
function objectCurveKeys(object: StageObject): TransformKeyframe[] {
  if (!object.keyframes.some(key => channels.some(channel => key[channel]))) return [];
  const keys = structuredClone(object.keyframes);
  const first = keys[0]!;
  if (first.timeUs > 0 && (first.positionPath?.length || channels.some(channel => {
    const key = keys.find(item => item[channel]);
    return key && !equal(first[channel], object.transform[channel]);
  }))) keys.unshift({ timeUs: 0, position: [...object.transform.position], rotation: [...object.transform.rotation], scale: [...object.transform.scale] });
  if (keys[0]?.timeUs === 0) keys[0] = { position: [...object.transform.position], rotation: [...object.transform.rotation], scale: [...object.transform.scale], ...keys[0] };
  return keys;
}

/** Clips are views of real curves, never a second source of motion timing. */
export function movementClip(scene: SceneDocument, target: MovementTarget): MovementClip | null {
  if (target.kind === "object") {
    const object = scene.objects.find(item => item.id === target.id);
    if (!object) return null;
    const keys = objectCurveKeys(object);
    if (keys.length < 2 || keys[0]!.timeUs === keys.at(-1)!.timeUs) return null;
    return { ...target, clipId: `movement:object:${target.id}`, name: object.name,
      startUs: keys[0]!.timeUs, endUs: keys.at(-1)!.timeUs, keyCount: keys.length };
  }
  const camera = scene.cameras.find(item => item.id === target.id);
  if (!camera || camera.motion.type === "fixed") return null;
  const keys = camera.motion.keyframes ?? [];
  const startUs = camera.motion.type === "keyframes" ? keys[0]?.timeUs : camera.motion.startUs;
  const endUs = camera.motion.type === "keyframes" ? keys.at(-1)?.timeUs : camera.motion.endUs;
  if (startUs === undefined || endUs === undefined || startUs >= endUs) return null;
  return { ...target, clipId: `movement:camera:${target.id}`, name: camera.name, startUs, endUs,
    keyCount: camera.motion.type === "keyframes" ? keys.length : 2 };
}

export function movementClips(scene: SceneDocument): MovementClip[] {
  return [...scene.objects.map(item => movementClip(scene, { kind: "object", id: item.id })),
    ...scene.cameras.map(item => movementClip(scene, { kind: "camera", id: item.id }))].filter((clip): clip is MovementClip => !!clip);
}

/** Affine retiming preserves each path/pose value; too-short ranges must never merge keys. */
export function retimeMovementClip(scene: SceneDocument, original: MovementClip, startUs: number, endUs: number): PrevisOperation[] {
  const current = movementClip(scene, original);
  if (!current || current.startUs !== original.startUs || current.endUs !== original.endUs) throw new Error("运动片段已改变，请重新选择。");
  if (![startUs, endUs].every(Number.isSafeInteger) || startUs < 0 || endUs > ACTION_TIME_LIMIT_US || startUs >= endUs)
    throw new Error("请设置有效的开始与结束时间。");
  if (startUs === current.startUs && endUs === current.endUs) return [];
  const mapTime = (timeUs: number) => Math.round(startUs + (timeUs - current.startUs) / (current.endUs - current.startUs) * (endUs - startUs));
  const retime = <T extends { timeUs: number }>(keys: T[]): T[] => {
    const result = keys.map(key => ({ ...structuredClone(key), timeUs: mapTime(key.timeUs) }));
    if (result.some((key, index) => key.timeUs < 0 || key.timeUs > ACTION_TIME_LIMIT_US || (index > 0 && key.timeUs <= result[index - 1]!.timeUs)))
      throw new Error("片段过短，会重叠关键帧；请增加时长。");
    return result;
  };
  if (current.kind === "object") {
    const object = scene.objects.find(item => item.id === current.id)!;
    const keyframes = retime(objectCurveKeys(object));
    if (keyframes.length > 2048) throw new Error("保留动线起点后会超过关键帧数量上限。");
    return [{ op: "object.update", objectId: object.id, patch: { keyframes } }];
  }
  const camera = scene.cameras.find(item => item.id === current.id)!;
  return [{ op: "camera.update", cameraId: camera.id, patch: { motion: {
    ...camera.motion, startUs, endUs,
    ...(camera.motion.type === "keyframes" ? { keyframes: retime(camera.motion.keyframes ?? []) } : {}),
  } } }];
}
