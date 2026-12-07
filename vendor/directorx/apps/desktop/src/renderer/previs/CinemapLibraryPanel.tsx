import { useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, Plus, RefreshCw, Search } from "lucide-react";
import type { CanvasView } from "@dx/contracts";
import type { SceneDocument, StageDocument } from "@dx/previs";
import type { CinemapCatalog, CinemapEntry, CinemapProgress } from "../../shared/cinemap";
import { dx } from "../bridge";
import { useStore } from "../store";
import { CloudAssetPanel } from "./CloudAssetPanel";
import "./cinemap-library.css";

type Props = {
  scene: SceneDocument;
  nodeId: string;
  disabled: boolean;
  tr: (zh: string, en: string) => string;
  onBusy: (busy: boolean) => void;
  onPlaced: (objectId: string) => void;
  onImported: (sceneId: string, warnings: string[]) => void;
};

/** Built-in presets work offline; the optional archive exposes the rest of the captured catalog. */
export function CinemapLibraryPanel({ scene, nodeId, disabled, tr, onBusy, onImported, onPlaced }: Props) {
  const [catalog, setCatalog] = useState<CinemapCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<"builtin" | "archive" | "cloud">("builtin");
  const [kind, setKind] = useState("");
  const [availableOnly, setAvailableOnly] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CinemapProgress | null>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const activeImport = useRef<string | null>(null);
  const mounted = useRef(true);
  const loadId = useRef(0);

  const load = async (choose = false) => {
    const id = ++loadId.current;
    setLoading(true); setMessage(""); setFailed(false);
    try {
      const next = await (choose ? dx().cinemap.chooseArchive() : dx().cinemap.catalog());
      if (mounted.current && id === loadId.current && next) setCatalog(next);
    } catch (error) {
      if (mounted.current && id === loadId.current) { setMessage(String(error)); setFailed(true); }
    } finally { if (mounted.current && id === loadId.current) setLoading(false); }
  };
  useEffect(() => {
    mounted.current = true;
    void load();
    const off = dx().cinemap.onProgress(next => {
      if (mounted.current && activeImport.current === next.templateId) setProgress(next);
    });
    return () => { mounted.current = false; loadId.current++; off(); };
  }, []);

  const entries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (catalog?.entries ?? []).filter(entry => (entry.source ?? "archive") === source && (!availableOnly || entry.importable) && (!kind || entry.kind === kind) &&
      (!query || `${entry.name} ${entry.nameEn} ${entry.id} ${entry.description}`.toLocaleLowerCase().includes(query)));
  }, [catalog, search, kind, availableOnly, source]);
  const kinds = [...new Set(catalog?.entries.filter(entry => (entry.source ?? "archive") === source).map(entry => entry.kind) ?? [])];
  const kindName = (value: string) => ({
    landscape: tr("自然地形", "Landscape"), city: tr("城市", "City"), interior: tr("室内", "Interior"),
    "film-exterior": tr("影视场景", "Film set"), "saved-world": tr("完整场景", "Saved world"),
    "western-world": tr("西部片场", "Western set"),
  })[value] ?? value;

  const importScene = async (entry: CinemapEntry) => {
    if (busy || disabled || activeImport.current || !entry.importable) return;
    const initial = useStore.getState();
    const view = initial.view;
    const currentScene = (view?.nodes.find(node => node.id === nodeId)?.params["document"] as StageDocument | undefined)
      ?.scenes.find(item => item.sceneId === scene.sceneId);
    if (!view || !currentScene) return;
    activeImport.current = entry.id;
    setBusy(true); onBusy(true); setMessage(""); setFailed(false);
    setProgress({ templateId: entry.id, stage: "reading", message: tr("读取场景…", "Reading scene…") });
    try {
      const result = await dx().cinemap.importScene({
        projectId: view.projectId, branchId: view.branchId, expectedHead: view.head,
        nodeId, sceneId: currentScene.sceneId, expectedSceneRevision: currentScene.revision, templateId: entry.id, source: entry.source ?? "archive",
      });
      const warnings = result.warnings.map(warning => warning.startsWith("Original height samples")
        ? tr("已保留地形和水面；原站纹理、微地形及动态波浪尚未复现。", warning)
        : warning.startsWith("Biome colors") ? tr("地表配色采用近似显示。", warning)
        : warning.startsWith("City streets") ? tr("已保留城市地形与建筑布局；原站的实时物体吸附及自动基座尚未接入。", warning) : warning);
      const next = await dx().core.read({ kind: "canvas.view" }) as CanvasView;
      const current = useStore.getState();
      // Editing after Undo may fork a branch. Follow the branch actually committed by
      // this import, while allowing newer projection broadcasts to stay in place.
      if (current.view?.projectId === view.projectId &&
          (current.view.branchId === view.branchId || current.view.branchId === result.branchId) &&
          next.projectId === view.projectId && next.branchId === result.branchId) {
        if (current.view.cursor <= next.cursor) current.set({ view: next });
        const latest = useStore.getState();
        const importedExists = (latest.view?.nodes.find(node => node.id === nodeId)?.params["document"] as StageDocument | undefined)
          ?.scenes.some(item => item.sceneId === result.sceneId);
        if (latest.view?.branchId === result.branchId && importedExists &&
            latest.stageFocus?.nodeId === nodeId && latest.stageFocus.sceneId === scene.sceneId) onImported(result.sceneId, warnings);
      }
      if (mounted.current) setMessage(warnings.length ? warnings.join("\n")
        : tr(`已导入「${entry.name}」，可撤销。`, `Imported “${entry.nameEn || entry.name}”. Undo is available.`));
    } catch (error) {
      if (mounted.current) { setMessage(String(error)); setFailed(true); }
    } finally {
      activeImport.current = null; onBusy(false);
      if (mounted.current) { setBusy(false); setProgress(null); }
    }
  };

  const locked = busy || disabled || loading;
  const sourceError = source === "builtin" ? catalog?.builtinError : catalog?.error;
  return <section className="stage-cinemap-library" data-testid="stage-cinemap-library" aria-label={tr("Cinemap 场景库", "Cinemap scene library")} aria-busy={loading || busy}>
    <div className="stage-cinemap-source">
      <select aria-label={tr("场景来源", "Scene source")} value={source} disabled={busy}
        onChange={event => { setSource(event.target.value as "builtin" | "archive" | "cloud"); setKind(""); setSearch(""); }}>
        <option value="builtin">{tr("内置场景", "Built-in scenes")}</option>
        <option value="cloud">{tr("云资产", "Cloud assets")}</option>
        <option value="archive">{tr("本地归档", "Local archive")}</option>
      </select>
      {source !== "cloud" && <button className="ib" type="button" disabled={locked} onClick={() => void load()} aria-label={tr("刷新场景库", "Refresh scenes")} title={tr("刷新场景库", "Refresh scenes")}><RefreshCw size={14} /></button>}
      {source === "archive" && <button className="ib" type="button" disabled={locked} onClick={() => void load(true)} aria-label={tr("选择场景归档目录", "Choose scene archive")} title={catalog?.path ?? tr("选择场景归档目录", "Choose scene archive")}><FolderOpen size={15} /></button>}
    </div>
    {source === "cloud" ? <CloudAssetPanel key={nodeId + "/" + scene.sceneId} nodeId={nodeId} sceneId={scene.sceneId} disabled={disabled} tr={tr}
      onBusy={value => { setBusy(value); onBusy(value); }} onPlaced={onPlaced} /> : <>
    <p className="stage-cinemap-hint">{tr("导入为新场次，保留现有场景。", "Import into a new scene and keep your current work.")}</p>
    <label className="stage-cinemap-search"><Search size={14} aria-hidden="true" /><input
      aria-label={tr("搜索场景", "Search scenes")} placeholder={tr("搜索场景", "Search scenes")}
      value={search} onChange={event => setSearch(event.target.value)} disabled={busy} /></label>
    <div className="stage-cinemap-filters">
      <select aria-label={tr("场景分类", "Scene category")} value={kind} onChange={event => setKind(event.target.value)} disabled={busy}>
        <option value="">{tr("全部类型", "All types")}</option>
        {kinds.map(value => <option key={value} value={value}>{kindName(value)}</option>)}
      </select>
      {source === "archive" && <label><input type="checkbox" checked={availableOnly} onChange={event => setAvailableOnly(event.target.checked)} disabled={busy} />{tr("仅可导入", "Available")}</label>}
    </div>
    {loading && <p className="stage-cinemap-message" role="status">{tr("读取本地场景库…", "Loading local scenes…")}</p>}
    {sourceError && <p className="stage-cinemap-message" role="alert">{sourceError}</p>}
    {source === "archive" && !catalog?.path && !loading && <button className="btn secondary sm" disabled={busy} onClick={() => void load(true)}><FolderOpen size={14} />{tr("选择归档目录", "Choose archive folder")}</button>}
    {progress && <div className="stage-cinemap-progress" role="status" aria-live="polite">
      <span>{progress.message}</span>
      <progress aria-label={tr("导入进度", "Import progress")} max={progress.total ?? 1}
        value={progress.total && progress.current !== undefined ? progress.current : undefined} />
    </div>}
    {message && <p className="stage-cinemap-message" role={failed ? "alert" : "status"}>{message}</p>}
    {!loading && !sourceError && !entries.length && <p className="stage-cinemap-message">{tr("没有符合条件的场景。", "No matching scenes.")}</p>}
    <ul className="stage-cinemap-list" aria-label={source === "builtin" ? tr("内置场景", "Built-in scenes") : tr("已归档场景", "Archived scenes")}>
      {entries.map(entry => <li key={entry.id} data-template-id={entry.id}>
        <div className="stage-cinemap-entry">
          <strong>{tr(entry.name, entry.nameEn || entry.name)}</strong>
          <button className="ib" type="button" disabled={locked || !entry.importable}
            data-testid={`cinemap-import-${entry.id}`} aria-label={tr(`导入「${entry.name}」为新场次`, `Import “${entry.nameEn || entry.name}” into a new scene`)}
            title={entry.reason ?? tr("导入新场次", "Import into a new scene")} onClick={() => void importScene(entry)}><Plus size={16} /></button>
        </div>
        {entry.description && <p className="stage-cinemap-description" title={entry.description}>{entry.description}</p>}
        {!entry.importable && <p className="stage-cinemap-unavailable">{entry.reason || tr("场景资源尚不完整", "Scene resources are incomplete")}</p>}
      </li>)}
    </ul>
    </>}
  </section>;
}
