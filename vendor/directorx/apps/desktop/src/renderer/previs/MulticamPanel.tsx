import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sceneDurationUs, sceneShotAt, type MulticamEdition, type PrevisOperation, type SceneDocument, type StageMeshData } from "@dx/previs";
import { MulticamMonitor } from "./MulticamMonitor";
import { generateMulticam, originalEdition, sceneFromEdition } from "./multicam-director";
import "./multicam.css";

type Props = { scene: SceneDocument; meshes?: ReadonlyMap<string, StageMeshData>; timeUs: number; playing: boolean;
  language: string; disabled: boolean; onSeek(time: number): void; onPlay(): void; onOpenScene(id: string): void; onApply(ops: PrevisOperation[]): Promise<boolean> };
export function MulticamPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  return <><button className="multicam-open" type="button" onClick={() => setOpen(true)} disabled={!props.scene.cameras.length}>
    {tr("多机位监看与导播", "Multicam monitor and cuts")}</button>
    {open && createPortal(<MulticamDesk key={props.scene.sceneId} {...props} onClose={() => setOpen(false)} />, document.body)}</>;
}

function MulticamDesk({ scene, meshes, timeUs, playing, language, disabled, onSeek, onPlay, onOpenScene, onApply, onClose }: Props & { onClose(): void }) {
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const dialog = useRef<HTMLDialogElement>(null), task = useRef<AbortController | null>(null);
  const [selection, setSelection] = useState(scene.cameras.slice(0, 4).map(c => c.id));
  const [page, setPage] = useState(0), [left, setLeft] = useState(""), [right, setRight] = useState(scene.multicamEditions?.[0]?.id ?? "");
  const [progress, setProgress] = useState<number | null>(null), [error, setError] = useState("");
  const [cameraChoice, setCameraChoice] = useState(scene.cameras[0]?.id ?? "");
  const editions = scene.multicamEditions ?? [], picked = scene.cameras.filter(c => selection.includes(c.id));
  const count = Math.ceil(picked.length / 4), first = Math.min(page, Math.max(0, count - 1)) * 4;
  const duration = sceneDurationUs(scene), fps = scene.exportSettings.fps;
  const monitorUs = playing ? Math.floor(timeUs * 12 / 1e6) * 1e6 / 12 : timeUs;
  const frameAt = (t: number) => Math.round(Math.round(t * fps / 1e6) * 1e6 / fps);
  const edition = editions.find(e => e.id === right);
  const camera = (id?: string) => scene.cameras.find(c => c.id === id);
  const atTime = (v: MulticamEdition | undefined, t = timeUs) => v?.segments.find(s => s.startUs <= t && t < s.endUs)
    ?? (v && t >= v.segments.at(-1)!.endUs ? v.segments.at(-1) : undefined);
  const feed = (id: string, label: string) => {
    const e = editions.find(v => v.id === id), c = e ? atTime(e, monitorUs)?.cameraId : sceneShotAt(scene, monitorUs)?.cameraId ?? scene.cameras[0]?.id;
    return { cameraId: c, label: label + " · " + (camera(c)?.name ?? tr("机位缺失", "Missing camera")) };
  };
  useEffect(() => {
    const element = dialog.current!; element.showModal();
    return () => { task.current?.abort(); element.close(); };
  }, []);
  useEffect(() => { task.current?.abort(); }, [scene.sceneId, scene.revision]);
  const store = async (edition: MulticamEdition) => {
    if (!await onApply([{ op: "multicam.store", edition }])) throw Error(tr("保存未完成，请重试", "Save did not complete. Please retry."));
  };
  const generate = async () => {
    if (task.current) return;
    const controller = new AbortController(); task.current = controller; setProgress(0); setError("");
    try {
      const candidates = await generateMulticam(scene, meshes, picked.map(c => c.id), language, controller.signal, setProgress);
      controller.signal.throwIfAborted();
      const batch = Math.floor(editions.length / 4) + 1;
      for (const e of candidates) e.name += " " + batch;
      if (!await onApply(candidates.map(edition => ({ op: "multicam.store", edition })))) throw Error(tr("生成结果未保存", "Candidates could not be saved"));
      setLeft(""); setRight(candidates[0]!.id);
    } catch (e) { if (!controller.signal.aborted) setError(String(e)); }
    finally { task.current = null; setProgress(null); }
  };
  async function takeCamera() {
    if (!camera(cameraChoice)) return;
    const current = edition ?? originalEdition(scene, tr("手剪", "Manual") + " " + (editions.length + 1));
    const t = frameAt(timeUs), i = current.segments.findIndex(s => t >= s.startUs && t < s.endUs); if (i < 0) return;
    const previous = current.segments[i]!, segments = current.segments.slice();
    if (!edition && editions.length >= 32) return;
    segments.splice(i, 1, ...(previous.startUs < t ? [{ ...previous, endUs: t }] : []), { ...previous, startUs: t, cameraId: cameraChoice });
    const merged: typeof segments = [];
    for (const s of segments) {
      const last = merged.at(-1);
      if (last?.cameraId === s.cameraId) last.endUs = s.endUs; else merged.push({ ...s });
    }
    try { await store({ ...current, segments: merged }); setRight(current.id); setError(""); } catch (e) { setError(String(e)); }
  }
  const versionSelect = (value: string, set: (id: string) => void, text: string) => <label>{text}<select value={value} onChange={e => set(e.target.value)}>
    <option value="">{tr("当前手工剪辑", "Current scene edit")}</option>{editions.map(e => <option key={e.id} value={e.id}>{e.name} · {e.segments.length}</option>)}</select></label>;
  return <dialog className="multicam-desk" ref={dialog} onCancel={e => { e.preventDefault(); onClose(); }}>
    <header><strong>{tr("多机位监看与导播", "Multicam monitor and cuts")}</strong><button type="button" onClick={onClose}>{tr("关闭", "Close")}</button></header>
    <details><summary>{tr("监看机位", "Monitor cameras")} ({picked.length})</summary><div className="multicam-controls">
      {scene.cameras.map(c => <label key={c.id}><input type="checkbox" checked={selection.includes(c.id)} onChange={e => {
        setSelection(ids => e.target.checked ? [...ids, c.id] : ids.filter(id => id !== c.id)); setPage(0);
      }} />{c.name}</label>)}</div></details>
    {picked.length > 0 && <MulticamMonitor scene={scene} meshes={meshes} timeUs={monitorUs} feeds={picked.slice(first, first + 4).map(c => ({ cameraId: c.id, label: c.name }))} />}
    {count > 1 && <div className="multicam-controls"><button disabled={!first} onClick={() => setPage(first / 4 - 1)}>←</button>{first / 4 + 1} / {count}
      <button disabled={first + 4 >= picked.length} onClick={() => setPage(first / 4 + 1)}>→</button></div>}
    <div className="multicam-controls"><button onClick={onPlay}>{playing ? tr("暂停", "Pause") : tr("同步播放", "Play together")}</button>
      <input className="multicam-seek" type="range" aria-label={tr("场次时间", "Scene time")} min="0" max={duration} step={1e6 / fps} value={timeUs} onChange={e => onSeek(frameAt(Number(e.target.value)))} />
      <output>{(timeUs / 1e6).toFixed(2)} s</output></div>
    <div className="multicam-controls"><button disabled={disabled || playing || picked.length < 2 || progress !== null || editions.length > 28} onClick={() => void generate()}>
      {tr("生成四版剪辑", "Generate four cuts")}</button>{progress !== null && <><progress value={progress} max={1} /><button onClick={() => task.current?.abort()}>{tr("取消", "Cancel")}</button></>}</div>
    <div className="multicam-compare">{versionSelect(left, setLeft, "A")}{versionSelect(right, setRight, "B")}</div>
    <MulticamMonitor scene={scene} meshes={meshes} timeUs={monitorUs} feeds={[feed(left, "A"), feed(right, "B")]} />
    {edition && <div className="multicam-cuts">{edition.segments.map(s => <button key={s.startUs} className={atTime(edition) === s ? "active" : ""}
      onClick={() => onSeek(s.startUs)} title={`${(s.startUs / 1e6).toFixed(2)}–${(s.endUs / 1e6).toFixed(2)} s`}>{(s.startUs / 1e6).toFixed(1)} · {camera(s.cameraId)?.name ?? "?"}</button>)}</div>}
    <div className="multicam-controls"><select aria-label={tr("切入机位", "Incoming camera")} value={cameraChoice} onChange={e => setCameraChoice(e.target.value)}>
      {scene.cameras.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <button disabled={disabled || playing || progress !== null || (!edition && editions.length >= 32)} onClick={() => void takeCamera()}>{tr("在当前帧切入 B", "Cut into B at this frame")}</button>
      {edition && <button disabled={disabled || playing || progress !== null} onClick={async () => {
        try {
          const copy = sceneFromEdition(scene, edition);
          if (!await onApply([{ op: "scene.import", scene: copy, mode: "append" }])) throw Error(tr("创建场次失败", "Could not create the scene"));
          onClose(); onOpenScene(copy.sceneId);
        }
        catch (e) { setError(String(e)); }
      }}>{tr("将 B 用作新场次", "Open B as a new scene")}</button>}
      {edition && <button disabled={disabled || playing || progress !== null} onClick={async () => {
        if (await onApply([{ op: "multicam.remove", editionId: edition.id }])) { setRight(""); if (left === edition.id) setLeft(""); }
      }}>{tr("移除 B 版本", "Remove edition B")}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
