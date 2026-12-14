import { useLayoutEffect } from "react";
import type { StageViewAction, StageViewMessage } from "@dx/contracts";
import { dx } from "../bridge";
import { useStore } from "../store";

type Handle = (action: StageViewAction, message?: StageViewMessage) => unknown;
let active: Handle | undefined;
let timeline: Handle | undefined;

/** The desktop bridge only dispatches to the editor that is mounted for this scene. */
export function AgentViewControls({ handle }: { handle: Handle }) {
  useLayoutEffect(() => { active = handle; return () => { if (active === handle) active = undefined; }; }, [handle]);
  return null;
}

export function useTimelineControl(handle: Handle) {
  useLayoutEffect(() => { timeline = handle; return () => { if (timeline === handle) timeline = undefined; }; }, [handle]);
}
export function timelineControl(action: StageViewAction) {
  if (!timeline) {
    if (action.action === "status") return null;
    throw new Error("timeline-not-open");
  }
  return timeline(action);
}

async function dispatch(message: StageViewMessage) {
  const { request, deadline, revision } = message;
  // Core coalesces projection updates. A script may select a newly created object before React displays it.
  const renderDeadline = request.control.action === "open" ? deadline : Math.min(deadline, Date.now() + 3000);
  let opening = false;
  do {
    const { view, stageFocus, set } = useStore.getState();
    if (Date.now() > deadline || !view || view.projectId !== request.projectId || view.branchId !== request.branchId)
      throw new Error("desktop-scope-changed");
    const focused = stageFocus?.nodeId === request.nodeId && stageFocus.sceneId === request.sceneId;
    if (request.control.action === "open") {
      if (!focused) {
        if (opening) throw new Error("active-scene-changed");
        opening = true;
        set({ selected:request.nodeId, stageFocus:{ nodeId:request.nodeId,sceneId:request.sceneId,objectIds:[],regionId:null } });
        await new Promise(resolve => setTimeout(resolve, 20));
        continue;
      }
    }
    if (!focused) throw new Error("open-requested-scene-in-viewport");
    if (active) {
      const handle = active;
      const status = await handle({action:"status"}) as { projectId:string; branchId:string; nodeId:string; sceneId:string; revision:number };
      if (active === handle && status.projectId === request.projectId && status.branchId === request.branchId &&
          status.nodeId === request.nodeId && status.sceneId === request.sceneId && status.revision === revision) {
        if (request.control.action === "open") return {opened:true,sceneId:status.sceneId};
        return request.control.action === "status" ? status : handle(request.control,message);
      }
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  } while (Date.now() < renderDeadline);
  throw new Error("desktop-scene-revision-changed");
}

export function subscribeStageView() {
  return dx().stageView.onRequest(message => {
    void dispatch(message).then(value => dx().stageView.reply({ id:message.id,value }),
      error => dx().stageView.reply({id:message.id,reason:error instanceof Error ? error.message : "view-operation-failed"}));
  });
}
