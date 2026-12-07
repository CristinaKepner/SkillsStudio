import { useLayoutEffect, useRef, useState } from "react";
import type { SceneDocument, StageMeshData } from "@dx/previs";
import { createProgramRenderer } from "./projection";

/** Two read-only projections share one request; playback and audio remain owned by StageEditor. */
export function MotionReplanComparison({ original, candidate, request, meshes, language }: {
  original: SceneDocument; candidate: SceneDocument;
  request: { frame?: number; timeUs?: number; cameraId?: string };
  meshes?: ReadonlyMap<string, StageMeshData>; language: string;
}) {
  const left = useRef<HTMLCanvasElement>(null), right = useRef<HTMLCanvasElement>(null);
  const renderers = useRef<ReturnType<typeof createProgramRenderer>[]>([]);
  const [error, setError] = useState("");
  const width = original.exportSettings.width, height = original.exportSettings.height;
  useLayoutEffect(() => {
    setError("");
    // Each pane is smaller than the full viewport. Keep the original aspect without rendering two 4K exports.
    const scale = Math.min(1, 1280 / width, 720 / height);
    try {
      for (const canvas of [left.current!, right.current!])
        renderers.current.push(createProgramRenderer(canvas, Math.round(width * scale), Math.round(height * scale), meshes));
    } catch (error) { setError(String(error)); }
    return () => { for (const renderer of renderers.current) renderer.dispose(); renderers.current = []; };
  }, [width, height, meshes]);
  useLayoutEffect(() => {
    if (renderers.current.length !== 2) return;
    try {
      // Draw both sides in the same layout effect, before the browser paints either frame.
      renderers.current[0]!.renderPreview(original, request);
      renderers.current[1]!.renderPreview(candidate, request);
    } catch (error) { setError(String(error)); }
  }, [original, candidate, request.frame, request.timeUs, request.cameraId, width, height, meshes]);
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  return <div className="stage-replan-comparison" role="group" aria-label={tr("原动作与重规划左右对比", "Original and replanned motion comparison")}>
    <figure><figcaption>{tr("原动作", "Original")}</figcaption><canvas ref={left} aria-label={tr("原动作画面", "Original motion view")} /></figure>
    <figure><figcaption>{tr("重规划", "Replanned")}</figcaption><canvas ref={right} aria-label={tr("重规划画面", "Replanned motion view")} /></figure>
    {error && <p role="alert">{error}</p>}
  </div>;
}
