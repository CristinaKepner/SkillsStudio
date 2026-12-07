import { evaluateScene, type SceneDocument, type StageObject, type Transform, type TransformKeyframe, type Vec3 } from "@dx/previs";
import { assertPositionKeyInsertion } from "./path-planning";

/** Removing a path point must not discard rotation, scale or visibility authored at that time. */
export function removePositionKey(object: StageObject, timeUs: number): TransformKeyframe[] {
  return object.keyframes.flatMap(key => {
    if (key.timeUs !== timeUs || !key.position) return [structuredClone(key)];
    const { blocking: _blocking, position: _position, positionPath: _positionPath, positionContact: _positionContact, ...remaining } = structuredClone(key);
    return remaining.rotation !== undefined || remaining.scale !== undefined || remaining.visible !== undefined
      ? [remaining] : [];
  });
}

/** Show the actual world-space mark, including parent movement at the key's own source time. */
export function positionKeyRows(scene: SceneDocument, object: StageObject): Array<{ timeUs: number; position: Vec3 }> {
  return object.keyframes.filter(key => key.position !== undefined)
    .map(key => ({
      timeUs: key.timeUs,
      position: [...(evaluateScene(scene, key.timeUs).objects.find(item => item.id === object.id)?.world.position ?? key.position!)] as Vec3,
    })).sort((a, b) => a.timeUs - b.timeUs);
}

/** Editing another channel must neither split a drawn position segment nor erase its geometry. */
export function transformKeyframesAt(object: StageObject, timeUs: number, patch: Partial<Transform>): TransformKeyframe[] {
  if (patch.position) assertPositionKeyInsertion(object, timeUs);
  const keys = structuredClone(object.keyframes), existing = keys.find(key => key.timeUs === timeUs);
  const key: TransformKeyframe = existing ?? { timeUs, ease: "linear" };
  for (const channel of ["position", "rotation", "scale"] as const)
    if (patch[channel]) key[channel] = [...patch[channel]!];
  if (patch.position) delete key.positionContact;
  if (!existing) keys.push(key);
  return keys.sort((a, b) => a.timeUs - b.timeUs);
}
