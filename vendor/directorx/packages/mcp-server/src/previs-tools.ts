import { registerProductionTools } from "./production-tools";
import { registerTerrainTools } from "./terrain-tools";
import { registerViewTools } from "./view-tools";
import { registerSurfaceContactTools } from "./surface-contact-tools";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { referenceFilmSkill, referenceFilmSkillName } from "@dx/previs/reference-film-skill";
import {
  DxError,
  MotionReplanInput,
  RoadDrawRequest,
  StageMediaPick,
  RoadPresetsRequest,
  PROTOCOL,
  type CommandResult,
} from "@dx/contracts";
import { registerTimelineTools } from "./timeline-tools";
import { registerStageOperatorTools } from "./stage-operator-tools";
import { registerJointCurveTools } from "./joint-curve-tools";
import { scope, read, write, wrap } from "./previs-registration";
import type { CoreLike } from "./tools";

export interface PrevisFocus {
  projectId: string;
  branchId: string;
  nodeId: string;
  sceneId: string;
  regionId?: string;
  objectIds?: string[];
}
const settings = z.strictObject({
  width: z.int().min(64).max(3840),
  height: z.int().min(64).max(3840),
  fps: z.int().min(1).max(60),
});
export type PrevisWrite = z.infer<z.ZodObject<typeof scope>>;

/** No implicit reread/retry for writes: stale requests must be replanned against the new revision. */
export class PrevisTools {
  private readonly focus?: PrevisFocus;
  constructor(
    private readonly core: CoreLike,
    focus?: PrevisFocus,
  ) {
    this.focus = focus ? structuredClone(focus) : undefined;
  }
  private checkScope(scope: { projectId: string; branchId: string }): void {
    if (
      this.focus &&
      (scope.projectId !== this.focus.projectId ||
        scope.branchId !== this.focus.branchId)
    )
      throw new DxError("state.stale", {
        reason: "previs-captured-scope-moved",
      });
  }
  async list(nodeId?: string): Promise<unknown> {
    const result = await this.core.read<{
      projectId: string;
      branchId: string;
    }>({ kind: "previs.list", ...(nodeId ? { nodeId } : {}) });
    this.checkScope(result);
    return result;
  }
  async read(args: { nodeId?: string; sceneId?: string }): Promise<unknown> {
    const nodeId = args.nodeId ?? this.focus?.nodeId;
    const sceneId =
      args.sceneId ??
      (!args.nodeId || args.nodeId === this.focus?.nodeId
        ? this.focus?.sceneId
        : undefined);
    if (!nodeId)
      throw new DxError("input.invalid", {
        reason: "previs-node-required",
        hint: "Use previs_list to discover real IDs",
      });
    const result = await this.core.read<{
      projectId: string;
      branchId: string;
    }>({ kind: "previs.read", nodeId, ...(sceneId ? { sceneId } : {}) });
    this.checkScope(result);
    return result;
  }
  async inspect(query: Record<string, unknown>) {
    const result = await this.core.read<{ projectId: string; branchId: string }>(query);
    this.checkScope(result);
    return result;
  }
  async write(
    operation: "previs.apply" | "previs.preview" | "previs.export",
    args: PrevisWrite & Record<string, unknown>,
  ): Promise<CommandResult> {
    const { projectId, branchId, expectedHead, commandId, ...payload } = args;
    this.checkScope({ projectId, branchId });
    return this.core.dispatch({
      protocol: PROTOCOL,
      projectId,
      branchId,
      expectedHead,
      commandId,
      operation,
      payload,
    });
  }
  async status(args: {
    jobId?: string;
    nodeId?: string;
    sceneId?: string;
    commandId?: string;
  }): Promise<unknown> {
    if (args.commandId)
      return this.core.read({
        kind: "previs.receipt",
        commandId: args.commandId,
      });
    return this.core.read({ kind: "previs.job-status", ...args });
  }
  replan(method: string, args: { projectId: string; branchId: string } & Record<string, unknown>): Promise<unknown> {
    this.checkScope(args); return this.core.call(`replan.${method}`, args);
  }
  roadPresets(): Promise<unknown> { return this.core.call("road.presets", {}); }
  drawRoad(args: RoadDrawRequest): Promise<unknown> {
    this.checkScope(args);
    if (this.focus && (args.nodeId !== this.focus.nodeId || args.sceneId !== this.focus.sceneId))
      throw new DxError("state.stale", { reason: "road-captured-scene-moved" });
    return this.core.call("road.draw", args);
  }
  cloudAssets(args: { query?: string; offset?: number; limit?: number; kind?: string }): Promise<unknown> {
    return this.core.call("cinemap.cloud-search", args);
  }
  placeCloudAsset(args: PrevisWrite & { assetId: string; position?: [number, number, number] }): Promise<unknown> {
    this.checkScope(args);
    if (this.focus && (args.nodeId !== this.focus.nodeId || args.sceneId !== this.focus.sceneId))
      throw new DxError("state.stale", { reason: "cloud-captured-scene-moved" });
    return this.core.call("cinemap.cloud-place", args);
  }
  cinemapCatalog(args: { library?: string; query?: string; offset?: number; limit?: number } = {}): Promise<unknown> { return this.core.call("cinemap.catalog", args); }
  importCinemap(args: PrevisWrite & { templateId: string; source?: "builtin" | "archive" }): Promise<unknown> {
    this.checkScope(args);
    return this.core.call("cinemap.import", args);
  }
  alignment(method: "alignment.start" | "alignment.status" | "alignment.cancel",
    args: { projectId: string; branchId: string } & Record<string, unknown>): Promise<unknown> {
    this.checkScope(args);
    return this.core.call(method, args);
  }
}

const operationHelp = `Atomic scene operations; one undo point. Supported op names: scene.create {name,sceneId?,afterSceneId?}; scene.rename {name}; scene.delete (submit alone; deletes the current scene, replacing the last scene with a fresh blank scene); scene.reorder {sceneIds}; template.apply; object.add {object}; object.update {objectId,patch}; character.tier.set {shotId,objectId,tier:L0|L1|L2}; object.delete/duplicate {objectId,newId?}; object.bind {objectId,characterId,jointId,offset}; object.unbind {objectId,timeUs}; actionEvent.add {objectId,event:{id,startUs,endUs,description,motion?}}; actionEvent.update {objectId,eventId,patch:{startUs?,endUs?,description?,motion?}}; actionEvent.delete {objectId,eventId}; camera.add/update/delete; shot.add/update/delete/reorder; region.add/update/delete/duplicate; light.add/update/delete; environment.set {environment} (background, groundColor, groundVisible, groundSize, optional atmosphere; pass the full atmosphere object when updating it: enabled, hour 0–24, hoursPerSecond 0–24, weather clear/cloudy/overcast/rain/storm/snow/fog, amount 0–1, windSpeed 0–30 m/s, windHeading 0–360 degrees toward clockwise from north, backdrop open/hills/city, optional wetness/snowCover/mist 0–1); planning.set {planning}; task.add/update/delete; exportSettings.set {settings}. For add use the matching full object from previs_read; update uses the appropriate stable id and patch. Set an optional parentId, followObjectId or regionId to null to clear it over JSON; use object.unbind to preserve world pose when removing a hand binding. All positions are metre XYZ triples, rotations radian XYZ triples, time integer microseconds. Camera motion.type is fixed/dolly/truck/orbit/keyframes. Objects use transform {position,rotation,scale}, size, visible, collision and keyframes. Characters optionally store actionEvents, scene-time planning annotations with nonempty descriptions (max 2000 characters), unique event IDs and 0 <= startUs < endUs <= 86400000000. Events without motion may overlap as descriptions. Optional motion:{assetId,playback:"loop"|"stretch",speed} plays a clip from previs_read.motionLibrary. Read this catalog for current IDs and durations, including builtin.walking.v1 and builtin.walking-31f.v1 for the two walk cycles. Loop uses speed 0.1–4; stretch fits one cycle to the interval and ignores speed. Motion intervals on one character cannot overlap. Clips animate standard humanoid/Mixamo joints in preview/export; root XZ remains in-place and travel still uses transform/path keys. Unknown assets and incompatible rigs are rejected. Use actionEvent operations to add, retime, rewrite or delete one event, or object.update.patch.actionEvents to replace the list (null clears it). patch.motion:null removes only the skeletal clip. Preserve unrelated root/pose keys when changing event timing. object.update.patch.color accepts a #RRGGBB character identity color; neutral legacy colors receive an editor-only automatic palette. Pose is a joint-semantic-id to local rotation mapping; poseKeyframes are independent from root keyframes. Regions use vertices [[x,z],...], minY,maxY,name,description. Cross-scene references, self-intersecting regions, invalid IDs and reserved executor records are rejected for the entire batch.`;

const meshHelp = " Imported project meshes are listed in scene.meshAssets as {id,hash,name,source?}; object.assetId references one of these IDs and object.size restores the normalized mesh's dimensions. The immutable geometry stays in the project and appears in editing, previews and exports. Reuse an existing mesh ID when duplicating or adding an instance. mesh.add {asset} registers a descriptor for geometry already ingested into this project; mesh.delete {assetId} requires deleting its instances first. scene.import {scene} replaces the current scene in a single undoable operation, preserving its sceneId and advancing its revision; submit it alone with empty exports/receipts. It requires all referenced mesh files to exist and match their content hashes. Scene transforms, paths, cameras and other edits still use the ordinary operations; never embed geometry arrays in scene documents.";

const dialogueHelp = " Dialogue: dialogue.add {clip}, dialogue.update {clipId,patch}, dialogue.delete {clipId}. Read scene.dialogue for exact IDs, audio metadata and per-clip wordAlignmentEnabled/wordTimingLocked. dialogue.update.patch.wordAlignmentEnabled toggles only that clip; disabling preserves timings and suspends bindings. To compute real timings use previs_align_dialogue, then poll; never fabricate alignment from text length or call this speech generation. wordAlignment {text,audioHash?,audioOffsetUs,durationUs,method,model?,words} is valid only when those source fields match the current clip. Each word has stable id,text,charStart,charEnd,startUs,endUs,score?,timing:aligned|manual|missing. Word times are relative to dialogue start (not audio file offset); a scene anchor is clip.startUs + word start/center/end. wordTimingLocked is independent of wordAlignmentEnabled: true locks individual word movement/resizing but still allows selection and action binding; absent defaults to locked only for current CTC audio alignment without manual corrections. For a user-authorized manual timing correction explicitly set wordTimingLocked:false (can share the correction batch); never change locked words without unlocking. To restore audio alignment use previs_align_dialogue, which replaces timings and saves wordTimingLocked:true atomically. Preserve the entire alignment and other words, change only that word's startUs/endUs and timing:manual (remove its obsolete score), then dialogue.update.patch.wordAlignment. Missing/low-confidence words cannot be bound until reviewed/timed. Action peaks are explicit authored annotations, never inferred from a loud syllable. Mark via actionEvent.update {objectId,eventId,patch:{apex:{offsetUs}}}; offsetUs is from action start, integer and 0 <= offsetUs < event duration. This replaces apex including its binding; to preserve a binding copy it from the read. apex:null removes it. Bind a timed word with actionEvent.bindWord {objectId,eventId,clipId,wordId,anchor?:start|center|end,offsetUs?:signed microseconds}; default center, offset 0. Requires a motion event with an apex, enabled/current timings and the same character (or narrator). Read actual word IDs; repeated words have different IDs/character spans, never guess an occurrence. The operation validates and translates the entire action so action.startUs + apex.offsetUs = clip.startUs + wordAnchor + binding.offsetUs, preserving duration and unrelated root/pose keys. Combine marking and binding in one atomic batch/undo point; conflicts or negative start reject the entire batch. actionEvent.unbindWord {objectId,eventId} keeps peak and current timing. Do not use a raw apex.binding patch to bypass these prerequisites. No automatic recommendation of peaks, actions or word choices.";

export function registerPrevisTools(
  server: McpServer,
  core: CoreLike,
  focus?: PrevisFocus,
): void {
  const tools = new PrevisTools(core, focus);
  registerStageOperatorTools(server, tools);
  registerJointCurveTools(server, tools);
  registerProductionTools(server, tools, core);
  registerTerrainTools(server, core, focus);
  registerViewTools(server, core);
  registerSurfaceContactTools(server, core);
  registerTimelineTools(server, tools);
  server.registerTool("previs_media_pick", {
    title: "Choose a local media file or dialogue text",
    description: "Opens the native file picker in the desktop app. The person chooses one file to share with the Director. Audio/video/images are imported into the current project and return assetHash, actual mediaType and available durationUs/dimensions. TXT returns UTF-8 text up to 8,000 characters for a separate dialogue edit. Cancel returns cancelled:true. Requires an open desktop project. Read the current scope again after importing.",
    inputSchema: StageMediaPick.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, args => wrap(() => core.call("stage.media.pick", args)));
  server.registerTool("previs_road_presets", {
    title: "List road styles", annotations: read, inputSchema: RoadPresetsRequest,
    description: "List the construction panel's native road styles and their default widths in metres. Use the returned id as presetId.",
  }, () => wrap(() => tools.roadPresets()));
  server.registerTool("previs_draw_road", {
    title: "Draw an editable road", annotations: write, inputSchema: RoadDrawRequest,
    description: "Draw one native road through 2–256 world-space [x,y,z] ground contacts in metres (Y up). Supply the exact project, branch, head, node, scene and revision from previs_read. Set width in metres (0.5–64) or use the preset width. fitRoadbed and openWalls default to true, matching the construction panel. roadOffset adjusts deck height when grading. Returns roadObjectId, head and sceneRevision for one undoable edit. Retry an identical commandId after transport loss. For a stale edit, read the scene again and replan with a new commandId.",
  }, args => wrap(() => tools.drawRoad(args)));
  server.registerTool(
    "previs_list",
    {
      title: "List 3D scenes",
      description:
        "Discover exact stage node IDs, scene IDs and revisions in this project.",
      inputSchema: { nodeId: z.uuid().optional() },
      annotations: read,
    },
    (args) => wrap(() => tools.list(args.nodeId)),
  );
  server.registerTool("previs_reference_skill", {
    title: "Read the reference film staging skill",
    description: "Read the built-in workflow for reviewing source shots, staging cast and props, reconstructing dialogue, and comparing an editable 3D scene with its film.",
    inputSchema: { language: z.enum(["en", "zh"]).default("en") },
    annotations: read,
  }, ({ language }) => wrap(() => ({
    name: referenceFilmSkillName, language, markdown: referenceFilmSkill(language),
  })));
  server.registerTool("previs_cloud_assets", {
    title: "Search the cloud asset library", annotations: { ...read, openWorldHint: true },
    inputSchema: { query: z.string().max(256).optional(), offset: z.int().nonnegative().optional(), limit: z.int().min(1).max(100).optional(),
      kind: z.enum(["model", "interior", "terrain", "vegetation", "road", "wall"]).optional() },
    description: "Search the stage's Cinemap OSS catalog by name, category, alias or ID. Returns total and a page of matching entries. Use the entry id in previs_place_cloud_asset. Catalog and assets are cached locally after first access.",
  }, args => wrap(() => tools.cloudAssets(args)));
  server.registerTool("previs_cloud_preview", {
    title: "View a cloud library card image", annotations: { ...read, openWorldHint: true },
    inputSchema: { scope: z.enum(["scene", "asset"]), id: z.string().min(1).max(128) },
    description: "Inspect the actual thumbnail for a cloud scene from previs_cinemap_catalog or an object from previs_cloud_assets before importing it.",
  }, async ({ scope, id }) => {
    try {
      const url = scope === "scene" ? await core.call<string | null>("cinemap.scene-preview", { templateId: id })
        : await core.call<string | null>("cinemap.cloud-preview", { assetId: id });
      const image = url && /^data:(image\/(?:jpeg|webp));base64,(.+)$/.exec(url);
      if (!image) throw new DxError("asset.missing", { reason: "cloud-preview-unavailable", id });
      return { content: [{ type: "image" as const, mimeType: image[1]!, data: image[2]! }] };
    } catch (error) { return wrap(() => { throw error; }); }
  });
  server.registerTool("previs_place_cloud_asset", {
    title: "Place a cloud asset in the current scene", annotations: { ...write, openWorldHint: true },
    inputSchema: { ...scope, assetId: z.string().min(1).max(128), position: z.tuple([z.number(), z.number(), z.number()]).optional() },
    description: "Place one catalog asset as a movable static object with project-owned geometry. Pass an id returned by previs_cloud_assets, the observed branch/head and scene revision. Optional position is the bottom-center XYZ in metres (Y up), default [0,0,0]. Rooms, sample paths and terrain models place as static meshes; use terrain editing tools for editable roads or brush strokes. One undoable edit. Returns objectId. Retry the identical request with the same commandId.",
  }, args => wrap(() => tools.placeCloudAsset(args)));
  server.registerTool("previs_cinemap_catalog", {
    title: "Browse cloud scenes and local Cinemap archives", annotations: read,
    inputSchema: { library: z.enum(["cloud", "archive"]).optional(), query: z.string().max(256).optional(),
      offset: z.int().nonnegative().optional(), limit: z.int().min(1).max(100).optional() },
    description: "Find scene IDs by Chinese or English name, category, ID or description. Use library=cloud for the on-demand OSS scene library, or archive for a configured personal archive. Returns importability, source geometry scope and known omissions. Select a result with previs_import_cinemap. Specify limit or query for paged results. An empty request retains the complete catalog.",
  }, args => wrap(() => tools.cinemapCatalog(args)));
  server.registerTool("previs_import_cinemap", {
    title: "Import a Cinemap scene", annotations: write,
    description: "Download an editable template or import a QZ scene from the cloud library. Also supports configured local archives. Pass templateId and source from previs_cinemap_catalog; omitting source prefers built-in. Append a new scene after the referenced current scene without replacing user work, as one undoable edit. Read exact head and scene revision first. Returns new sceneId, object/mesh counts and limitations. Preserves the authenticated agent actor. Cloud templates use a signed, checksum-verified download on first use. Reuse the identical commandId only for an identical transport retry; stale heads require replanning.",
    inputSchema: { ...scope, templateId: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,127}$/), source: z.enum(["builtin", "archive"]).optional() },
  }, args => wrap(() => tools.importCinemap(args)));
  const replanQuery = { projectId: z.uuid(), branchId: z.uuid(), planId: z.uuid() };
  const replanWrite = { ...replanQuery, commandId: z.uuid(), expectedHead: z.uuid() };
  const { taskId: _task, ...replanScope } = scope;
  server.registerTool("previs_replan", {
    title: "Preview a local motion replan", annotations: write,
    description: "Create an unsaved, immediately ready local motion draft shown in the desktop. Read exact head/revision and existing action/peak IDs first. request:{objectId,startUs,endUs,targets:[{eventId,targetUs?}],blendUs?}. All times are scene-time integer microseconds; edit window <=30s; blendUs is transition half-width, default 150000, range 20000..500000. targets:[] smooths cuts only. Each target requires an authored apex; omitted targetUs uses its valid enabled word binding (or unchanged peak). An explicit target updates the existing word offset, without selecting a new word. Retimes the same asset pose with bounded monotonic speed curves, preserving action start/end/order, root paths, other actors and samples outside the window. Targets must remain inside their action and edit window. Intersected old transitions must fit wholly inside; impossible/rate-limited moves fail atomically. No IK, new animation generation or automatic recommendations. Returns planId (= commandId), state:preview and exact peak/transition summary; does not move project head. One draft at a time. Inspect with previs_replan_preview/status, then apply or cancel. Identical commandId retry returns the original plan; never silently refresh stale scope.",
    inputSchema: { ...replanScope, request: MotionReplanInput },
  }, args => wrap(() => tools.replan("start", args)));
  server.registerTool("previs_replan_status", {
    title: "Inspect motion replan status", annotations: read, inputSchema: replanQuery,
    description: "Read a session-local draft summary and state: preview/applying/applied/cancelled/stale. Includes peak before/after, sampled source time, speed bounds and transition intervals. Planning is synchronous; there is no invented progress percent. Applied receipts may describe a change subsequently undone by the person. Draft IDs expire on project close.",
  }, args => wrap(() => tools.replan("status", args)));
  server.registerTool("previs_replan_preview", {
    title: "Render an unsaved replan frame", annotations: write,
    inputSchema: { ...replanWrite, timeUs: z.int().min(0).max(86_400_000_000), cameraId: z.string().min(1).max(128).optional() },
    description: "Queue a clean PNG of the unsaved motion candidate at an exact scene time. Requires the draft's original head; never uses a different scene version. Returns jobId; poll previs_job_status for the image. Does not apply the draft. Compare several frames around the marked peak and both sides of the transition; one still frame cannot demonstrate smooth motion. Cancelling the plan also cancels unfinished sample jobs.",
  }, args => wrap(() => tools.replan("frame", args)));
  server.registerTool("previs_replan_apply", {
    title: "Apply a reviewed motion replan", annotations: write, inputSchema: replanWrite,
    description: "Commit this ready draft as ONE ordinary undoable previs.apply edit attributed to the authenticated caller. Uses exact original head/revision; any intervening edit makes the draft stale. The UI can undo/redo it. Retry only identical commandId/arguments after uncertain transport; a cached receipt never re-applies an edit the person undid. Applying has already crossed the atomic commit boundary; cancellation then reports applying/applied truthfully.",
  }, args => wrap(() => tools.replan("apply", args)));
  server.registerTool("previs_replan_cancel", {
    title: "Discard an unsaved motion replan", annotations: write, inputSchema: replanQuery,
    description: "Discard a preview or stale draft and cancel its unfinished frame jobs. Leaves all scene content and undo history unchanged. Idempotent. An already applied plan requires ordinary undo; this call does not revert it.",
  }, args => wrap(() => tools.replan("cancel", args)));
  server.registerTool("previs_align_dialogue", {
    title: "Align dialogue words to local audio", annotations: { ...write, openWorldHint: true },
    description: "Start asynchronous local forced alignment for one saved dialogue, returning jobId (= commandId) immediately. Read exact scope/head/revision first; the clip must have wordAlignmentEnabled:true and project audio. Enable only the requested clip via previs_apply, then reread. Mandarin/English, <=30 seconds, <=512 characters. Uses the same CPU worker as the UI; first use downloads a verified model, never uploads audio, needs no paid approval. Poll previs_alignment_status until succeeded/failed/cancelled; do not infer success from progress or write other scene edits while running. Success saves wordAlignment, wordTimingLocked:true and dependent action movement as ONE undoable previs.apply, preserving the agent actor. Any intervening head/scene/source change fails stale without overwriting; read and replan with a new commandId. Repeat identical commandId/arguments only for a transport retry. Existing manual timings in that clip are replaced on success; no other dialogue is enabled or aligned. Low-confidence words remain missing for review. No automatic action/word recommendation.",
    inputSchema: { ...scope, clipId: z.string().min(1).max(128) },
  }, args => wrap(() => tools.alignment("alignment.start", args)));
  const alignmentQuery = { projectId: z.uuid(), branchId: z.uuid(), jobId: z.uuid() };
  server.registerTool("previs_alignment_status", {
    title: "Query local word alignment", annotations: read, inputSchema: alignmentQuery,
    description: "Poll a word-alignment job with its original project/branch/jobId. Returns state (queued/running/cancelling/committing/succeeded/cancelled/failed), stage (preparing/downloading/decoding/aligning/saving/done), optional stage-local percent, saved receipt, exact words/IDs/times, needsReview count or failure. Wait about 1–2 seconds between polls. Job records last until project close (up to 256 starts per session). After reopen use previs_job_status(commandId) for the durable save receipt and previs_read for current data. A historical succeeded job does not reapply an undone edit.",
  }, args => wrap(() => tools.alignment("alignment.status", args)));
  server.registerTool("previs_cancel_alignment", {
    title: "Cancel local word alignment", annotations: write, inputSchema: alignmentQuery,
    description: "Cancel the identified alignment job without saving partial timings or creating an undo step; does not cancel unrelated UI/agent jobs. Poll until cancelled. Idempotent. Once committing/succeeded, cancellation is too late and returns that state unchanged; only the person can undo the completed content edit. Original job scope is required, not the current UI selection.",
  }, args => wrap(() => tools.alignment("alignment.cancel", args)));
  server.registerTool(
    "previs_read",
    {
      title: "Read 3D stage",
      description:
        "Read the committed stage and scene with project, branch, head, scene revision, objects including character actionEvents and authored colors, cameras, shots, whiteModelShots (per-shot actor tiers and scene-time prompt segments), regions, planning, dialogue with optional wordAlignmentEnabled/wordTimingLocked/wordAlignment and action apex/binding metadata, and jobs. motionLibrary lists available skeletal clips with stable IDs, names, source and durationUs. assetLibrary identifies the cloud search and placement tools. propLibrary contains compatibility metadata for legacy props already present in the document. Find a model with previs_cloud_assets and use its ID with previs_place_cloud_asset. creationDefaults supplies complete uncommitted box, character with detailed humanoid skeleton, camera and region payloads with fresh IDs for add operations; they are not existing scene instances. Defaults only to this turn's captured scope, never the live UI selection.",
      inputSchema: {
        nodeId: z.uuid().optional(),
        sceneId: z.string().min(1).max(128).optional(),
      },
      annotations: read,
    },
    (args) => wrap(() => tools.read(args)),
  );
  server.registerTool(
    "previs_apply",
    {
      title: "Edit 3D stage atomically",
      description:
        "In-app Director turns edit ordinary staging. Use the native road tool for roads. Direct terrain, mesh descriptor, whole-scene replacement and stage deletion operations are restricted. Mesh edits on ordinary props use the person's next-message prop permission. Use previs_character_reshape for a character's body size or build; the desktop requests approval by name for each affected character in the turn. Posing and movement use their regular tools. " + operationHelp + meshHelp + dialogueHelp + " For local peak retiming and smooth action joins, use previs_replan and its preview/apply/cancel tools; they expose a reviewable draft. motion.replan {request} is the underlying standalone atomic operation; never batch it with other operations or hand-edit compiled motion.timeMap/motionTransitions. " +
        " Read exact IDs and revisions first. dryRun validates without editing. Never silently refresh a stale head. Retry a transport-unknown command with the identical commandId, or query previs_job_status(commandId).",
      inputSchema: {
        ...scope,
        operations: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
        dryRun: z.boolean().optional(),
      },
      annotations: write,
    },
    (args) => wrap(() => tools.write("previs.apply", args)),
  );
  server.registerTool(
    "previs_preview",
    {
      title: "Inspect a clean 3D sample frame",
      description:
        "Queue a clean PNG sample from the frozen scene revision. Use frame (zero-based cut-program frame), OR timeUs (scene time in integer microseconds, 0 to 24 hours, including before shots exist). Never combine frame/timeUs. Optional cameraId selects a same-scene camera at the evaluated scene time; otherwise the shot camera or first camera is used. Poll previs_job_status for the image; editor outlines, diagnostics and handles never render into the image.",
      inputSchema: {
        ...scope,
        frame: z.int().min(0).max(216_000).optional(),
        timeUs: z.int().min(0).max(86_400_000_000).optional(),
        cameraId: z.string().min(1).max(128).optional(),
        settings: settings.optional(),
      },
      annotations: write,
    },
    (args) => wrap(() => tools.write("previs.preview", args)),
  );
  server.registerTool(
    "previs_export",
    {
      title: "Export previs media, structured data or a reconstruction ZIP",
      description:
        "Freeze this exact scene revision and export locally: format video (default) produces H.264 MP4; audio produces a 48 kHz stereo PCM WAV mix of imported/recorded dialogue with timing, mute, gain and spatial placement; reconstruction-bundle produces a ZIP with reconstruction.mp4 (including the stage audio mix when present), its first rendered frame first-frame.png and range-relative timed prompts in prompts.json and prompts.srt. JSON identifies any interval without a prompt. package produces a portable directory with proxy video, scratch audio, script, cameras, anchors, pose_keyframes.jsonl and pose_samples.jsonl, source resources, and local-edit metadata. Anchor pose references use record IDs. Missing inputs and uncomputed downstream fields are explicit; do not claim measured alignment, physical validity or generated-video ground truth. Optional baselineHead selects an ancestor of the current head for package edit comparison; omitted uses the nearest previous scene revision, with unavailable baseline marked missing. Range {startFrame,endFrame} uses output frames at settings.fps (or scene export fps), start inclusive/end exclusive; omit for full duration. Poll previs_job_status for progress and outputFile (reconstruction ZIP), outputDirectory (structured package) or assetHash (media); previs_cancel cancels unfinished jobs. Video/audio create media cards; packages are saved under the project exports directory. The video-only format is silent. Structured packages keep scratch audio separate. Free local render only; no model invocation or upload.",
      inputSchema: { ...scope, format: z.enum(["video", "audio", "package", "reconstruction-bundle"]).optional(), baselineHead: z.uuid().optional(), settings: settings.optional(), range: z.strictObject({ startFrame: z.int().min(0), endFrame: z.int().min(1) }).optional() },
      annotations: write,
    },
    (args) => wrap(() => tools.write("previs.export", args)),
  );
  server.registerTool(
    "previs_job_status",
    {
      title: "Read 3D jobs or command receipts",
      description:
        "Query commandId after an unknown result, or retrieve export/preview records by jobId/nodeId/sceneId. Poll queued/rendering progress until succeeded, failed or cancelled. Successful preview jobs return an inspectable PNG; audio/video return assetHash and reconstruction bundles return an absolute ZIP outputFile; structured packages return outputDirectory and packageReport with media availability and missing items. Read packageReport before claiming completeness. Jobs remain tied to their original scene, revision and branch.",
      inputSchema: {
        jobId: z.uuid().optional(),
        commandId: z.uuid().optional(),
        nodeId: z.uuid().optional(),
        sceneId: z.string().min(1).max(128).optional(),
      },
      annotations: read,
    },
    async (args) => {
      const result = await wrap(() => tools.status(args));
      if (args.jobId && !args.commandId && !result.isError) {
        const value = (
          "structuredContent" in result
            ? result.structuredContent.data
            : undefined
        ) as { jobs?: Array<{ kind: string; state: string }> } | undefined;
        if (
          value?.jobs?.[0]?.kind === "preview" &&
          value.jobs[0].state === "succeeded"
        ) {
          try {
            const frame = await core.read<{ data: string; mimeType: string }>({
              kind: "previs.frame",
              jobId: args.jobId,
            });
            return {
              ...result,
              content: [
                ...result.content,
                {
                  type: "image" as const,
                  data: frame.data,
                  mimeType: frame.mimeType,
                },
              ],
            };
          } catch {
            /* The receipt still describes the completed asset even if its bytes went missing. */
          }
        }
      }
      return result;
    },
  );
  server.registerTool(
    "previs_diagnostics",
    {
      title: "Inspect character collisions",
      description:
        "Read current-frame derived body-part penetration details. Does not move characters, edit poses, clamp trajectories or block export.",
      inputSchema: {
        nodeId: z.uuid(),
        sceneId: z.string().min(1).max(128),
        timeUs: z.int().min(0).max(86_400_000_000),
      },
      annotations: read,
    },
    (args) => wrap(() => core.read({ kind: "previs.diagnostics", ...args })),
  );
  server.registerTool(
    "previs_cancel",
    {
      title: "Cancel local 3D render",
      description:
        "Cancel a local preview/export job. No partial asset card is created.",
      inputSchema: {
        projectId: z.uuid(),
        branchId: z.uuid(),
        expectedHead: z.uuid(),
        commandId: z.uuid(),
        jobId: z.uuid(),
      },
      annotations: write,
    },
    (args) =>
      wrap(() =>
        core.dispatch({
          protocol: PROTOCOL,
          projectId: args.projectId,
          branchId: args.branchId,
          expectedHead: args.expectedHead,
          commandId: args.commandId,
          operation: "previs.cancel",
          payload: { jobId: args.jobId },
        }),
      ),
  );
}
