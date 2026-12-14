import { useEffect, useMemo, useRef, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import type { CanvasView } from "@dx/contracts";
import type { SceneDocument, StageDocument } from "@dx/previs";
import type { CinemapCatalog, CinemapEntry, CinemapProgress } from "../../shared/cinemap";
import { dx } from "../bridge";
import { useStore } from "../store";
import { LibraryCard, LibraryToolbar, libraryPageSize } from "./AssetLibraryCards";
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

export function CinemapLibraryPanel(props: Props) {
  const { scene, nodeId, disabled, tr, onPlaced } = props;
  const [busy, setBusy] = useState(false);
  const [visitedScenes, setVisitedScenes] = useState(false);
  const onBusy = (value: boolean) => { setBusy(value); props.onBusy(value); };
  return <Tabs.Root defaultValue="objects" onValueChange={value => { if (value === "scenes") setVisitedScenes(true); }}
    className="stage-cinemap-library" data-testid="stage-cinemap-library" aria-label={tr("资产库", "Asset library")}>
    <Tabs.List className="stage-library-tabs" aria-label={tr("资产类别", "Asset groups")}>
      <Tabs.Trigger value="objects" disabled={busy}>{tr("对象", "Objects")}</Tabs.Trigger>
      <Tabs.Trigger value="scenes" disabled={busy}>{tr("场景", "Scenes")}</Tabs.Trigger>
    </Tabs.List>
    <Tabs.Content value="objects" forceMount className="stage-library-panel">
      <CloudAssetPanel key={nodeId + "/" + scene.sceneId} nodeId={nodeId} sceneId={scene.sceneId}
        disabled={disabled} tr={tr} onBusy={onBusy} onPlaced={onPlaced} />
    </Tabs.Content>
    <Tabs.Content value="scenes" forceMount className="stage-library-panel">
      {visitedScenes && <CloudScenePanel {...props} onBusy={onBusy} />}
    </Tabs.Content>
  </Tabs.Root>;
}

function CloudScenePanel({ scene, nodeId, disabled, tr, onBusy, onImported }: Props) {
  const [catalog, setCatalog] = useState<CinemapCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CinemapProgress | null>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const activeImport = useRef<string | null>(null);
  const mounted = useRef(true);
  const loadId = useRef(0);

  const load = async () => {
    const id = ++loadId.current;
    setLoading(true); setCatalog(null); setMessage(""); setFailed(false);
    try {
      const next = await dx().cinemap.catalog();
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

  const available = useMemo(() => (catalog?.entries ?? []).filter(entry => entry.libraryOrigin === "cloud" && entry.importable), [catalog]);
  const entries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return available.filter(entry => (!kind || entry.kind === kind) &&
      (!query || [entry.name, entry.nameEn, entry.id, entry.description].join(" ").toLocaleLowerCase().includes(query)));
  }, [available, search, kind]);
  const kinds = [...new Set(available.map(entry => entry.kind))];
  const kindName = (value: string) => ({
    landscape: tr("自然地形", "Landscape"), city: tr("城市", "City"), interior: tr("室内", "Interior"),
    "film-exterior": tr("影视场景", "Film set"), "saved-world": tr("完整场景", "Saved world"),
    "western-world": tr("西部片场", "Western set"),
  })[value] ?? value;

  const scopeName = (scope: string) => tr(scope, ({
    "完整静态场景": "Full static scene", "地形与已捕获布置": "Terrain and captured layout",
    "原始场景静态重建": "Static scene reconstruction", "归档布局与原生散布复原": "Archived layout and scatter",
    "可编辑地形": "Editable terrain", "原导出与目录复原": "Rebuilt from export and catalog",
  })[scope] ?? scope);
  const limitation = (text: string) => tr(text, text.split("。").filter(Boolean).map(part => {
    const scatter = /^原归档缺少 (\d+) 处地表散布$/.exec(part);
    if (scatter) return `Ground scatter missing at ${scatter[1]} sites`;
    const objects = /^原归档缺少 (\d+) 个源对象$/.exec(part);
    if (objects) return `${objects[1]} source objects missing`;
    if (part.startsWith("铁路泵杆手摇车")) return "The handcar and cable ferry use matching catalog presets at their original positions, orientations and heights";
    return part;
  }).join(". "));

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
        nodeId, sceneId: currentScene.sceneId, expectedSceneRevision: currentScene.revision, templateId: entry.id, source: "builtin",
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

  return <>
    <LibraryToolbar group="scenes" tr={tr} query={search} kind={kind} page={page}
      total={catalog ? entries.length : undefined} kinds={kinds.map(value => [value, kindName(value)])}
      onQuery={value => { setSearch(value); setPage(0); }} onKind={value => { setKind(value); setPage(0); }}
      onPage={setPage} onRefresh={() => { setPage(0); void load(); }} disabled={busy} />
    {loading && <p role="status">{tr("正在读取云端场景…", "Loading cloud scenes…")}</p>}
    {progress && <div className="stage-cinemap-progress" role="status">
      <span>{progress.message}</span>
      <progress aria-label={tr("导入进度", "Import progress")} max={progress.total ?? 1}
        value={progress.total && progress.current !== undefined ? progress.current : undefined} />
    </div>}
    {message && <p role={failed ? "alert" : "status"}>{message}</p>}
    {catalog && !entries.length && <p role="status">{available.length
      ? tr("没有找到匹配的场景。", "No matching scenes.")
      : tr("暂无可导入的云端场景。", "No cloud scenes are available to import.")}</p>}
    {entries.length > 0 && <ul className="stage-library-grid" aria-label={tr("云端场景", "Cloud scenes")}>
      {entries.slice(page * libraryPageSize, (page + 1) * libraryPageSize).map(entry => <LibraryCard key={entry.id}
        group="scenes" tr={tr} id={entry.id} name={tr(entry.name, entry.nameEn || entry.name)} caption={entry.scope ? scopeName(entry.scope) : kindName(entry.kind)}
        note={entry.limitations ? limitation(entry.limitations) : undefined}
        action={tr(`导入「${entry.name}」为新场次`, `Import “${entry.nameEn || entry.name}” into a new scene`)}
        disabled={disabled || busy} onAdd={() => void importScene(entry)} />)}
    </ul>}
  </>;
}
