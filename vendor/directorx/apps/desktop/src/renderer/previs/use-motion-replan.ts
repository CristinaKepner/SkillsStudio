import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { newId, type CanvasView } from "@dx/contracts";
import type { ReplanDraft } from "../../shared/motion-replan";
import { dx } from "../bridge";
import { useStore } from "../store";
import { MotionReplanReview, type ReplanReviewScope } from "./motion-replan-review";
import { closeSavedMotionReplan, invalidateSavedMotionReplan, savedMotionReplan, savedMotionReplanMatches, subscribeSavedMotionReplan } from "./saved-motion-replan";

export function useMotionReplan(view: CanvasView, nodeId: string, sceneId: string) {
  const applyCommand = useRef<{ planId: string; commandId: string } | null>(null);
  const [current, setCurrent] = useState<ReplanDraft | null>(null);
  const [comparing, setComparing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const saved = useSyncExternalStore(subscribeSavedMotionReplan, savedMotionReplan);
  useEffect(() => {
    const check = () => { const state = useStore.getState(); invalidateSavedMotionReplan(state.view, state.stageFocus?.nodeId, state.stageFocus?.sceneId); };
    check(); return useStore.subscribe(check);
  }, []);
  useEffect(() => {
    let live = true, version = 0;
    setCurrent(null); setError("");
    const scope = (): ReplanReviewScope | null => {
      const { view, stageFocus } = useStore.getState();
      return view?.branchId && stageFocus ? { projectId: view.projectId, branchId: view.branchId,
        nodeId: stageFocus.nodeId, sceneId: stageFocus.sceneId } : null;
    };
    const requestedAt = scope()!;
    const review = new MotionReplanReview(requestedAt, { change: setCurrent,
      cancel: query => dx().motionReplan.cancel(query),
      error: error => { if (live) setError(String(error)); } });
    // Observe the store synchronously, including leaving and returning within one render.
    const offScope = useStore.subscribe(() => review.navigate(scope()));
    const off = dx().motionReplan.onDraft(draft => { version++; review.receive(draft); });
    void dx().motionReplan.current({ projectId: view.projectId, branchId: view.branchId! })
      .then(draft => { if (version === 0) review.receive(draft, requestedAt); }).catch(error => { if (live) setError(String(error)); });
    return () => { live = false; off(); offScope(); review.close(); };
  }, [view.projectId, view.branchId]);
  const pendingDraft = current?.projectId === view.projectId && current.branchId === view.branchId && current.expectedHead === view.head &&
    current.nodeId === nodeId && current.sceneId === sceneId && current.state === "preview" ? current : null;
  const savedDraft = saved?.opened && savedMotionReplanMatches(saved, view, nodeId, sceneId) ? saved : null;
  const draft = pendingDraft ?? savedDraft;
  useEffect(() => { setComparing(!!savedDraft); setError(""); }, [draft?.planId]);
  const finish = async (apply: boolean) => {
    if (!draft || busy) return;
    if (savedDraft && !pendingDraft) { closeSavedMotionReplan(); return; }
    setBusy(true); setError("");
    try {
      const query = { projectId: draft.projectId, branchId: draft.branchId, planId: draft.planId };
      if (apply) {
        if (applyCommand.current?.planId !== draft.planId) applyCommand.current = { planId: draft.planId, commandId: newId() };
        const result = await dx().motionReplan.apply({ ...query, commandId: applyCommand.current.commandId, expectedHead: draft.expectedHead });
        if (!result.ok) throw new Error(`${result.error.code}: ${JSON.stringify(result.error.details)}`);
      } else await dx().motionReplan.cancel(query);
    } catch (error) { setError(String(error)); }
    finally { setBusy(false); }
  };
  return { draft, scene: draft?.scene, originalScene: savedDraft?.originalScene, saved: !!savedDraft && !pendingDraft, comparing, setComparing, busy, error,
    apply: () => finish(true), cancel: () => finish(false) };
}
