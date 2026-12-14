import { cameraFocusSchema } from "./staging-tools";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DxError } from "@dx/contracts";
import {
  emptyWordAlignment, movementClips, sceneDurationUs, withSceneTimeline, wordAlignmentCurrent, wordTimingLocked,
  type SceneDocument, type StageDocument,
} from "@dx/previs";
import type { PrevisTools } from "./previs-tools";
import { read, scope, wrap, write } from "./previs-registration";

const id = z.string().trim().min(1).max(128);
const us = z.int().min(0).max(86_400_000_000);
const span = z.int().min(1).max(86_400_000_000);
const delta = z.int().min(-86_400_000_000).max(86_400_000_000);
const vec = z.tuple([z.number(), z.number(), z.number()]);
const ease = z.enum(["linear", "smooth", "hold"]).optional();
const track = z.enum(["transform", "pose"]);
const audio = z.strictObject({
  hash: z.string().regex(/^sha256:[0-9a-f]{64}$/).describe("Audio asset already imported into this project."),
  durationUs: span, offsetUs: us, peaks: z.array(z.number().min(0).max(1)).max(256),
  sourceMix: z.literal(true).optional(),
});
const mix = {
  gain: z.number().min(0).max(2), muted: z.boolean(), spatial: z.boolean(),
  refDistance: z.number().min(0.1).max(1000), rolloff: z.number().min(0).max(10),
};
const clip = z.strictObject({
  id, text: z.string().max(8000), startUs: us, durationUs: span, objectId: id.optional(), partnerId: id.optional(),
  audio: audio.optional(), gain: mix.gain.default(1), muted: mix.muted.default(false), spatial: mix.spatial.default(false),
  refDistance: mix.refDistance.default(1), rolloff: mix.rolloff.default(1), wordAlignmentEnabled: z.boolean().optional(),
});
const changeClip = z.strictObject({
  text: z.string().max(8000), startUs: us, durationUs: span, objectId: id.nullable(), partnerId: id.nullable(),
  audio: audio.nullable(), ...mix, wordAlignmentEnabled: z.boolean(), wordTimingLocked: z.boolean(),
}).partial();
const motion = z.strictObject({ assetId: id, playback: z.enum(["loop", "stretch"]), speed: z.number().min(0.1).max(4) });
const blocking = z.strictObject({
  id, gait: z.enum(["sneak", "stroll", "walk", "brisk", "run"]).optional(),
  mood: z.enum(["alert", "relaxed", "dejected"]).optional(), lookAt: id.optional(), lookCamera: id.optional(),
  holdUs: us.optional(), seat: z.strictObject({ height: z.number().min(0.2).max(1), heading: z.number().min(-10).max(10) }).optional(),
  cue: z.strictObject({ actorId: id, nodeId: id, delayUs: us }).optional(),
}).describe("Actor blocking mark on a position key. Use a stable ID to link another actor's arrival cue.");
const action = z.strictObject({ id, description: z.string().min(1).max(2000), startUs: us, endUs: us, motion: motion.optional() });
const shot = z.strictObject({ id, name: id, cameraId: id, inUs: us, outUs: us, regionId: id.optional() });
const kinds = z.enum(["shot", "dialogue", "action", "word", "transformKey", "poseKey", "cameraKey", "movement"]);
const edit = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("dialogue.add"), clip }),
  z.strictObject({ op: z.literal("dialogue.update"), clipId: id, patch: changeClip }),
  z.strictObject({ op: z.literal("dialogue.drag"), clipId: id, part: z.enum(["move", "start", "end"]), deltaUs: delta }),
  z.strictObject({ op: z.literal("dialogue.delete"), clipId: id }),
  z.strictObject({ op: z.literal("dialogue.wordTime"), clipId: id, wordId: id, startUs: us, endUs: us }),
  z.strictObject({ op: z.literal("actionEvent.add"), objectId: id, event: action }),
  z.strictObject({ op: z.literal("actionEvent.update"), objectId: id, eventId: id, patch: z.strictObject({
    description: action.shape.description, startUs: us, endUs: us, motion: motion.nullable(),
    apex: z.strictObject({ offsetUs: us }).nullable(),
  }).partial() }),
  z.strictObject({ op: z.literal("actionEvent.delete"), objectId: id, eventId: id }),
  z.strictObject({ op: z.literal("actionEvent.bindWord"), objectId: id, eventId: id, clipId: id, wordId: id,
    anchor: z.enum(["start", "center", "end"]).optional(), offsetUs: delta.optional() }),
  z.strictObject({ op: z.literal("actionEvent.unbindWord"), objectId: id, eventId: id }),
  z.strictObject({ op: z.literal("shot.add"), shot }),
  z.strictObject({ op: z.literal("shot.update"), shotId: id, patch: shot.omit({ id: true, regionId: true }).extend({ regionId: id.nullable() }).partial() }),
  z.strictObject({ op: z.literal("shot.delete"), shotId: id }),
  z.strictObject({ op: z.literal("shot.reorder"), shotIds: z.array(id).max(512) }),
  z.strictObject({ op: z.literal("object.keySet"), objectId: id, key: z.strictObject({
    timeUs: us, position: vec.optional(), rotation: vec.optional(), scale: vec.optional(), visible: z.boolean().optional(), ease,
    positionPath: z.array(vec).max(1024).optional().describe("Parent-local intermediate points between the previous and current position key."),
    blocking: blocking.nullable().optional(),
  }).refine(k => k.position || k.rotation || k.scale || k.visible !== undefined || k.blocking !== undefined || k.positionPath !== undefined, "Supply at least one transform channel") }),
  z.strictObject({ op: z.literal("pose.keySet"), objectId: id, key: z.strictObject({ timeUs: us, pose: z.record(id, vec), ease }) }),
  z.strictObject({ op: z.literal("object.keyMove"), kind: track, objectId: id, fromUs: us, toUs: us }),
  z.strictObject({ op: z.literal("object.keyDelete"), kind: track, objectId: id, timeUs: us }),
  z.strictObject({ op: z.literal("object.movementRange"), objectId: id, startUs: us, endUs: us }),
  z.strictObject({ op: z.literal("camera.movementRange"), cameraId: id, startUs: us, endUs: us }),
  z.strictObject({ op: z.literal("camera.keySet"), cameraId: id, key: z.strictObject({ timeUs: us, position: vec, target: vec, fov: z.number().min(5).max(150).optional(), rollDeg: z.number().min(-180).max(180).optional(), focus: cameraFocusSchema.optional(), ease }) }),
  z.strictObject({ op: z.literal("camera.keyMove"), cameraId: id, fromUs: us, toUs: us }),
  z.strictObject({ op: z.literal("camera.keyDelete"), cameraId: id, timeUs: us }),
  z.strictObject({ op: z.literal("timeline.fps"), fps: z.int().min(1).max(60) }),
]);

type Kind = z.infer<typeof kinds>;
type Entry = { kind: Kind; id: string; startUs: number | null; endUs?: number | null; objectId?: string; cameraId?: string; [key: string]: unknown };
const listOptions = {
  nodeId: scope.nodeId, sceneId: scope.sceneId, kinds: z.array(kinds).min(1).optional(),
  objectId: id.optional(), cameraId: id.optional(), startUs: us.optional(), endUs: us.optional(),
  offset: z.int().nonnegative().default(0), limit: z.int().min(1).max(256).default(64),
};
type Options = z.infer<z.ZodObject<typeof listOptions>>;

function timelineEvents(scene: SceneDocument, opt: Options) {
  if (opt.startUs !== undefined && opt.endUs !== undefined && opt.endUs <= opt.startUs)
    throw new DxError("input.invalid", { reason: "empty-timeline-window" });
  const rows: Entry[] = [];
  function add(entry: Entry) {
    if (opt.kinds && !opt.kinds.includes(entry.kind) || opt.objectId && entry.objectId !== opt.objectId || opt.cameraId && entry.cameraId !== opt.cameraId) return;
    if (opt.startUs !== undefined || opt.endUs !== undefined) {
      const t = entry.startUs;
      if (t === null || t >= (opt.endUs ?? Infinity) || (entry.endUs ?? t + 1) <= (opt.startUs ?? 0)) return;
    }
    rows.push(entry);
  }
  for (const s of scene.shots) add({ kind: "shot", id: s.id, name: s.name, cameraId: s.cameraId, startUs: s.inUs, endUs: s.outUs });
  for (const c of scene.dialogue ?? []) {
    add({ kind: "dialogue", id: c.id, text: c.text, objectId: c.objectId, partnerId: c.partnerId, startUs: c.startUs, endUs: c.startUs + c.durationUs,
      audio: c.audio && { hash: c.audio.hash, offsetUs: c.audio.offsetUs, durationUs: c.audio.durationUs }, muted: c.muted, gain: c.gain, spatial: c.spatial,
      refDistance: c.refDistance, rolloff: c.rolloff, wordAlignmentEnabled: !!c.wordAlignmentEnabled, wordTimingLocked: wordTimingLocked(c) });
    if (c.wordAlignmentEnabled && (!opt.kinds || opt.kinds.includes("word"))) {
      const a = wordAlignmentCurrent(c) ? c.wordAlignment! : emptyWordAlignment(c);
      for (const w of a.words) add({ kind: "word", id: w.id, clipId: c.id, objectId: c.objectId, text: w.text, timing: w.timing,
        relativeStartUs: w.startUs, relativeEndUs: w.endUs, startUs: w.startUs === null ? null : c.startUs + w.startUs,
        endUs: w.endUs === null ? null : c.startUs + w.endUs });
    }
  }
  for (const o of scene.objects) {
    for (const e of o.actionEvents ?? []) add({ kind: "action", id: e.id, objectId: o.id, description: e.description, startUs: e.startUs, endUs: e.endUs,
      assetId: e.motion?.assetId, playback: e.motion?.playback, speed: e.motion?.speed, apex: e.apex, peakUs: e.apex && e.startUs + e.apex.offsetUs });
    for (const k of o.keyframes) add({ kind: "transformKey", id: o.id, objectId: o.id, startUs: k.timeUs,
      position: k.position, rotation: k.rotation, scale: k.scale, visible: k.visible, ease: k.ease, blocking: k.blocking, intermediatePathPoints: k.positionPath?.length });
    for (const k of o.poseKeyframes ?? []) add({ kind: "poseKey", id: o.id, objectId: o.id, startUs: k.timeUs, joints: Object.keys(k.pose), ease: k.ease });
  }
  for (const c of scene.cameras) for (const k of c.motion.keyframes ?? [])
    add({ kind: "cameraKey", id: c.id, cameraId: c.id, startUs: k.timeUs, position: k.position, target: k.target, fov: k.fov, rollDeg: k.rollDeg, focus: k.focus, ease: k.ease });
  if (!opt.kinds || opt.kinds.includes("movement"))
    for (const m of movementClips(scene)) add({ kind: "movement", id: m.clipId, name: m.name, [m.kind === "camera" ? "cameraId" : "objectId"]: m.id,
      startUs: m.startUs, endUs: m.endUs, keyCount: m.keyCount });
  rows.sort((a, b) => (a.startUs ?? Infinity) - (b.startUs ?? Infinity));
  const end = opt.offset + opt.limit;
  return { total: rows.length, nextOffset: end < rows.length ? end : null, events: rows.slice(opt.offset, end) };
}

export function registerTimelineTools(server: McpServer, tools: PrevisTools) {
  server.registerTool("previs_timeline_read", {
    title: "Read scene timeline tracks and events", annotations: read, inputSchema: listOptions,
    description: "Read a page of saved timeline events in scene microseconds, ordered by time. Filter by track kind, owner or half-open window. Untimed words have null times. Word IDs belong to one clip. Keys are identified by owner, track and startUs. Read head and revision before editing.",
  }, args => wrap(async () => {
    const { scene, projectId, branchId, head } = await tools.read(args) as { scene: SceneDocument; projectId: string; branchId: string; head: string };
    const timeline = withSceneTimeline(scene);
    return { projectId, branchId, head, nodeId: args.nodeId, sceneId: scene.sceneId, revision: scene.revision, fps: scene.exportSettings.fps,
      durationUs: sceneDurationUs(timeline), ...timelineEvents(timeline, args) };
  }));
  server.registerTool("previs_timeline_edit", {
    title: "Edit timeline events, words, motion and keys", annotations: write,
    inputSchema: { ...scope, dryRun: z.boolean().optional(), edits: z.array(edit).min(1).max(99) },
    description: "Apply ordered edits to one scene in one undo step. All times are integer scene microseconds except dialogue.wordTime (relative to clip start) and action apex.offsetUs (relative to event start). dialogue.drag moves a whole clip or trims one edge with its audio. Use existing project audio hashes. Manual word edits require enabled, unlocked timings. Query exact IDs first. actionEvent.update.patch.apex replaces the marker and clears its prior binding; bind it with actionEvent.bindWord. Key moves preserve other channels and reject occupied times. Object/pose keySet merges channels or joints at the same time. movementRange retimes a whole camera or object path. Use dryRun to validate and a new commandId to commit. Retry a transport failure with identical arguments.",
  }, ({ edits, ...args }) => wrap(async () => {
    const operations = edits.map(e => {
      if (e.op === "dialogue.add") return { ...e, clip: { ...e.clip, clock: "source" } };
      if (e.op === "shot.add") return { ...e, shot: { ...e.shot, speed: 1 } };
      return e;
    });
    const receipt = await tools.write("previs.apply", { ...args, operations: [{ op: "timeline.unify" }, ...operations] });
    if (!receipt.ok) return receipt;
    const result = receipt.value as { document: StageDocument };
    const scene = result.document.scenes.find(s => s.sceneId === args.sceneId)!;
    const { value: _value, ...meta } = receipt;
    return { ...meta, sceneId: scene.sceneId, revision: args.dryRun ? args.expectedSceneRevision : scene.revision, dryRun: !!args.dryRun, edits: edits.length };
  }));
}
