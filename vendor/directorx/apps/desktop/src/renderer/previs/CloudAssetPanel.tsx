import { useEffect, useRef, useState } from "react";
import type { CanvasView } from "@dx/contracts";
import type { StageDocument } from "@dx/previs";
import type { CloudAssetCard, CloudAssetPage } from "../../shared/cinemap";
import { dx } from "../bridge";
import { useStore } from "../store";
import { LibraryCard, LibraryToolbar, libraryPageSize } from "./AssetLibraryCards";

const kinds = {
  model: ["道具与建筑", "Props and buildings"], interior: ["室内整屋", "Room sets"],
  terrain: ["地形模型", "Terrain models"], vegetation: ["植被", "Vegetation"],
  road: ["道路样段", "Road segments"], wall: ["墙体样段", "Wall segments"],
} as const;
type Props = {
  nodeId: string; sceneId: string; disabled: boolean; tr: (zh: string, en: string) => string;
  onBusy: (busy: boolean) => void; onPlaced: (objectId: string) => void;
};
export function CloudAssetPanel({ nodeId, sceneId, disabled, tr, onBusy, onPlaced }: Props) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<CloudAssetPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [placing, setPlacing] = useState<string | null>(null);
  const inflight = useRef(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    setLoading(true); setResult(null); setLoadError("");
    const timer = window.setTimeout(() => {
      dx().cinemap.cloudSearch(query, page * libraryPageSize, libraryPageSize, kind).then(next => {
        if (current) setResult(next);
      }).catch(error => { if (current) setLoadError(String(error)); })
        .finally(() => { if (current) setLoading(false); });
    }, 150);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query, page, kind, refresh]);

  const place = async (entry: CloudAssetCard) => {
    if (inflight.current || disabled) return;
    const { view } = useStore.getState();
    const scene = (view?.nodes.find(n => n.id === nodeId)?.params.document as StageDocument | undefined)?.scenes.find(s => s.sceneId === sceneId);
    if (!view || !scene) return;
    inflight.current = true; setPlacing(entry.id); onBusy(true); setFailed(false); setNotice("");
    try {
      const placed = await dx().cinemap.cloudPlace({ commandId: crypto.randomUUID(), projectId: view.projectId,
        branchId: view.branchId, expectedHead: view.head, nodeId, sceneId, expectedSceneRevision: scene.revision, assetId: entry.id });
      const next = await dx().core.read({ kind: "canvas.view" }) as CanvasView;
      const state = useStore.getState();
      if (state.view?.projectId !== view.projectId || next.projectId !== view.projectId || next.branchId !== placed.branchId ||
          (state.view.branchId !== view.branchId && state.view.branchId !== placed.branchId)) return;
      if (state.view.cursor <= next.cursor) state.set({ view: next });
      const latest = useStore.getState();
      if (live.current && latest.stageFocus?.nodeId === nodeId && latest.stageFocus?.sceneId === sceneId &&
          latest.view?.branchId === placed.branchId) {
        onPlaced(placed.objectId);
        setNotice(tr(`已将「${entry.name}」放到场景原点，可拖动调整位置。`, `Added “${entry.nameEn ?? entry.name}” at the scene origin. Drag to move it.`));
      }
    } catch (error) {
      if (live.current) { setNotice(String(error)); setFailed(true); }
    } finally {
      inflight.current = false; onBusy(false); if (live.current) setPlacing(null);
    }
  };
  return <>
    <LibraryToolbar group="objects" tr={tr} query={query} kind={kind} page={page} total={result?.total}
      kinds={Object.entries(kinds).map(([value, [zh, en]]) => [value, tr(zh, en)])}
      onQuery={value => { setQuery(value); setPage(0); }} onKind={value => { setKind(value); setPage(0); }}
      onPage={setPage} onRefresh={() => setRefresh(value => value + 1)} disabled={!!placing} />
    {placing && <p role="status">{tr("正在添加对象…", "Adding object…")}</p>}
    {notice && <p role={failed ? "alert" : "status"}>{notice}</p>}
    {loading && <p role="status">{tr("正在读取云端对象…", "Loading cloud objects…")}</p>}
    {loadError && <p role="alert">{loadError}</p>}
    {result?.total === 0 && <p role="status">{tr("没有找到匹配的对象。", "No matching objects.")}</p>}
    {result && result.total > 0 && <ul className="stage-library-grid" aria-label={tr("云端对象", "Cloud objects")}>
      {result.entries.map(entry => <LibraryCard key={entry.id} group="objects" tr={tr} id={entry.id}
        name={tr(entry.name, entry.nameEn || entry.name)} caption={entry.category}
        action={tr(`添加「${entry.name}」到当前场次`, `Add “${entry.nameEn || entry.name}” to the scene`)}
        disabled={disabled || !!placing} onAdd={() => void place(entry)} />)}
    </ul>}
  </>;
}
