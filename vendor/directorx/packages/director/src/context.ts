/**
 * Typed context sent with a Director request. Paths and file contents never cross this boundary;
 * attachments are opaque grants owned by the host and node references are resolved through get_canvas.
 */
export interface DirectorAttachment {
  grantId: string;
  name: string;
  mime?: string;
}

export type DirectorReference =
  | { kind: "node"; id: string }
  | { kind: "asset"; id: string }
  | { kind: "group"; id: string };

export interface DirectorContext {
  /** Immutable scope captured when Send is pressed; later UI navigation cannot retarget this turn. */
  previs?: { projectId: string; branchId: string; nodeId: string; sceneId: string; regionId?: string; objectIds: string[]; allowPropModeling?: boolean };
  /** Nodes selected when the request was submitted. */
  selectedNodeIds: string[];
  /** Explicit node references, for example from a future @ menu. */
  referencedNodeIds: string[];
  /** Explicit imported/generated asset references from the composer. */
  referencedAssetHashes?: string[];
  /** Explicit group/collection references from the composer. */
  referencedGroupIds?: string[];
  /** Opaque host grants, never local filesystem paths. */
  attachments: DirectorAttachment[];
}

/** Extract node ids from assistant-ui's serialized `:node[label]{name=id}` directives. */
export function referencedNodeIdsFromIntent(intent: string): string[] {
  const ids: string[] = [];
  const pattern = /:node(?:\[[^\]\n]{1,1024}\]\{name=([^}\n]{1,1024})\}|\{label="[^"]{1,1024}"\s+name="([^"]{1,1024})"\})/gu;
  for (const match of intent.matchAll(pattern)) {
    const id = (match[1] ?? match[2] ?? "").trim();
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function normalizeDirectorContext(value: unknown, options: { allowModeling?: boolean } = {}): DirectorContext | undefined {
  if (!isRecord(value)) return undefined;
  const selectedNodeIds = uniqueStrings(value.selectedNodeIds);
  const referencedNodeIds = uniqueStrings(value.referencedNodeIds);
  const referencedAssetHashes = uniqueStrings(value.referencedAssetHashes);
  const referencedGroupIds = uniqueStrings(value.referencedGroupIds);
  const p = value.previs;
  const objectIds = isRecord(p) ? uniqueStrings(p.objectIds).slice(0, 256) : [];
  const previs = isRecord(p) && [p.projectId, p.branchId, p.nodeId, p.sceneId].every((x) => typeof x === "string" && x.length > 0 && x.length <= 128)
    ? { projectId: p.projectId as string, branchId: p.branchId as string, nodeId: p.nodeId as string, sceneId: p.sceneId as string,
        ...(typeof p.regionId === "string" && p.regionId ? { regionId: p.regionId } : {}), objectIds,
        ...(options.allowModeling !== false && p.allowPropModeling === true ? { allowPropModeling: true } : {}) }
    : undefined;
  const attachments = Array.isArray(value.attachments)
    ? value.attachments.flatMap((item) => {
        if (!isRecord(item) || typeof item.grantId !== "string" || typeof item.name !== "string") return [];
        const grantId = item.grantId.trim();
        const name = item.name.trim();
        if (!grantId || !name || /[\\/]/.test(grantId)) return [];
        const mime = typeof item.mime === "string" && item.mime.trim() ? item.mime.trim() : undefined;
        return [{ grantId, name, ...(mime ? { mime } : {}) }];
      })
    : [];
  if (!previs && !selectedNodeIds.length && !referencedNodeIds.length && !referencedAssetHashes.length && !referencedGroupIds.length && !attachments.length) return undefined;
  return {
    selectedNodeIds,
    referencedNodeIds,
    ...(referencedAssetHashes.length ? { referencedAssetHashes } : {}),
    ...(referencedGroupIds.length ? { referencedGroupIds } : {}),
    attachments,
    ...(previs ? { previs } : {}),
  };
}

/** Keep the prompt explicit without turning an opaque grant into a filesystem instruction. */
export function contextPrompt(context: DirectorContext | undefined): string {
  if (!context) return "";
  const lines = ["Typed context supplied with this request:"];
  if (context.previs) {
    lines.push(`- Captured 3D stage scope (fixed for this turn): ${JSON.stringify(context.previs)}`);
    lines.push("Use previs_read for this exact nodeId and sceneId before editing. Carry its projectId, branchId, head and scene revision to previs_apply/export/preview or previs_align_dialogue with a stable commandId. A later UI scene switch does not change this request's target. Ask the person to send a new request from the other scene to target it. Never write parameters.document through generic node tools.");
  }
  if (context.selectedNodeIds.length) lines.push(`- Selected canvas node ids: ${context.selectedNodeIds.join(", ")}`);
  if (context.referencedNodeIds.length) lines.push(`- Referenced canvas node ids: ${context.referencedNodeIds.join(", ")}`);
  if (context.referencedAssetHashes?.length) lines.push(`- Referenced asset hashes: ${context.referencedAssetHashes.join(", ")}`);
  if (context.referencedGroupIds?.length) lines.push(`- Referenced canvas group ids: ${context.referencedGroupIds.join(", ")}`);
  if (context.attachments.length) lines.push(`- Attachments: ${context.attachments.map((a) => `${a.name}${a.mime ? ` (${a.mime})` : ""}`).join(", ")}`);
  lines.push("Resolve every explicit node reference with resolve_node_reference before changing anything; stale ids must fail rather than fall back to a title or id prefix. Attachment grants are host-owned metadata: do not read local paths or claim to have inspected an attachment unless a tool result provides it.");
  return lines.join("\n");
}

function uniqueStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
