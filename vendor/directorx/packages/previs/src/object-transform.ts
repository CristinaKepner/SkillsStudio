import { evaluateScene } from "./evaluate";
import {
  add,
  cross,
  distance,
  dot,
  identityTransform,
  localPoint,
  mul,
  normalize,
  quaternion,
  rotate,
  sub,
  transformFromMatrix,
  transformMatrix,
  worldPoint,
} from "./math";
import type { SceneDocument, Transform, TransformKeyframe, Vec3 } from "./types";
import { ensure } from "./validate";

export interface ObjectTransformOperation {
  op: "object.transform";
  objectIds: string[];
  space: "WORLD" | "LOCAL";
  /** A coordinate pivot is always in world metres. */
  pivot?: "INDIVIDUAL" | "MEDIAN" | Vec3;
  timeUs?: number;
  action:
    | { kind: "translate"; offset: Vec3 }
    | { kind: "rotate"; axis: Vec3; angle: number }
    | { kind: "scale"; factors: Vec3 };
}
const origin: Vec3 = [0, 0, 0];
const axes: Vec3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const channels = ["position", "rotation", "scale"] as const;
const isVector = (p: unknown): p is Vec3 => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

function transformPoint(
  point: Vec3,
  pivot: Vec3,
  basis: Transform,
  action: ObjectTransformOperation["action"],
): Vec3 {
  const q = quaternion(basis.rotation);
  if (action.kind === "translate") return add(point, rotate(action.offset, q));
  // Change only the orientation of the operator axes: the units stay world metres.
  const local = rotate(sub(point, pivot), [-q[0], -q[1], -q[2], q[3]]);
  let edited: Vec3;
  if (action.kind === "rotate") {
    const axis = normalize(action.axis),
      c = Math.cos(action.angle);
    edited = add(
      add(mul(local, c), mul(cross(axis, local), Math.sin(action.angle))),
      mul(axis, dot(axis, local) * (1 - c)),
    );
  } else {
    edited = [local[0] * action.factors[0], local[1] * action.factors[1], local[2] * action.factors[2]];
  }
  return add(pivot, rotate(edited, q));
}

/** Apply G/R/S in an explicit selection and space. The caller works on a private scene transaction. */
export function applyObjectTransform(scene: SceneDocument, op: ObjectTransformOperation): void {
  const { action, objectIds, pivot = "INDIVIDUAL", timeUs } = op;
  ensure(
    Array.isArray(objectIds) &&
      objectIds.length > 0 &&
      objectIds.length <= 100 &&
      new Set(objectIds).size === objectIds.length,
    "invalid-object-selection",
  );
  ensure(op.space === "LOCAL" || op.space === "WORLD", "invalid-transform-space");
  ensure(pivot === "MEDIAN" || pivot === "INDIVIDUAL" || isVector(pivot), "invalid-transform-pivot");
  ensure(
    timeUs === undefined || (Number.isSafeInteger(timeUs) && timeUs >= 0 && timeUs <= 86_400_000_000),
    "invalid-transform-time",
  );
  ensure(
    action &&
      ((action.kind === "translate" && isVector(action.offset)) ||
        (action.kind === "rotate" &&
          isVector(action.axis) &&
          Math.hypot(...action.axis) > 1e-9 &&
          Number.isFinite(action.angle)) ||
        (action.kind === "scale" && isVector(action.factors) && action.factors.every((f) => f > 0))),
    "invalid-transform-action",
  );
  const snapshot = new Map(evaluateScene(scene, timeUs ?? 0).objects.map((o) => [o.id, o]));
  const selected = new Set(objectIds);
  const roots = objectIds
    .map((id) => {
      const o = snapshot.get(id);
      ensure(o, "unknown-object", { id });
      return o;
    })
    .filter((o) => {
      let parent = o.parentId ?? o.binding?.characterId;
      while (parent) {
        if (selected.has(parent)) return false;
        const ancestor = snapshot.get(parent)!;
        parent = ancestor.parentId ?? ancestor.binding?.characterId;
      }
      return true;
    });
  const center = mul(
    roots.reduce((p, o) => add(p, o.world.position), origin),
    1 / roots.length,
  );
  const desired = new Map<string, number[]>();
  for (const item of roots) {
    ensure(!item.binding, "object-bound-transform-edit-offset", { objectId: item.id });
    const object = scene.objects.find((o) => o.id === item.id)!;
    const parent = item.parentId ? snapshot.get(item.parentId)!.world : identityTransform();
    const basis = op.space === "WORLD" ? identityTransform() : item.world;
    const around = pivot === "INDIVIDUAL" ? item.world.position : pivot === "MEDIAN" ? center : pivot;
    const edit = (p: Vec3) => transformPoint(worldPoint(p, item.world), around, basis, action);
    const position = edit(origin),
      localPosition = localPoint(position, parent);
    const worldColumns = axes.map((a) => edit(a));
    const target = transformFromMatrix([
      ...worldColumns.flatMap((p) => [...sub(localPoint(p, parent), localPosition), 0]),
      ...localPosition,
      1,
    ]);
    desired.set(item.id, [...worldColumns.flatMap((p) => [...sub(p, position), 0]), ...position, 1]);
    let key: TransformKeyframe | undefined;
    const changedChannels = action.kind === "translate" ? (["position"] as const) : channels;
    for (const channel of changedChannels) {
      if (distance(target[channel], item.transform[channel]) < 1e-8) continue;
      if (timeUs === undefined) {
        ensure(!object.keyframes.some((k) => k[channel]), "animated-channel-needs-key-time", {
          objectId: item.id,
          channel,
        });
        object.transform[channel] = target[channel];
      } else {
        key ??= object.keyframes.find((k) => k.timeUs === timeUs) ?? { timeUs };
        key[channel] = target[channel];
      }
    }
    if (
      action.kind !== "translate" &&
      distance(target.shear ?? origin, object.transform.shear ?? origin) > 1e-8
    ) {
      ensure(timeUs === undefined, "cannot-keyframe-shear", { objectId: item.id });
      if (target.shear) object.transform.shear = target.shear;
      else delete object.transform.shear;
    }
    if (key && !object.keyframes.includes(key)) {
      object.keyframes.push(key);
      object.keyframes.sort((a, b) => a.timeUs - b.timeUs);
    }
  }
  for (const result of evaluateScene(scene, timeUs ?? 0).objects) {
    const target = desired.get(result.id);
    if (target)
      ensure(
        transformMatrix(result.world).every((v, i) => Math.abs(v - target[i]!) < 1e-6),
        "object-transform-driven-at-time",
        { objectId: result.id, timeUs: timeUs ?? 0 },
      );
  }
}

export function inspectObjectTransforms(scene: SceneDocument, objectIds: string[], timeUs: number) {
  ensure(
    Array.isArray(objectIds) && objectIds.length > 0 && objectIds.length <= 100,
    "invalid-object-selection",
  );
  ensure(Number.isSafeInteger(timeUs) && timeUs >= 0 && timeUs <= 86_400_000_000, "invalid-transform-time");
  const objects = new Map(evaluateScene(scene, timeUs).objects.map((o) => [o.id, o]));
  return objectIds.map((id) => {
    const object = objects.get(id);
    ensure(object, "unknown-object", { id });
    return {
      id,
      name: object.name,
      kind: object.kind,
      parentId: object.parentId ?? null,
      binding: object.binding ?? null,
      local: object.transform,
      world: object.world,
      size: object.size,
      visible: object.visible,
    };
  });
}
