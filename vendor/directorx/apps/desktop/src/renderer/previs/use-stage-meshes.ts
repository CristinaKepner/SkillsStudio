import { useEffect, useRef, useState } from "react";
import type { SceneDocument, StageMeshData } from "@dx/previs";
import { dx } from "../bridge";

const EMPTY: ReadonlyMap<string, StageMeshData> = new Map();

/** Immutable geometry lives in the project, outside editable scene snapshots. */
export function useStageMeshes(projectId: string, scene: SceneDocument | undefined) {
  const assets = scene?.meshAssets ?? [];
  const key = JSON.stringify([projectId, assets.map(asset => [asset.id, asset.hash])]);
  const cache = useRef({ projectId, meshes: new Map<string, StageMeshData>() });
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<{ key: string; meshes: ReadonlyMap<string, StageMeshData>; error?: string }>({ key: "", meshes: EMPTY });
  useEffect(() => {
    let alive = true;
    if (cache.current.projectId !== projectId) cache.current = { projectId, meshes: new Map() };
    const cached = cache.current.meshes;
    const load = async () => {
      const meshes = new Map<string, StageMeshData>();
      let index = 0;
      // Limit IPC and JSON decoding pressure for tiled terrain and repeated props.
      await Promise.all(Array.from({ length: Math.min(4, assets.length) }, async () => {
        while (alive && index < assets.length) {
          const asset = assets[index++]!;
          let mesh = cached.get(asset.hash);
          if (!mesh) {
            const result = await dx().core.read({ kind: "previs.mesh", projectId, hash: asset.hash }) as { hash: string; mesh: StageMeshData };
            if (result.hash !== asset.hash) throw new Error("Scene model identity changed while loading");
            mesh = result.mesh;
            if (alive) cached.set(asset.hash, mesh);
          }
          meshes.set(asset.id, mesh);
        }
      }));
      if (alive) {
        const hashes = new Set(assets.map(asset => asset.hash));
        for (const hash of cached.keys()) if (!hashes.has(hash)) cached.delete(hash);
        setState({ key, meshes });
      }
    };
    void load().catch(error => { if (alive) setState({ key, meshes: EMPTY, error: String(error) }); });
    return () => { alive = false; };
  }, [key, attempt]);
  return {
    meshes: assets.length ? state.meshes : EMPTY,
    loading: assets.length > 0 && state.key !== key,
    error: state.key === key ? state.error : undefined,
    retry: () => { setState({ key: "", meshes: EMPTY }); retry(value => value + 1); },
  };
}
