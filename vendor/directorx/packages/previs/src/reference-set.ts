import { createObject } from "./defaults";
import { transformAt } from "./evaluate";
import type { ReferenceSetObject, ReferenceShotPlan, SceneDocument, Shot, StageObject, TransformKeyframe } from "./types";
import { ensure } from "./validate";

export function defaultReferenceSet(plan: ReferenceShotPlan): ReferenceSetObject[] {
  const dressing = (name: string, position: [number, number, number], size: [number, number, number]): ReferenceSetObject =>
    ({ key: name, kind: "box", name: plan.name.slice(0, 238) + " · " + name, position, size, color: plan.color ?? "#c8c9ca" });
  const pieces = [dressing("Ground", [0, -.055, 0], [60, .1, 60])];
  if (plan.setting === "interior") {
    pieces.push(dressing("Back wall", [0, 2.4, -7], [20, 4.8, .15]), dressing("Side wall", [-10, 2.4, 0], [.15, 4.8, 14]));
  }
  return pieces;
}

function authoredObject(piece: ReferenceSetObject, startUs: number) {
  const object = createObject(piece.kind, piece.name);
  if (piece.position) object.transform.position = [...piece.position];
  if (piece.rotation) object.transform.rotation = [...piece.rotation];
  if (piece.size) object.size = [...piece.size];
  if (piece.color) object.color = piece.color;
  const keys = piece.keys ?? [];
  const initial: TransformKeyframe = { timeUs: startUs, position: object.transform.position,
    rotation: object.transform.rotation, scale: object.transform.scale, visible: piece.visible ?? true };
  object.keyframes = [initial, ...structuredClone(keys)];
  if (keys[0]?.timeUs === startUs) object.keyframes.splice(0, 2, { ...initial, ...keys[0] });
  return object;
}

export function placeReferenceSet(scene: SceneDocument, pieces: ReferenceSetObject[], sourceStart: number, shot: Shot) {
  ensure(Array.isArray(pieces) && pieces.length <= 512, "reference-set-object-count");
  const byKey = new Map<string, StageObject>();
  for (const piece of pieces) {
    ensure(piece.key?.trim() && !byKey.has(piece.key) && ["group", "box", "sphere", "cylinder"].includes(piece.kind), "invalid-reference-set-object");
    let previous = -1;
    ensure((piece.keys?.length ?? 0) <= 2048, "reference-set-key-count");
    for (const key of piece.keys ?? []) {
      ensure(Number.isSafeInteger(key.timeUs) && key.timeUs >= sourceStart && key.timeUs <= sourceStart + shot.outUs - shot.inUs && key.timeUs > previous,
        "invalid-reference-set-key-time");
      previous = key.timeUs;
    }
    const object = authoredObject(piece, sourceStart);
    object.visible = false;
    for (const k of object.keyframes) k.timeUs = shot.inUs + k.timeUs - sourceStart;
    const last = object.keyframes.at(-1)!;
    if (last.timeUs === shot.outUs) last.visible = false;
    else object.keyframes.push({ timeUs: shot.outUs, visible: false });
    byKey.set(piece.key, object);
  }
  for (const piece of pieces) {
    const object = byKey.get(piece.key)!;
    if (piece.parent !== undefined) {
      const parent = byKey.get(piece.parent);
      ensure(parent, "unknown-reference-set-parent");
      object.parentId = parent.id;
    }
    scene.objects.push(object);
  }
}

export function trimReferenceSet(pieces: ReferenceSetObject[], originalStart: number, start: number, end: number): ReferenceSetObject[] {
  return pieces.map(piece => {
    if (!piece.keys?.length) return piece;
    const object = authoredObject(piece, originalStart);
    const boundary = (timeUs: number) => {
      const { position, rotation, scale } = transformAt(object, timeUs);
      const visible = object.keyframes.findLast(k => k.timeUs <= timeUs && k.visible !== undefined)?.visible ?? true;
      return { timeUs, position, rotation, scale, visible,
        ease: object.keyframes.find(k => k.timeUs >= timeUs)?.ease };
    };
    return { ...piece, keys: [boundary(start), ...piece.keys.filter(k => k.timeUs > start && k.timeUs < end), boundary(end)] };
  });
}

export function mergeReferenceSets(a: ReferenceShotPlan, b: ReferenceShotPlan): ReferenceSetObject[] | undefined {
  if (!a.setObjects && !b.setObjects) return;
  return [a, b].flatMap((shot, i) => {
    const pieces = shot.setObjects ?? defaultReferenceSet(shot);
    const ids = new Map(pieces.map((p, n) => [p.key, `${i}/${n}`]));
    return pieces.map(piece => {
      const keys = authoredObject(piece, shot.startUs).keyframes;
      const last = keys.at(-1)!;
      if (last.timeUs === shot.endUs) last.visible = false;
      else keys.push({ timeUs: shot.endUs, visible: false });
      return { ...piece, key: ids.get(piece.key)!, parent: piece.parent ? ids.get(piece.parent) : undefined,
        visible: false, keys };
    });
  });
}
