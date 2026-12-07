import { useState, useSyncExternalStore } from "react";
import { newId } from "@dx/contracts";
import { planMotionReplan, type CharacterActionEvent, type SceneDocument, type StageDocument } from "@dx/previs";
import { useStore } from "../store";
import { applyStage } from "./actions";
import { useAutoSaveFields } from "./use-auto-save-fields";
import { openSavedMotionReplan, rememberMotionReplan, savedMotionReplan, savedMotionReplanMatches, subscribeSavedMotionReplan } from "./saved-motion-replan";
import "./motion-replan.css";
import { motionReplanError } from "./motion-replan-error";
import { motionReplanWindow } from "./motion-replan-window";

/** Parameter edits are ordinary undoable operations; comparison is a read-only view of a saved result. */
export function MotionReplanEditor({ scene, objectId, event, disabled, language }: {
  scene: SceneDocument; objectId: string; event: CharacterActionEvent; disabled: boolean; language: string;
}) {
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const [error, setError] = useState("");
  const object = scene.objects.find(o => o.id === objectId);
  const review = useSyncExternalStore(subscribeSavedMotionReplan, savedMotionReplan);
  const state = useStore.getState(), canReview = !!review && review.eventId === event.id && review.request.objectId === objectId && !!state.view &&
    savedMotionReplanMatches(review, state.view, state.stageFocus?.nodeId ?? "", scene.sceneId);
  const storedBlend = Math.max(0, ...(object?.motionTransitions ?? []).filter(t => t.eventIds.includes(event.id)).flatMap(t =>
    [event.startUs, event.endUs].filter(at => at > t.startUs && at < t.endUs).map(at => Math.min(at - t.startUs, t.endUs - at))));
  const fields = useAutoSaveFields(`${scene.sceneId}:${objectId}:${event.id}`, {
    peak: String((event.startUs + (event.apex?.offsetUs ?? 0)) / 1e6),
    blend: String(canReview ? (review.request.blendUs ?? 150_000) / 1000 : Math.max(20, Math.min(500, storedBlend ? storedBlend / 1000 : 150))),
    retime: canReview ? review.request.targets.some(target => target.eventId === event.id) : !!event.apex,
  }, disabled, async value => {
    const { view, stageFocus } = useStore.getState();
    if (!view || !stageFocus || stageFocus.sceneId !== scene.sceneId) return false;
    const current = (view.nodes.find(n => n.id === stageFocus.nodeId)?.params["document"] as StageDocument | undefined)?.scenes.find(s => s.sceneId === scene.sceneId);
    const actor = current?.objects.find(o => o.id === objectId), action = actor?.actionEvents?.find(e => e.id === event.id);
    if (!current || !actor || !action) return false;
    const blendUs = Math.round(Number(value.blend) * 1000), targetUs = Math.round(Number(value.peak) * 1e6);
    if (!value.blend.trim() || !Number.isSafeInteger(blendUs) || blendUs < 20_000 || blendUs > 500_000 ||
      value.retime && (!value.peak.trim() || !Number.isSafeInteger(targetUs))) {
      setError(tr("请填写有效时间。", "Enter valid times.")); return false;
    }
    setError("");
    try {
      const request = { objectId, ...motionReplanWindow(action, actor, blendUs), blendUs,
        targets: value.retime ? [{ eventId: action.id, targetUs }] : [] };
      const planned = planMotionReplan(current, request);
      if (JSON.stringify(planned.scene.objects) === JSON.stringify(current.objects)) return true;
      if (!await applyStage(view, stageFocus.nodeId, current.sceneId, current.revision, [{ op: "motion.replan", request }])) return false;
      const latest = useStore.getState(), after = latest.view;
      if (after && after.projectId === view.projectId && latest.stageFocus?.nodeId === stageFocus.nodeId && latest.stageFocus.sceneId === current.sceneId) {
        const candidate = (after.nodes.find(n => n.id === stageFocus.nodeId)?.params["document"] as StageDocument | undefined)?.scenes.find(s => s.sceneId === current.sceneId);
        if (candidate?.revision === current.revision + 1 && JSON.stringify(candidate.objects) === JSON.stringify(planned.scene.objects)) { const id = newId(); rememberMotionReplan({ projectId: after.projectId, branchId: after.branchId!, expectedHead: after.head!, commandId: id,
          nodeId: stageFocus.nodeId, sceneId: current.sceneId, expectedSceneRevision: current.revision, planId: id, state: "applied", request,
          summary: planned.summary, scene: structuredClone(candidate), originalScene: structuredClone(current), eventId: action.id, opened: false }); }
      }
      return true;
    } catch (cause) { setError(motionReplanError(cause, language)); return false; }
  });
  if (!event.motion || !object) return null;
  const { peak, blend, retime } = fields.value, locked = disabled || fields.busy;
  const blendUs = Math.round(Number(blend) * 1000), validBlend = !!blend.trim() && Number.isSafeInteger(blendUs) && blendUs >= 20_000 && blendUs <= 500_000;
  const window = validBlend ? motionReplanWindow(event, object, blendUs) : null;
  const tooLong = !!window && window.endUs - window.startUs > 30_000_000;
  return <details className="stage-replan-editor" name={`action-details:${objectId}:${event.id}`}>
    <summary>{tr("局部重规划", "Local motion replan")}</summary>
    <div>
      <p>{tr("范围随动作位置和衔接长度自动确定。修改参数后自动计算并保存，可撤销；动作起止保持不变。", "The window follows the action and joins. Parameter changes are calculated and saved automatically, with Undo available. Action boundaries stay fixed.")}</p>
      <label><span><input type="checkbox" checked={retime} disabled={locked || !event.apex} onChange={e => fields.change({ ...fields.value, retime: e.target.checked }, true)} />{tr("调整峰值时刻", "Retime apex")}</span></label>
      {retime && <label>{tr("新峰值 / 场次秒", "New apex / scene s")}<input aria-label={tr("重规划目标峰值秒数", "Replan target apex seconds")} type="number" min={event.startUs / 1e6} max={event.endUs / 1e6} step=".01" value={peak} disabled={locked}
        onChange={e => fields.change({ ...fields.value, peak: e.target.value })} onBlur={() => void fields.flush()} /></label>}
      {!event.apex && <p>{tr("尚未标注峰值，可先仅平滑衔接。", "No authored apex yet. You can smooth joins alone.")}</p>}
      <label>{tr("衔接两侧各 / 毫秒", "Transition each side / ms")}<input aria-label={tr("重规划衔接毫秒数", "Replan transition milliseconds")} type="number" min="20" max="500" step="10" value={blend} disabled={locked}
        onChange={e => fields.change({ ...fields.value, blend: e.target.value })} onBlur={() => void fields.flush()} /></label>
      {window && <p>{tr("影响范围", "Affected window")} · {(window.startUs / 1e6).toFixed(3)}–{(window.endUs / 1e6).toFixed(3)} s</p>}
      {tooLong && <p role="alert">{tr("影响范围超过 30 秒，暂不支持对此动作整体重规划。", "The affected window exceeds 30 seconds. Replanning this entire action is not supported yet.")}</p>}
      <p role="status">{fields.busy ? tr("正在计算并保存…", "Calculating and saving…") : tr("修改自动保存 · 可撤销", "Changes save automatically · Undo available")}</p>
      {canReview && <button type="button" disabled={locked} onClick={() => openSavedMotionReplan(review.planId)}>{tr("查看效果 / 对比原动作", "View result / compare original")}</button>}
      {error && <p role="alert">{error}</p>}
    </div>
  </details>;
}
