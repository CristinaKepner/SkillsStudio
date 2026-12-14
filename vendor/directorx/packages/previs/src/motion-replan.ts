import type { CharacterActionEvent, MotionCurve, MotionReplanRequest, MotionTransition, SceneDocument } from "./types";
import { evaluateScene } from "./evaluate";
import { bezier, clipCurve, hermiteControls } from "./motion-curves";
import { getMotionAsset, isMotionCompatibleCharacter, motionSourceState } from "./motion-library";
import { add, quaternion } from "./math";
import { wordAnchorUs } from "./word-alignment";
import { ensure } from "./validate";

export interface MotionReplanSummary {
  objectId: string; startUs: number; endUs: number;
  peaks: Array<{ eventId: string; beforeUs: number; afterUs: number; sourceUs: number; minRate: number; maxRate: number }>;
  transitions: Array<{ startUs: number; endUs: number; eventIds: string[] }>;
  changedEventIds: string[];
}
export interface MotionReplanResult { scene: SceneDocument; summary: MotionReplanSummary }
const integerTime = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 86_400_000_000;
const baseRate = (event: CharacterActionEvent) => event.motion!.playback === "stretch"
  ? getMotionAsset(event.motion!.assetId)!.durationUs / (event.endUs - event.startUs) : event.motion!.speed;

function retime(event: CharacterActionEvent, startUs: number, endUs: number, targetUs: number): { minRate: number; maxRate: number; sourceUs: number } {
  const from = Math.max(startUs, event.startUs) - event.startUs, to = Math.min(endUs, event.endUs) - event.startUs;
  const apex = event.apex!.offsetUs, target = targetUs - event.startUs;
  ensure(apex > from && apex < to && target > from && target < to, "replan-peak-outside-window",
    { eventId: event.id, hint: "Include both the original and requested peak inside the event and edit interval." });
  const a = motionSourceState(event, from), b = motionSourceState(event, to), source = motionSourceState(event, apex)[0];
  const leftRate = (source - a[0]) / (target - from), rightRate = (b[0] - source) / (to - target);
  const rate = Math.min(leftRate, rightRate, (leftRate + rightRate) / 2);
  const curves: MotionCurve[] = [
    { startUs: from, endUs: target, controls: hermiteControls(...a, source, rate, 0, target - from) },
    { startUs: target, endUs: to, controls: hermiteControls(source, rate, 0, ...b, to - target) },
  ];
  const speeds = curves.flatMap(c => c.controls.slice(1).map((v, i) => 5 * (v - c.controls[i]!) / (c.endUs - c.startUs) / baseRate(event)));
  // Positive Bezier derivative controls prove monotonicity over the entire segment, not just sampled frames.
  ensure(speeds.every(v => v >= .1 && v <= 4), "replan-speed-limit",
    { eventId: event.id, minRate: Math.min(...speeds), maxRate: Math.max(...speeds), hint: "Move the peak closer or enlarge the editable portion of this event." });
  const preserved: MotionCurve[] = [];
  for (const old of event.motion!.timeMap ?? []) {
    if (old.endUs <= from || old.startUs >= to) preserved.push(old);
    else {
      if (old.startUs < from) preserved.push(clipCurve(old, old.startUs, from));
      if (old.endUs > to) preserved.push(clipCurve(old, to, old.endUs));
    }
  }
  event.motion!.timeMap = [...preserved, ...curves].sort((x, y) => x.startUs - y.startUs);
  event.apex!.offsetUs = target;
  return { sourceUs: source, minRate: Math.min(...speeds), maxRate: Math.max(...speeds) };
}

/** Local positions/quaternions include the authored fallback pose when no library event is active. */
function locals(scene: SceneDocument, objectId: string, timeUs: number): Record<string, { p: number[]; q: number[] }> {
  const object = evaluateScene(scene, timeUs).objects.find(o => o.id === objectId)!;
  return Object.fromEntries((object.skeleton?.joints ?? []).map(j => [j.id,
    { p: j.position, q: quaternion(add(j.rotation, object.pose?.[j.id] ?? [0, 0, 0])) }]));
}
function state(scene: SceneDocument, objectId: string, timeUs: number, side: -1 | 1) {
  const h = 2_000, t = h / 1e6;
  const a = locals(scene, objectId, timeUs), b = locals(scene, objectId, timeUs + side * h), c = locals(scene, objectId, timeUs + side * h * 2);
  return Object.fromEntries(Object.entries(a).map(([id, value]) => {
    for (const sample of [b[id]!, c[id]!]) if (value.q.reduce((sum, q, i) => sum + q * sample.q[i]!, 0) < 0)
      sample.q = sample.q.map(v => -v);
    const channel = (key: "p" | "q") => value[key].map((v, i) => [v,
      side * (-3 * v + 4 * b[id]![key][i]! - c[id]![key][i]!) / (2 * t),
      (c[id]![key][i]! - 2 * b[id]![key][i]! + v) / t ** 2] as [number, number, number]);
    return [id, { p: channel("p"), q: channel("q") }];
  }));
}
function bridge(scene: SceneDocument, objectId: string, startUs: number, endUs: number, eventIds: string[]): MotionTransition {
  const a = state(scene, objectId, startUs, -1), b = state(scene, objectId, endUs, 1);
  const duration = (endUs - startUs) / 1e6;
  const joints: MotionTransition["joints"] = {};
  for (const [id, left] of Object.entries(a)) {
    const right = b[id]!;
    if (left.q.reduce((sum, component, i) => sum + component[0] * right.q[i]![0], 0) < 0)
      right.q = right.q.map(component => component.map(v => -v) as [number, number, number]);
    joints[id] = {
      position: left.p.map((component, i) => hermiteControls(...component, ...right.p[i]!, duration)),
      quaternion: left.q.map((component, i) => hermiteControls(...component, ...right.q[i]!, duration)),
    };
    for (let k = 0; k <= 40; k++) {
      const q = joints[id]!.quaternion.map(curve => bezier(curve, k / 40));
      ensure(Math.hypot(...q) > .2 && joints[id]!.position.every(curve => Math.abs(bezier(curve, k / 40)) < 20),
        "replan-unstable-transition", { jointId: id, startUs, endUs, hint: "Use a shorter transition or different edit boundaries." });
    }
  }
  return { id: `transition:${startUs}:${endUs}`, startUs, endUs, eventIds, joints };
}

/** Deterministic, bounded local solve. Existing event boundaries/order and all root channels remain frozen. */
export function planMotionReplan(original: SceneDocument, request: MotionReplanRequest): MotionReplanResult {
  ensure(request && typeof request === "object" && Object.keys(request).every(k => ["objectId", "startUs", "endUs", "targets", "blendUs"].includes(k)), "invalid-replan-request");
  const { startUs, endUs } = request, blendUs = request.blendUs ?? 150_000;
  ensure(integerTime(startUs) && integerTime(endUs) && endUs > startUs && endUs - startUs <= 30_000_000, "replan-window-limit");
  ensure(Number.isSafeInteger(blendUs) && blendUs >= 20_000 && blendUs <= 500_000, "replan-blend-limit");
  ensure(Array.isArray(request.targets) && request.targets.length <= 32, "replan-target-limit");
  const scene = structuredClone(original), object = scene.objects.find(o => o.id === request.objectId);
  ensure(object && isMotionCompatibleCharacter(object), "replan-character-required");
  const events = (object.actionEvents ?? []).filter(e => e.motion).sort((a, b) => a.startUs - b.startUs);
  ensure(events.some(e => e.startUs < endUs && e.endUs > startUs), "replan-no-motion");
  const previousTransitions = object.motionTransitions ?? [];
  ensure(previousTransitions.every(t => t.endUs <= startUs || t.startUs >= endUs || (t.startUs >= startUs && t.endUs <= endUs)),
    "replan-window-cuts-transition", { hint: "Include the full existing transition in the edit interval." });
  object.motionTransitions = previousTransitions.filter(t => t.endUs <= startUs || t.startUs >= endUs);
  const summary: MotionReplanSummary = { objectId: object.id, startUs, endUs, peaks: [], transitions: [], changedEventIds: [] };
  const seen = new Set<string>();
  for (const target of request.targets) {
    ensure(target && Object.keys(target).every(k => ["eventId", "targetUs"].includes(k)) && !seen.has(target.eventId), "invalid-replan-target");
    seen.add(target.eventId);
    const event = events.find(e => e.id === target.eventId);
    ensure(event?.apex, "replan-mark-apex-first", { eventId: target.eventId });
    let bound: number | null = null;
    if (event.apex.binding) {
      const binding = event.apex.binding, clip = scene.dialogue?.find(c => c.id === binding.clipId);
      bound = clip ? wordAnchorUs(clip, binding.wordId, binding.anchor) : null;
      ensure(bound !== null, "replan-binding-needs-current-words", { eventId: event.id });
    }
    const targetUs = target.targetUs ?? (bound === null ? event.startUs + event.apex.offsetUs : bound + event.apex.binding!.offsetUs);
    ensure(integerTime(targetUs), "invalid-replan-peak");
    const beforeUs = event.startUs + event.apex.offsetUs;
    const result = beforeUs === targetUs ? { sourceUs: motionSourceState(event, event.apex.offsetUs)[0], minRate: 1, maxRate: 1 }
      : retime(event, startUs, endUs, targetUs);
    ensure(beforeUs >= startUs && beforeUs <= endUs && targetUs >= startUs && targetUs <= endUs, "replan-peak-outside-window");
    // An explicitly requested target on a bound action is a deliberate offset, never a silently changed word.
    if (bound !== null) event.apex.binding!.offsetUs = targetUs - bound;
    summary.peaks.push({ eventId: event.id, beforeUs, afterUs: targetUs, ...result });
  }
  const anchors = events.filter(e => e.apex).map(e => e.startUs + e.apex!.offsetUs).sort((a, b) => a - b);
  const cuts = [...new Set(events.flatMap(e => [e.startUs, e.endUs]))].filter(t => t > startUs && t < endUs).sort((a, b) => a - b);
  ensure(cuts.length <= 64, "replan-too-many-transitions");
  const windows: Array<{ startUs: number; endUs: number }> = [];
  for (const cut of cuts) {
    const a = Math.max(startUs, cut - blendUs, (anchors.filter(t => t <= cut).at(-1) ?? -Infinity) + 1);
    const b = Math.min(endUs, cut + blendUs, (anchors.find(t => t >= cut) ?? Infinity) - 1);
    ensure(b - a >= 20_000 && a < cut && b > cut, "replan-apex-too-close-to-join", { timeUs: cut });
    const previous = windows.at(-1);
    if (previous && a <= previous.endUs) previous.endUs = Math.max(previous.endUs, b);
    else windows.push({ startUs: a, endUs: b });
  }
  // Bake the base animation. Correction curves and live IK are evaluated after each bridge.
  const baseObject = { ...object, jointCurves: object.jointCurves?.filter(curve => curve.layer === "base"), ikConstraints: undefined };
  const baseScene = { ...scene, objects: scene.objects.map(actor => actor === object ? baseObject : actor) };
  const transitions = windows.map(w => bridge(baseScene, object.id, w.startUs, w.endUs,
    events.filter(e => e.endUs >= w.startUs && e.startUs <= w.endUs).map(e => e.id)));
  object.motionTransitions.push(...transitions);
  object.motionTransitions.sort((a, b) => a.startUs - b.startUs);
  summary.transitions = transitions.map(({ startUs, endUs, eventIds }) => ({ startUs, endUs, eventIds }));
  summary.changedEventIds = [...new Set([...summary.peaks.filter(p => p.beforeUs !== p.afterUs).map(p => p.eventId), ...transitions.flatMap(t => t.eventIds)])];
  ensure(summary.peaks.some(p => p.beforeUs !== p.afterUs) || transitions.length > 0, "replan-no-change");
  return { scene, summary };
}

/** Ordinary edits invalidate only transitions whose source motion/pose was changed. */
export function syncMotionEdits(before: SceneDocument, scene: SceneDocument): void {
  const motionKey = (event: CharacterActionEvent | undefined) => event && JSON.stringify([event.startUs, event.endUs, event.motion]);
  const basePose = (object: SceneDocument["objects"][number]) => JSON.stringify([object.pose, object.poseKeyframes, object.skeleton,
    (object.jointCurves ?? []).filter(curve => curve.layer === "base")]);
  for (const object of scene.objects) {
    const old = before.objects.find(o => o.id === object.id);
    if (!old) continue;
    for (const event of object.actionEvents ?? []) {
      const prior = old.actionEvents?.find(e => e.id === event.id);
      if (!prior?.motion?.timeMap || !event.motion?.timeMap) continue;
      if (JSON.stringify(prior.motion.timeMap) !== JSON.stringify(event.motion.timeMap)) continue;
      if (prior.motion.assetId !== event.motion.assetId || prior.motion.speed !== event.motion.speed || prior.motion.playback !== event.motion.playback) {
        delete event.motion.timeMap; continue;
      }
      const duration = event.endUs - event.startUs, oldDuration = prior.endUs - prior.startUs;
      if (duration !== oldDuration) event.motion.timeMap = event.motion.playback === "stretch"
        ? event.motion.timeMap.map(c => ({ ...c, startUs: Math.round(c.startUs * duration / oldDuration), endUs: Math.round(c.endUs * duration / oldDuration),
          ...(c.domain ? { domain: c.domain.map(t => Math.round(t * duration / oldDuration)) as [number, number] } : {}) }))
        : event.motion.timeMap.filter(c => c.startUs < duration).map(c => c.endUs > duration ? clipCurve(c, c.startUs, duration) : c);
    }
    if (basePose(old) !== basePose(object))
      delete object.motionTransitions;
    else if (object.motionTransitions) object.motionTransitions = object.motionTransitions.filter(t =>
      t.eventIds.every(id => motionKey(old.actionEvents?.find(e => e.id === id)) === motionKey(object.actionEvents?.find(e => e.id === id))) &&
      // A new motion may occupy a bridge's formerly empty tail without overlapping its old clips.
      !(object.actionEvents ?? []).some(e => e.motion && e.startUs < t.endUs && e.endUs > t.startUs &&
        motionKey(old.actionEvents?.find(prior => prior.id === e.id)) !== motionKey(e)));
  }
}
