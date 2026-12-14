import { open } from "node:fs/promises";
import { basename, extname } from "node:path";
import { DxError, newId, PROTOCOL, StageMediaPick, type ActorContext } from "@dx/contracts";
import type { Core } from "@dx/local-core";

type PickReply = { path?: string; error?: string };
type Selection = { id: string; projectId: string; kind: StageMediaPick["kind"] };
const waiting = new Map<string, (reply: PickReply) => void>();

/** Only the Electron main process receives file paths and answers the private host port. */
export function stageMediaReply(id: string, reply: PickReply) { waiting.get(id)?.(reply); }

export async function requestStageMedia(core: Core, actor: ActorContext, person: ActorContext, params: unknown,
  send: (selection: Selection) => void) {
  const parsed = StageMediaPick.safeParse(params);
  if (!parsed.success) throw new DxError("input.invalid", { reason: "invalid-media-picker-request" });
  const req = parsed.data;
  const checkedView = () => {
    if (core.closed || core.projectId !== req.projectId) throw new DxError("state.stale", { reason: "media-project-changed" });
    core.checkDirectorFocus(actor, req.branchId, req.nodeId, req.sceneId);
    const view = core.view();
    if (view.branchId !== req.branchId) throw new DxError("state.stale", { reason: "media-branch-changed" });
    core.read({ kind: "previs.read", nodeId: req.nodeId, sceneId: req.sceneId });
    return view;
  };
  checkedView();
  if (waiting.size) throw new DxError("runtime.unavailable", { reason: "media-picker-already-open" });
  const id = newId();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let selection: PickReply;
  try {
    selection = await new Promise<PickReply>((resolve, reject) => {
      waiting.set(id, resolve);
      timer = setTimeout(() => reject(new DxError("runtime.unavailable", { reason: "media-picker-timed-out" })), 120_000);
      send({ id, projectId: req.projectId, kind: req.kind });
    });
  } finally {
    clearTimeout(timer); waiting.delete(id);
  }
  if (selection.error) throw new DxError("runtime.unavailable", { reason: selection.error });
  if (!selection.path) return { cancelled: true };
  const view = checkedView();
  const name = basename(selection.path);
  if (req.kind === "text") {
    if (extname(name).toLowerCase() !== ".txt") throw new DxError("input.invalid", { reason: "choose-a-txt-file" });
    let file;
    try {
      file = await open(selection.path, "r");
      const metadata = await file.stat();
      if (!metadata.isFile() || metadata.size > 32_000) throw new DxError("input.invalid", { reason: "text-limit-8000-characters" });
      const buffer = Buffer.alloc(metadata.size);
      let read = 0;
      while (read < buffer.length) {
        const { bytesRead } = await file.read(buffer, read, buffer.length - read, null);
        if (!bytesRead) break;
        read += bytesRead;
      }
      const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, read));
      if (text.length > 8_000 || text.includes("\u0000")) throw new DxError("input.invalid", { reason: "invalid-dialogue-text" });
      checkedView();
      return { cancelled: false, kind: "text", name, text };
    } catch (error) {
      if (error instanceof DxError) throw error;
      throw new DxError("input.invalid", { reason: "cannot-read-utf8-text" });
    } finally { await file?.close(); }
  }
  const grantId = core.registerFileGrant(selection.path);
  const receipt = await core.dispatch({ protocol: PROTOCOL, projectId: req.projectId, branchId: req.branchId,
    expectedHead: view.head, commandId: id, operation: "asset.import", payload: { fileGrantId: grantId } }, person);
  if (!receipt.ok) throw new DxError(receipt.error.code as ConstructorParameters<typeof DxError>[0], { reason: "picked-media-import-failed", name });
  const media = receipt.value as { assetHash: string; mediaType: string; durationUs: number | null; width: number | null; height: number | null };
  return { cancelled: false, ...media, name, head: receipt.head, projectId: req.projectId, branchId: req.branchId };
}
