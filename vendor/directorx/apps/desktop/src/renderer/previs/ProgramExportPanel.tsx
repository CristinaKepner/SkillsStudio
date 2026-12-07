import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { frameCount, type ExportRecord, type SceneDocument, type ProgramFrameRange } from "@dx/previs";
import { SceneGlbExportControl,type SaveGlb } from "./SceneGlbExportControl";
import { FrameRateControl } from "./FrameRateControl";
import "./program-export-panel.css";

/** Program/output frames, with the end boundary excluded. */
export type ProgramExportRange = ProgramFrameRange;
export type ProgramExportFormat = "video" | "audio" | "package" | "reconstruction-bundle";
export interface ProgramExportPanelProps {
  scene: SceneDocument;
  language: string;
  busy?: boolean;
  bundleOnly?: boolean;
  jobs?: readonly ExportRecord[];
  onFrameRateChange?: (fps: number) => void;
  frameRateBusy?: boolean;
  onExport(range: ProgramExportRange, format: ProgramExportFormat): Promise<boolean | void>;
  onSaveGlb?: SaveGlb;
  glbDisabled?:boolean;
  onCancel?(jobId: string): Promise<unknown>;
  onReveal?(job: ExportRecord): Promise<unknown>;
}

const secondsText = (frames: number, fps: number) => String(Number((frames / fps).toFixed(6)));

/** Rounding to the nearest output frame keeps decimal input and the exporter's clock aligned. */
export function programExportRange(scene: SceneDocument, start: string, end: string): ProgramExportRange | null {
  const total = frameCount(scene), fps = scene.exportSettings.fps;
  if (!start.trim() || !end.trim() || !Number.isFinite(Number(start)) || !Number.isFinite(Number(end))) return null;
  if (Number(start) < 0 || Number(end) < 0) return null;
  const startFrame = Math.round(Number(start) * fps), endFrame = Math.round(Number(end) * fps);
  return Number.isSafeInteger(startFrame) && Number.isSafeInteger(endFrame)
    && startFrame >= 0 && endFrame <= total && endFrame > startFrame ? { startFrame, endFrame } : null;
}

/** A compact export form for the clean program view. Queueing does not alter the playhead. */
export function ProgramExportPanel(props: ProgramExportPanelProps) {
  const { scene, language, busy = false, jobs = scene.exports } = props;
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const fps = scene.exportSettings.fps, total = frameCount(scene);
  const scope = `${scene.sceneId}:${fps}:${total}`;
  const [start, setStart] = useState("0"), [end, setEnd] = useState(() => secondsText(total, fps));
  const [submitting, setSubmitting] = useState(false), [message, setMessage] = useState("");
  const [selectedFormat, setFormat] = useState<ProgramExportFormat|"glb">("video");
  const format = props.bundleOnly ? "reconstruction-bundle" : selectedFormat;
  const pending = useRef(false), mounted = useRef(true), currentScope = useRef(scope);
  const previousTiming = useRef({ sceneId: scene.sceneId, total, fps });
  currentScope.current = scope;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const previous = previousTiming.current;
    previousTiming.current = { sceneId: scene.sceneId, total, fps };
    if (previous.sceneId !== scene.sceneId) { setStart("0"); setEnd(secondsText(total, fps)); }
    else {
      // Keep the selected seconds when the rate changes, and keep a full-range end at the end.
      setStart(value => value.trim() && Number.isFinite(Number(value))
        ? secondsText(Math.max(0, Math.min(total, Math.round(Number(value) * fps))), fps) : value);
      setEnd(value => value.trim() && Number.isFinite(Number(value))
        ? secondsText(Math.abs(Number(value) - previous.total / previous.fps) < 1e-5 ? total
          : Math.max(0, Math.min(total, Math.round(Number(value) * fps))), fps) : value);
    }
    setMessage("");
  }, [scope]);
  const range = programExportRange(scene, start, end);
  const sceneJobs = jobs.filter(job => job.sceneId === scene.sceneId && job.kind !== "preview");
  const activeJob = sceneJobs.findLast(job => job.state === "queued" || job.state === "rendering");
  const running = props.bundleOnly && activeJob?.format !== "reconstruction-bundle" ? undefined : activeJob;
  const latest = running ?? sceneJobs.filter(job => (job.format ?? "video") === format).at(-1);
  useEffect(() => { setMessage(""); }, [latest?.jobId, latest?.state]);
  const locked = busy || submitting || !!activeJob || !!props.frameRateBusy;
  const exportVideo = async () => {
    if (locked || pending.current || !range || format==="glb") return;
    pending.current = true; setSubmitting(true); setMessage("");
    try {
      const accepted = await props.onExport(range, format);
      if (!mounted.current || currentScope.current !== scope) return;
      setMessage(accepted === false
        ? tr("导出未能开始，请重试。", "Export could not start. Please retry.")
        : format === "reconstruction-bundle" ? tr("已开始导出重建包。", "Reconstruction ZIP queued.")
        : format === "package" ? tr("已开始导出，完成后可打开导出文件夹。", "Export started. Open the output folder when ready.")
        : tr("已开始导出，完成后会自动添加到画布。", "Export started. The media will be added to the canvas when ready."));
    } catch (error) {
      if (mounted.current && currentScope.current === scope)
        setMessage(error instanceof Error ? error.message : tr("导出未能开始，请重试。", "Export could not start. Please retry."));
    } finally {
      pending.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };
  const status = latest ? {
    queued: tr("等待导出…", "Waiting to export…"),
    rendering: tr("正在导出…", "Exporting…"),
    succeeded: latest.format === "reconstruction-bundle" ? tr("重建包已保存。", "Reconstruction ZIP saved.")
      : latest.format === "package" ? latest.missingCount
      ? tr(`结构化包已保存，${latest.missingCount} 项缺失或未完全计算，详见清单。`, `Package saved; ${latest.missingCount} missing or incomplete entries are listed in the manifest.`)
      : tr("结构化包已保存。", "Structured package saved.") : tr("素材已添加到画布。", "Media added to the canvas."),
    failed: tr("导出失败，请重试。", "Export failed. Please retry."),
    cancelled: tr("导出已取消。", "Export cancelled."),
  }[latest.state] : "";
  const exportLabel = format === "reconstruction-bundle" ? tr("导出重建包", "Export reconstruction ZIP")
    : format === "package" ? tr("导出结构化包", "Export structured package")
    : format === "audio" ? tr("导出对白音频", "Export dialogue audio") : tr("导出白模视频", "Export whitebox video");
  return <form className={props.bundleOnly ? "ref-bundle-export" : "stage-program-export"} data-testid={props.bundleOnly ? "stage-reference-bundle-export" : "stage-program-export-panel"}
    aria-label={tr("导出预演", "Export previs")} noValidate onSubmit={event => { event.preventDefault(); void exportVideo(); }}>
    {!props.bundleOnly && <><header><strong>{tr("导出预演", "Export previs")}</strong>
      <button type="button" hidden={format==="glb"} disabled={locked || !total} data-testid="stage-program-export-full"
        onClick={() => { setStart("0"); setEnd(secondsText(total, fps)); setMessage(""); }}>{tr("全片", "Full program")}</button>
    </header>
    <label className="stage-program-export-format"><span>{tr("内容", "Content")}</span>
      <select value={format} disabled={locked} data-testid="stage-program-export-format" onChange={event => { setFormat(event.target.value as typeof format); setMessage(""); }}>
        <option value="video">{tr("白模视频 · MP4", "Whitebox video · MP4")}</option>
        <option value="audio">{tr("对白音频 · WAV", "Dialogue audio · WAV")}</option>
        {props.onSaveGlb && <option value="glb">{tr("三维模型 · GLB","3D model · GLB")}</option>}
        <option value="reconstruction-bundle">{tr("重建包 · ZIP", "Reconstruction bundle · ZIP")}</option>
        <option value="package">{tr("结构化生成包", "Structured generation package")}</option>
      </select>
    </label></>}
    {format==="glb" && props.onSaveGlb ? <SceneGlbExportControl key={scene.sceneId} language={language} disabled={busy||props.glbDisabled} onSave={props.onSaveGlb}/> : <>
    {!props.bundleOnly && <>{props.onFrameRateChange && <FrameRateControl value={fps} language={language} disabled={locked} output
      testId="stage-program-export-fps" onChange={props.onFrameRateChange} />}
    <div className="stage-program-export-range">
      <label><span>{tr("开始", "Start")}</span><input type="number" data-testid="stage-program-export-start"
        aria-label={tr("导出开始秒数", "Export start seconds")} min={0} max={total / fps} step="any"
        value={start} disabled={locked || !total} onChange={event => { setStart(event.target.value); setMessage(""); }} /><span>s</span></label>
      <label><span>{tr("结束", "End")}</span><input type="number" data-testid="stage-program-export-end"
        aria-label={tr("导出结束秒数", "Export end seconds")} min={0} max={total / fps} step="any"
        value={end} disabled={locked || !total} onChange={event => { setEnd(event.target.value); setMessage(""); }} /><span>s</span></label>
    </div>
    <div className="stage-program-export-summary">
      <span>{tr("导出时长", "Export duration")} · {range ? `${((range.endFrame - range.startFrame) / fps).toFixed(2)} s` : "—"}</span>
      <span>{scene.exportSettings.width} × {scene.exportSettings.height} · {fps} fps</span>
    </div>
    </>}
    {!total ? <p>{tr("先添加镜头，再导出成片。", "Add a shot before exporting the program.")}</p> : !range &&
      <p role="alert">{tr(`请选择 0 至 ${secondsText(total, fps)} 秒之间的有效片段。`, `Choose a valid range between 0 and ${secondsText(total, fps)} seconds.`)}</p>}
    <button type="submit" className="btn secondary sm stage-program-export-submit" data-testid="stage-program-export-submit"
      disabled={locked || !range}><Download size={14} aria-hidden="true" />{submitting || running ? tr("正在导出…", "Exporting…") : exportLabel}</button>
    <p className="stage-program-export-help">{format === "reconstruction-bundle"
      ? tr("包含重建视频、渲染首帧及与视频对齐的分段提示词（JSON、SRT）。", "Includes the reconstructed video, its first rendered frame, and timed prompts (JSON and SRT).")
      : format === "package"
      ? tr("包含视频、音频、位姿与锚点；与该场次的上一版本比较生成局部编辑扩展，缺失数据写入清单。", "Includes video, audio, poses and anchors; compares the previous scene revision for local edits. Missing data is listed in the manifest.")
      : format === "audio" ? tr("48 kHz 立体声 WAV，保留静音、音量与空间定位；完成后添加到画布。", "48 kHz stereo WAV with mute, gain and spatial placement; added to the canvas when ready.")
      : tr("完成后添加到画布。视频不含音轨，可另行导出对白音频。", "Added to the canvas when ready. Video is silent; export dialogue audio separately.")}</p>
    {(status || message) && <p role="status" className="stage-program-export-status" title={latest?.state === "failed" ? latest.error : undefined}>{message || status}</p>}
    {running && <div className="stage-program-export-actions"><progress max={1} value={running.progress ?? 0} aria-label={tr("导出进度", "Export progress")} />
      {props.onCancel && <button type="button" onClick={() => void props.onCancel!(running.jobId).catch(error => setMessage(String(error)))}>{tr("取消", "Cancel")}</button>}</div>}
    {latest?.state === "failed" && latest.error && <p role="alert">{latest.error}</p>}
    {latest?.state === "succeeded" && props.onReveal && <button type="button" data-testid="stage-program-export-reveal"
      onClick={() => void props.onReveal!(latest).catch(error => setMessage(String(error)))}>{tr("在文件夹中显示", "Show in folder")}</button>}
    </>}
  </form>;
}
