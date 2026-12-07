import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from "lucide-react";
import type { CanvasView } from "@dx/contracts";
import type { StageDocument } from "@dx/previs";
import type { CloudAssetCard, CloudAssetPage } from "../../shared/cinemap";
import { dx } from "../bridge";
import { useStore } from "../store";

const pageSize = 24;
const kinds = {
  model: ["道具与建筑", "Props and buildings"], interior: ["室内整屋", "Room sets"],
  terrain: ["地形模型", "Terrain models"], vegetation: ["植被", "Vegetation"],
  road: ["道路样段", "Road segments"], wall: ["墙体样段", "Wall segments"],
} as const;
type Props = {
  nodeId: string; sceneId: string; disabled: boolean; tr: (zh: string, en: string) => string;
  onBusy: (busy: boolean) => void; onPlaced: (objectId: string) => void;
};
function Thumbnail({ id }: { id: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void dx().cinemap.cloudPreview(id).then(data => { if (current) setImage(data); }).catch(() => {});
    });
    if (el.current) observer.observe(el.current);
    return () => { current = false; observer.disconnect(); };
  }, [id]);
  return <span className="stage-cloud-thumb" ref={el}>{image && <img src={image} alt="" />}</span>;
}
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
      dx().cinemap.cloudSearch(query, page * pageSize, pageSize, kind).then(next => {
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
    <div className="stage-cinemap-source">
      <label className="stage-cinemap-search"><Search size={14} /><input
        aria-label={tr("搜索云资产", "Search cloud assets")} placeholder={tr("搜索名称、类别或英文别名", "Search by name, type or alias")}
        value={query} maxLength={256} onChange={e => { setQuery(e.target.value); setPage(0); }} /></label>
      <button className="ib" aria-label={tr("刷新云资产", "Refresh cloud assets")} title={tr("刷新云资产", "Refresh cloud assets")} onClick={() => setRefresh(n => n + 1)}><RefreshCw size={14} /></button>
    </div>
    <div className="stage-cinemap-filters"><select aria-label={tr("资产类型", "Asset type")} value={kind} onChange={e => { setKind(e.target.value); setPage(0); }}>
      <option value="">{tr("全部类型", "All types")}</option>
      {Object.entries(kinds).map(([value, [zh, en]]) => <option key={value} value={value}>{tr(zh, en)}</option>)}
    </select></div>
    {placing && <p role="status" className="stage-cinemap-message">{tr("正在添加资产…", "Adding asset…")}</p>}
    {notice && <p role={failed ? "alert" : "status"} className="stage-cinemap-message">{notice}</p>}
    {loading && <p role="status" className="stage-cinemap-message">{tr("正在读取云资产…", "Loading cloud assets…")}</p>}
    {loadError && <p role="alert" className="stage-cinemap-message">{loadError}</p>}
    {result?.total === 0 && <p className="stage-cinemap-message">{tr("没有找到匹配的资产。", "No matching assets.")}</p>}
    {result && result.total > 0 && <>
      <div className="stage-cloud-pagination">
        <button className="ib" disabled={page === 0} aria-label={tr("上一页", "Previous page")} onClick={() => setPage(n => n - 1)}><ChevronLeft size={14} /></button>
        <span>{page * pageSize + 1}–{page * pageSize + result.entries.length} / {result.total}</span>
        <button className="ib" disabled={(page + 1) * pageSize >= result.total} aria-label={tr("下一页", "Next page")} onClick={() => setPage(n => n + 1)}><ChevronRight size={14} /></button>
      </div>
      <ul className="stage-cinemap-list" aria-label={tr("云资产", "Cloud assets")}>
        {result.entries.map(entry => <li key={entry.id} className="stage-cinemap-entry" data-cloud-asset={entry.id}>
          {entry.preview && <Thumbnail id={entry.id} />}
          <div className="stage-cloud-caption"><strong>{tr(entry.name, entry.nameEn || entry.name)}</strong>
            <span className="stage-cinemap-description">{entry.category}</span></div>
          <button type="button" className="ib" disabled={disabled || !!placing} onClick={() => void place(entry)}
            aria-label={tr(`添加「${entry.name}」到当前场次`, `Add “${entry.nameEn || entry.name}” to the scene`)}
            title={tr("添加到当前场次", "Add to current scene")}><Plus size={16} /></button>
        </li>)}
      </ul>
    </>}
  </>;
}
