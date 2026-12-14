import { DxError, newId, StageViewRequest, type StageViewMessage, type StageViewReply, type ActorContext } from "@dx/contracts";
import type { Core } from "@dx/local-core";

interface PendingRequest {
  validate(): void;
  finish(answer: StageViewReply): void;
}
const pending = new Map<string, PendingRequest>();

export function stageViewReply(answer: StageViewReply) { pending.get(answer.id)?.finish(answer); }

/** The trusted desktop calls this again after native consent and before starting delayed side effects. */
export function validateStageView(id: string) {
  const pendingRequest = pending.get(id);
  if (!pendingRequest) throw new DxError("state.stale", {reason:"desktop-view-expired"});
  pendingRequest.validate();
  return true;
}

export async function requestStageView(core:Core, actor:ActorContext, params:unknown, send:(msg:StageViewMessage)=>void) {
  const parsed = StageViewRequest.safeParse(params);
  if (!parsed.success) throw new DxError("input.invalid", {reason:"invalid-view-command"});
  const request = parsed.data;
  const timeout = ["glb","record_dialogue","history","multicam_candidates"].includes(request.control.action) ? 120000 : 15000;
  const deadline = Date.now() + timeout;
  const currentRevision = () => {
    core.checkDirectorFocus(actor,request.branchId,request.nodeId,request.sceneId);
    if (core.closed || Date.now() >= deadline) throw new DxError("state.stale",{reason:"desktop-view-expired"});
    const view = core.view();
    if (view.projectId !== request.projectId || view.branchId !== request.branchId)
      throw new DxError("state.stale",{reason:"view-scope-changed"});
    if (request.control.action === "history" && view.head !== request.control.expectedHead)
      throw new DxError("state.stale",{reason:"history-head-changed"});
    const { scene } = core.read({kind:"previs.read",nodeId:request.nodeId,sceneId:request.sceneId}) as {scene:{revision:number}};
    return scene.revision;
  };
  const revision = currentRevision(), id = newId();
  return new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>stageViewReply({id, reason:"desktop-view-timeout"}),timeout);
    pending.set(id, {
      validate() {
        if (currentRevision() !== revision) throw new DxError("state.stale", {reason:"desktop-scene-revision-changed"});
      },
      finish(answer) {
        clearTimeout(timer); pending.delete(id);
        if (answer.reason) reject(new DxError("runtime.unavailable",{reason:answer.reason}));
        else resolve(answer.value);
      },
    });
    try { send({id, request, revision, deadline}); }
    catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
  });
}
