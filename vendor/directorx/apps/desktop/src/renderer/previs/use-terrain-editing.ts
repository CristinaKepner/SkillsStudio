import { useEffect, useRef, useState } from "react";
import type { CanvasView } from "@dx/contracts";
import type { SceneDocument, StageDocument, TerrainStroke } from "@dx/previs";
import { dx } from "../bridge";
import { useStore } from "../store";
import { trackPendingEdit } from "../pending-edits";

export const terrainEditScope = (view: CanvasView, nodeId: string, scene: SceneDocument | undefined) =>
  JSON.stringify([view.projectId, view.branchId, view.head, nodeId, scene?.sceneId, scene?.revision]);

/** One bounded worker request is one history entry. No geometry is sent through scene snapshots. */
export function useTerrainEditing(view: CanvasView, nodeId: string, scene: SceneDocument | undefined, language: string) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const active = useRef<{ projectId: string; commandId: string } | null>(null);
  const mounted = useRef(true);
  const latest = useRef({ view, nodeId, scene }); latest.current = { view, nodeId, scene };
  const scope = terrainEditScope(view, nodeId, scene);
  const cancel = () => {
    const request = active.current;
    if (request) void dx().terrain.cancel(request).catch(err => { if (mounted.current) setError(String(err)); });
  };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancel(); }; }, []);
  useEffect(() => { setError(""); setNotice(""); return cancel; }, [view.projectId, nodeId, scene?.sceneId]);
  const commit = (stroke: TerrainStroke, expectedScope = scope): Promise<boolean> => {
    if (active.current) {
      setNotice(language === "zh" ? "上一笔仍在保存，请完成后再绘制。" : "The previous stroke is still saving. Draw again when it finishes.");
      return Promise.resolve(false);
    }
    if (!latest.current.scene) {
      setNotice(language === "zh" ? "当前场次已关闭，本笔未保存。" : "The scene was closed. The stroke was not saved.");
      return Promise.resolve(false);
    }
    const before = useStore.getState().view, focus = useStore.getState().stageFocus;
    const currentScene = (before?.nodes.find(n => n.id === nodeId)?.params["document"] as StageDocument | undefined)
      ?.scenes.find(s => s.sceneId === latest.current.scene?.sceneId);
    if (!before || !currentScene || focus?.nodeId !== nodeId || focus.sceneId !== currentScene.sceneId ||
      expectedScope !== terrainEditScope(before, nodeId, currentScene)) {
      setNotice(language === "zh" ? "场次或历史版本已变化，本笔未保存，请重新绘制。" : "The scene or history revision changed. The stroke was not saved; draw it again.");
      return Promise.resolve(false);
    }
    const commandId = crypto.randomUUID(); active.current = { projectId: before.projectId, commandId };
    setBusy(true); setError(""); setNotice("");
    const task = (async () => {
      try {
        const result = await dx().terrain.apply({ projectId: before.projectId, branchId: before.branchId, expectedHead: before.head,
          nodeId, sceneId: currentScene.sceneId, expectedSceneRevision: currentScene.revision, commandId, stroke });
        const next = await dx().core.read({ kind: "canvas.view" }) as CanvasView;
        const current = useStore.getState();
        if (current.view?.projectId === before.projectId && next.projectId === before.projectId &&
          next.branchId === result.branchId && (current.view.branchId === before.branchId || current.view.branchId === result.branchId) &&
          current.view.cursor <= next.cursor) current.set({ view: next });
        if (mounted.current) {
          if (!result.changed) setNotice(language === "zh" ? "这一笔没有改变地形。请调整笔刷位置或范围后再试。" : "This stroke did not change the terrain. Try a different brush position or size.");
          else setNotice(result.warnings.map(warning => terrainWarning(warning, language)).join(" "));
        }
        return result.changed;
      } catch (err) {
        if (mounted.current) setError(/cancel/i.test(String(err)) ? (language === "zh" ? "已取消这次地形编辑。" : "Terrain edit cancelled.") : String(err));
        return false;
      } finally { active.current = null; if (mounted.current) setBusy(false); }
    })();
    return trackPendingEdit(task);
  };
  return { busy, error, notice, scope, commit, cancel, clearError: () => setError("") };
}

function terrainWarning(warning: string, language: string): string {
  if (language !== "zh") return warning;
  if (warning.startsWith("Road created.")) return "道路已保存。这片地形无法提供可贴合的高度场，已保留原地面。";
  const added = warning.match(/^This stroke added (\d+) objects\./);
  if (added) return `本笔已添加 ${added[1]} 个物体，可继续绘制添加更多。`;
  if (warning.startsWith("This stroke erased 512")) return "本笔已擦除 512 个散布物体，可继续绘制擦除剩余物体。";
  if (warning.startsWith("Existing water is clipped")) return "原有水面已随岸边裁剪；降低地面后可用水面笔刷补绘水域。";
  if (warning.startsWith("Water is an authored")) return "已创建局部水面，可继续绘制或擦除调整范围。";
  return warning;
}
