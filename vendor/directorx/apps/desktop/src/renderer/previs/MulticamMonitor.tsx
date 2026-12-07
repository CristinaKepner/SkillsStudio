import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { evaluateScene, whiteModelShotAt, type SceneDocument, type StageMeshData } from "@dx/previs";
import { applyCamera, ProgramProjection } from "./projection";

type Input = { scene: SceneDocument; meshes?: ReadonlyMap<string, StageMeshData>; timeUs: number; feeds: { cameraId?: string; label: string }[] };

/** Render every feed from the same evaluated pose into a single WebGL context and scissored strip. */
export function MulticamMonitor(props: Input) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props);
  latest.current = props;
  const render = useRef<() => void>(() => {});
  const [error, setError] = useState("");
  useEffect(() => {
    const projection = new ProgramProjection(), camera = new THREE.PerspectiveCamera();
    let renderer: THREE.WebGLRenderer | undefined;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas.current!, antialias: true });
      renderer.setPixelRatio(1); renderer.setScissorTest(true);
      render.current = () => {
        const { scene, meshes, timeUs, feeds } = latest.current;
        const aspect = scene.exportSettings.width / scene.exportSettings.height;
        const w = Math.max(1, Math.round(Math.min(288, 512 * aspect))), h = Math.max(1, Math.round(w / aspect)), width = w * feeds.length;
        if (!width) return;
        if (canvas.current!.width !== width || canvas.current!.height !== h) renderer!.setSize(width, h, false);
        projection.setMeshes(meshes, scene);
        let shotId = whiteModelShotAt(scene, timeUs)?.id;
        const frame = evaluateScene(scene, timeUs, { shotId });
        projection.update(frame);
        for (const [i, feed] of feeds.entries()) {
          renderer!.setViewport(i * w, 0, w, h); renderer!.setScissor(i * w, 0, w, h);
          const spec = frame.cameras.find(c => c.id === feed.cameraId);
          if (!spec) { renderer!.setClearColor(0x171717); renderer!.clear(); continue; }
          if (scene.whiteModelShots?.length) {
            const nextShotId = whiteModelShotAt(scene, timeUs, { cameraId: spec.id })?.id;
            if (nextShotId !== shotId) {
              shotId = nextShotId;
              projection.update(evaluateScene(scene, timeUs, { shotId }));
            }
          }
          applyCamera(camera, spec, aspect); projection.render(renderer!, camera, spec.focus);
        }
      };
    } catch (err) { render.current = () => { throw err }; setError(String(err)); }
    return () => { render.current = () => {}; projection.dispose(); renderer?.dispose(); renderer?.forceContextLoss(); };
  }, []);
  const ids = props.feeds.map(f => f.cameraId ?? "").join("\0");
  useEffect(() => {
    try { render.current(); setError(""); }
    catch (err) { setError(String(err)); }
  }, [props.scene, props.meshes, props.timeUs, ids]);
  return <div className="multicam-strip">
    <div className="multicam-feeds" style={{ minWidth: Math.max(1, props.feeds.length) * 135 }}>
      <canvas ref={canvas} aria-label={props.feeds.map(f => f.label).join(", ")} />
      <div className="multicam-captions" style={{ gridTemplateColumns: `repeat(${Math.max(1, props.feeds.length)}, minmax(0, 1fr))` }}>
        {props.feeds.map((feed, i) => <span key={i}>{feed.label}</span>)}
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
