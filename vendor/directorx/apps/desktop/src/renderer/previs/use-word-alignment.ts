import { useEffect, useRef, useState } from "react";
import { wordAlignmentCurrent, type StageDocument } from "@dx/previs";
import type { CanvasView } from "@dx/contracts";
import { dx } from "../bridge";
import { useStore } from "../store";
import { applyStage } from "./actions";
import type { WordAlignmentProgress } from "../../shared/word-alignment";

export function useWordAlignment(view: CanvasView, nodeId: string, sceneId: string) {
  const [progress, setProgress] = useState<WordAlignmentProgress | null>(null), [error, setError] = useState("");
  const [busy, setBusy] = useState(false), pending = useRef<string | null>(null), mounted = useRef(true);
  const cancel = () => { const id = pending.current; if (id) { pending.current = null; void dx().wordAlignment.cancel(id); } setBusy(false); setProgress(null); };
  useEffect(() => dx().wordAlignment.onProgress(value => { if (value.id === pending.current) setProgress(value); }), []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; const id = pending.current; pending.current = null; if (id) void dx().wordAlignment.cancel(id); }; }, [view.projectId, view.branchId, nodeId, sceneId]);
  const run = async (clipId: string) => {
    if (pending.current) return;
    const id = crypto.randomUUID(); pending.current = id; setBusy(true); setError("");
    try {
      const result = await dx().wordAlignment.run({ id, projectId: view.projectId, nodeId, sceneId, clipId });
      if (!mounted.current || pending.current !== id) return;
      const current = useStore.getState().view;
      const scene = (current?.nodes.find(n => n.id === nodeId)?.params.document as StageDocument | undefined)?.scenes.find(s => s.sceneId === sceneId);
      const clip = scene?.dialogue?.find(c => c.id === clipId);
      if (!current || current.projectId !== view.projectId || current.branchId !== view.branchId || !scene || !clip?.wordAlignmentEnabled ||
        !wordAlignmentCurrent({ ...clip, wordAlignment: result.alignment }))
        throw new Error("对白或音频已改变，请重新对齐 / Dialogue or audio changed; align again");
      if (!await applyStage(current, nodeId, sceneId, scene.revision, [{ op: "dialogue.update", clipId, patch: { wordAlignment: result.alignment, wordTimingLocked: true } }]))
        throw new Error("对齐结果未保存，请重试 / Could not save the alignment");
    } catch (cause) { if (mounted.current && pending.current === id) setError(String(cause)); }
    finally { if (pending.current === id) { pending.current = null; if (mounted.current) { setBusy(false); setProgress(null); } } }
  };
  return { run, cancel, busy, progress, error };
}
