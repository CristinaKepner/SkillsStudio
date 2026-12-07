import { PRODUCTION_CAPABILITIES } from "./production-tools";
/**
 * Stable capability contracts exposed to the Director. This is discovery metadata,
 * not a second tool registry: the listed tool names remain the executable authority.
 */
export const CAPABILITY_KINDS = ["context", "canvas", "plan", "generation", "task"] as const;
export const DEFAULT_CAPABILITY_SEARCH_LIMIT = 10;
export const MAX_CAPABILITY_SEARCH_LIMIT = 50;

export type CapabilityDescriptor = {
  id: string;
  kind: (typeof CAPABILITY_KINDS)[number];
  title: string;
  description: string;
  tools: readonly string[];
  readOnly: boolean;
  requiresPaidApproval: boolean;
  resultKinds: readonly string[];
};

export const CAPABILITY_DESCRIPTORS: readonly CapabilityDescriptor[] = [
  ...PRODUCTION_CAPABILITIES,
  { id: "previs.pose.curves", kind: "canvas", title: "Edit joint animation and action corrections",
    description: "Read or key independent XYZ joint curves with tangent slopes, preserve action clips while layering local rotation corrections, and undo a batch. 关节曲线、切线、动作叠加微调。",
    tools: ["previs_joint_curves_read", "previs_joint_curves"], readOnly: false, requiresPaidApproval: false,
    resultKinds: ["curves", "receipt"] },
  { id:"previs.terrain.inspect",kind:"context",title:"Inspect terrain and brush presets",description:"Look up world coordinates, surfaces, vegetation sources, native brushes and path controls. 地形、笔刷、道路、植被。",tools:["previs_terrain_inspect","previs_terrain_presets"],readOnly:true,requiresPaidApproval:false,resultKinds:["terrain","presets"] },
  { id:"previs.terrain.brush",kind:"canvas",title:"Paint terrain and construct paths",description:"Create or sculpt ground, paint water, scatter plants, lay paths, walls and fences. Edit control points and cancel computation. 地形、水、道路、围栏。",tools:["previs_edit_terrain","previs_edit_construction","previs_cancel_terrain"],readOnly:false,requiresPaidApproval:false,resultKinds:["receipt"] },
  { id:"previs.viewport",kind:"task",title:"Control a desktop viewport",description:"Read or change current scene time, playback, timeline layout, selection, handheld capture, microphone, GLB export and multicamera candidates. 桌面视口、播放、手持拍摄。",tools:["previs_view_status","previs_view_control"],readOnly:false,requiresPaidApproval:false,resultKinds:["view","receipt"] },
  {
    id: "previs.timeline.read", kind: "context", title: "Read scene timeline tracks",
    description: "Inspect and filter dialogue, words, camera shots, actions, motion, transform and pose keyframes by time or owner. 时间线、对白、分词、镜头、动作与关键帧。",
    tools: ["previs_timeline_read"], readOnly: true, requiresPaidApproval: false, resultKinds: ["events", "scope"],
  },
  {
    id: "previs.timeline.edit", kind: "canvas", title: "Edit the scene timeline",
    description: "Add, move, trim and delete clips, attach project audio, set word timing, mark and bind an action peak, rearrange shots, edit keys, retime paths or change frame rate. 时间线编辑，一次撤销。",
    tools: ["previs_timeline_edit", "previs_media_pick"], readOnly: false, requiresPaidApproval: false, resultKinds: ["receipt", "validation", "failure"],
  },
  {
    id: "previs.read", kind: "context", title: "Inspect 3D scenes and sample frames",
    description: "Read scene revisions, Object mode transforms, Edit mode mesh vertices/edges/faces, Pose mode rest/evaluated bones, camera projections, planning and frame-by-frame world-space character penetration intervals (穿模检测). Browse native road styles, cloud assets and scene previews, and configured Cinemap archives. Read the reference film staging skill for shot, cast and dialogue reconstruction.",
    tools: ["previs_list", "previs_read", "previs_object_inspect", "previs_mesh_inspect", "previs_rig_inspect", "previs_reference_skill", "previs_cinemap_catalog", "previs_cloud_assets", "previs_cloud_preview", "previs_road_presets", "previs_diagnostics", "previs_collision_check", "previs_surface_contact", "previs_job_status"],
    readOnly: true, requiresPaidApproval: false, resultKinds: ["stage", "scene", "catalog", "diagnostics", "image", "receipt"],
  },
  {
    id: "previs.edit", kind: "canvas", title: "Edit 3D scenes with the person",
    description: "Create geometry, apply G/R/S, extrude mesh faces and key FK/IK poses with Blender-style operators. Assign L0, L1 or L2 per shot and character. Edit scenes, skeletons, bindings, regions, cameras, shots and planning atomically. Draw editable roads with the native construction tools. Import a Cinemap template as a new scene.",
    tools: ["previs_apply", "previs_object_add", "previs_object_transform", "previs_mesh_edit", "previs_character_reshape", "previs_character_tier", "previs_pose_key", "previs_ik_constraints", "previs_import_cinemap", "previs_place_cloud_asset", "previs_draw_road"], readOnly: false, requiresPaidApproval: false, resultKinds: ["stage", "scene", "validation", "failure"],
  },
  {
    id: "previs.alignment", kind: "task", title: "Align dialogue words and bind action peaks",
    description: "Opt-in local Mandarin/English audio alignment with progress, cancellation and undoable saving. Mark explicit action peaks and bind exact word IDs atomically with previs_apply. No automatic recommendations; audio remains local, first use downloads verified model weights.",
    tools: ["previs_align_dialogue", "previs_alignment_status", "previs_cancel_alignment", "previs_read", "previs_apply"],
    readOnly: false, requiresPaidApproval: false, resultKinds: ["job", "words", "receipt", "failure"],
  },
  {
    id: "previs.replan", kind: "task", title: "Preview and apply local motion replanning",
    description: "Retiming around explicitly marked peaks and smooth joins between existing clips inside a fixed edit window. Unsaved preview, cancellation and atomic undo/redo; preserves outside samples. No automatic action or word recommendations.",
    tools: ["previs_replan", "previs_replan_status", "previs_replan_preview", "previs_replan_apply", "previs_replan_cancel", "previs_read", "previs_job_status"],
    readOnly: false, requiresPaidApproval: false, resultKinds: ["draft", "image", "receipt", "failure"],
  },
  {
    id: "previs.render", kind: "task", title: "Render whitebox references locally",
    description: "Freeze an exact scene revision and export clean PNGs, H.264 MP4s, spatial dialogue WAV audio, reconstruction ZIPs with the first rendered frame and timed prompts, or a paper-scoped structured generation package with ID-linked poses, anchors, local-edit comparison and explicit missing data. Progress and cancellation; no paid model call.",
    tools: ["previs_preview", "previs_export", "previs_cancel", "previs_job_status"], readOnly: false, requiresPaidApproval: false, resultKinds: ["job", "image", "video", "audio", "package", "receipt"],
  },
  {
    id: "context.resolve",
    kind: "context",
    title: "Resolve exact canvas context",
    description: "Resolve a host-supplied node, asset or group identity without guessing from titles or prefixes.",
    tools: ["resolve_context_reference", "resolve_node_reference"],
    readOnly: true,
    requiresPaidApproval: false,
    resultKinds: ["reference", "failure"],
  },
  {
    id: "canvas.read",
    kind: "canvas",
    title: "Read the creative board",
    description: "Read nodes, wires, groups, assets, timeline, budget, task snapshots and current outputs.",
    tools: ["get_canvas", "list_node_types", "check_reading"],
    readOnly: true,
    requiresPaidApproval: false,
    resultKinds: ["canvas", "types", "reading", "failure"],
  },
  {
    id: "canvas.edit",
    kind: "canvas",
    title: "Edit the board atomically",
    description: "Build, connect, update, organize or remove canvas objects through the shared operation suite.",
    tools: ["build_graph", "connect", "disconnect", "set_params", "update_nodes", "organize_canvas", "remove_nodes", "use_asset", "mark_line"],
    readOnly: false,
    requiresPaidApproval: false,
    resultKinds: ["canvas", "changed", "failure"],
  },
  {
    id: "plan.lifecycle",
    kind: "plan",
    title: "Plan recoverable work",
    description: "Create one stable plan, advance its frontier with CAS, and retain review, retry and output provenance.",
    tools: ["create_plan", "get_plan", "transition_plan_item"],
    readOnly: false,
    requiresPaidApproval: false,
    resultKinds: ["plan", "failure"],
  },
  {
    id: "generation.approval",
    kind: "generation",
    title: "Price and request generation",
    description: "Estimate a run and send one explicit request to the person; the agent cannot approve spending.",
    tools: ["estimate_run", "request_run"],
    readOnly: false,
    requiresPaidApproval: true,
    resultKinds: ["quote", "approval", "failure"],
  },
  {
    id: "task.snapshot",
    kind: "task",
    title: "Inspect durable task state",
    description: "Read queued, running, completed or failed provider jobs and their current output bindings.",
    tools: ["get_canvas"],
    readOnly: true,
    requiresPaidApproval: false,
    resultKinds: ["canvas", "task", "failure"],
  },
  {
    id: "conversation.summary",
    kind: "task",
    title: "Record a turn summary",
    description: "Write the short user-facing result after the agent has finished its work.",
    tools: ["write_summary"],
    readOnly: false,
    requiresPaidApproval: false,
    resultKinds: ["done", "failure"],
  },
];

export function capabilityById(id: string): CapabilityDescriptor | undefined {
  return CAPABILITY_DESCRIPTORS.find((capability) => capability.id === id);
}

export type CapabilitySearchInput = {
  query: string;
  kind?: CapabilityDescriptor["kind"];
  limit?: number;
};

export type CapabilitySearchResult = {
  query: string;
  kind?: CapabilityDescriptor["kind"];
  status: "matched" | "empty-query" | "no-match";
  capabilities: CapabilityDescriptor[];
  total: number;
  limit: number;
  hint?: string;
};

/** All whitespace-separated terms must match metadata; id order is independent of locale. */
export function searchCapabilities({ query, kind, limit = DEFAULT_CAPABILITY_SEARCH_LIMIT }: CapabilitySearchInput): CapabilitySearchResult {
  const normalizedQuery = query.trim().toLowerCase().replace(/\s+/g, " ");
  const base = { query: normalizedQuery, kind, limit };
  if (!normalizedQuery) {
    return {
      ...base,
      status: "empty-query",
      capabilities: [],
      total: 0,
      hint: "Enter keywords from a capability id, title, description or tool name; use list_capabilities to browse without a query.",
    };
  }

  const terms = normalizedQuery.split(" ");
  const matches = CAPABILITY_DESCRIPTORS.filter((capability) => {
    if (kind && capability.kind !== kind) return false;
    const fields = [capability.id, capability.title, capability.description, ...capability.tools].map((value) => value.toLowerCase());
    return terms.every((term) => fields.some((field) => field.includes(term)));
  }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  return {
    ...base,
    status: matches.length ? "matched" : "no-match",
    capabilities: matches.slice(0, limit),
    total: matches.length,
    ...(matches.length ? {} : { hint: "No registered capability matches every query term with this kind filter. Try fewer terms or use list_capabilities. Search covers metadata, not provider readiness." }),
  };
}
