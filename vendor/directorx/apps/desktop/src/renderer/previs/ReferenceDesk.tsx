import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FileVideo, X } from "lucide-react";
import {
  createReferenceScene,
  type ReferenceSource,
  type SceneDocument,
  type StageMeshData,
} from "@dx/previs";
import type { ReferenceAnalysis, ReferenceProgress } from "../../shared/reference-video";
import { assetUrl, dx, send } from "../bridge";
import { useStore } from "../store";
import { CodexModelPicker } from "../components/CodexModelPicker";
import { ReferenceCompare } from "./ReferenceCompare";
import { ReferenceShotEditor } from "./ReferenceShotEditor";
import { mergeReviewedShots, trimReviewedShot, type ReviewedShot } from "./reference-shot-review";
import { ReferenceDialogueEditor, type ReviewedLine } from "./ReferenceDialogueEditor";
import "./reference-desk.css";

type Tr = (zh: string, en: string) => string;
type Props = {
  bundleExport?: ReactNode;
  nodeId: string;
  scene: SceneDocument;
  meshes?: ReadonlyMap<string, StageMeshData>;
  projectId: string;
  branchId: string;
  open: boolean;
  inlineHost: HTMLElement | null;
  onExpand(): void;
  onShowDirector(): void;
  startUs: number;
  tr: Tr;
  onClose(): void;
  onSeek(us: number): void;
  onAdopt(scene: SceneDocument): Promise<boolean>;
};
type Draft = {
  directorTurnId?: string;
  smartWhiteModel: boolean;
  source: ReferenceSource;
  shots: ReviewedShot[];
  title: string;
  audio?: ReferenceAnalysis["audio"];
  lines: ReviewedLine[];
  dialogueSource: string;
  warnings: string[];
};
function makeDraft(hash: string, name: string, result: ReferenceAnalysis, smartWhiteModel: boolean, tr: Tr): Draft {
  const { width, height, fps, durationUs } = result;
  return {
    smartWhiteModel,
    source: { assetHash: hash, name, width, height, fps, durationUs },
    title: name.replace(/\.[^.]+$/, "").slice(0, 120),
    shots: result.shots.map((shot, index) => ({
      startUs: shot.startUs,
      endUs: shot.endUs,
      included: true,
      thumbnail: shot.thumbnail,
      name: tr("镜头 ", "Shot ") + String(index + 1).padStart(2, "0"),
      framing: shot.framing ?? "wide",
      setting: shot.setting ?? "unspecified",
      color: shot.color,
      movement: shot.motion === "push" ? "push" : shot.motion === "pan" ? "panRight" : "fixed",
      cameraKeys: shot.cameraKeys,
      notes: shot.description ?? "",
      props: shot.props ?? [],
      setObjects: shot.setObjects,
      prompts: shot.prompts,
      actors: shot.people.map((actor, i) => ({
        name:
          shot.peopleSource === "faces"
            ? tr("镜头 ", "Shot ") + (index + 1) + " · " + tr("角色 ", "Actor ") + (i + 1)
            : actor.label || tr("角色 ", "Actor ") + (i + 1),
        x: actor.x,
        y: actor.y,
        height: actor.height,
        posture: actor.posture,
        whiteModel: actor.whiteModel,
      })),
    })),
    audio: result.audio,
    lines: result.dialogue?.lines ?? [],
    dialogueSource: result.dialogue?.source ?? "none",
    warnings: [result.warning, result.dialogue?.warning].filter((value): value is string => !!value),
  };
}

export function ReferenceDesk({
  bundleExport,
  nodeId,
  scene,
  meshes,
  projectId,
  branchId,
  open,
  inlineHost,
  onExpand,
  onShowDirector,
  tr,
  startUs,
  onClose,
  onSeek,
  onAdopt,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    preview = useRef<HTMLVideoElement>(null);
  const [panel, setPanel] = useState<"review" | "compare">(scene.referenceVideo ? "compare" : "review");
  const [section, setSection] = useState<"shots" | "dialogue">("shots");
  const [draft, setDraft] = useState<Draft | null>(null),
    [index, setIndex] = useState(0);
  const [attachAudio, setAttachAudio] = useState(false);
  const [castVision, setCastVision] = useState(false),
    [smartWhiteModel, setSmartWhiteModel] = useState(false),
    [dialogueMode, setDialogueMode] = useState<"auto" | "speech-en" | "speech-zh">("auto");
  const vision = castVision || smartWhiteModel;
  const selectingModel = useStore(s => s.codexSelectionSaving);
  const [progress, setProgress] = useState<ReferenceProgress | null>(null),
    [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false);
  const [error, setError] = useState(""),
    [decodeError, setDecodeError] = useState(false);
  const job = useRef<string | null>(null),
    committing = useRef(false);
  const initialSeek = useRef(0);
  const active = useRef(true);
  const selected = draft?.shots[index];
  const chosen = draft?.shots.filter((s) => s.included) ?? [];
  const cast = [...new Set(chosen.flatMap((s) => s.actors.map((a) => a.name.trim()).filter(Boolean)))];
  const expand = useRef(onExpand);
  expand.current = onExpand;
  useEffect(() => {
    const turnId = draft?.directorTurnId;
    if (!turnId || busy) return;
    const review = { turnId, open() { setPanel("review"); expand.current(); } };
    useStore.getState().set({ referenceReview: review });
    return () => {
      if (useStore.getState().referenceReview === review) useStore.getState().set({ referenceReview: null });
    };
  }, [draft?.directorTurnId, busy]);
  const close = () => {
    if (committing.current) return;
    const id = job.current;
    job.current = null;
    if (id)
      void dx()
        .referenceVideo.cancel(id)
        .catch(() => {});
    setBusy(false);
    setProgress(null);
    onClose();
  };
  useEffect(() => {
    active.current = true;
    const off = dx().referenceVideo.onProgress((p) => {
      if (p.jobId === job.current) setProgress(p);
    });
    return () => {
      active.current = false;
      off();
      if (job.current)
        void dx()
          .referenceVideo.cancel(job.current)
          .catch(() => {});
      job.current = null;
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, [open]);
  function seekFilm(us: number) {
    initialSeek.current = us;
    const media = preview.current;
    if (media && media.readyState >= 1) {
      media.pause();
      media.currentTime = us / 1e6;
    }
  }
  function pickShot(i: number) {
    setIndex(i);
    seekFilm(draft!.shots[i]!.startUs);
  }
  function patchShot(change: Partial<ReviewedShot>, key = index) {
    setDraft(
      (current) =>
        current && { ...current, shots: current.shots.map((s, i) => (i === key ? { ...s, ...change } : s)) },
    );
  }
  function splitShot() {
    if (!selected || !draft || !preview.current) return;
    const at = Math.round(preview.current.currentTime * draft.source.fps) / draft.source.fps;
    const split = Math.round(at * 1e6),
      frame = Math.round(1e6 / draft.source.fps);
    if (split - selected.startUs < frame || selected.endUs - split < frame) {
      setError(
        tr("请先在原片中选中当前镜头内要拆分的时间。", "Choose a time within this shot in the reference video first."),
      );
      return;
    }
    const parts = draft.shots.slice();
    parts.splice(
      index,
      1,
      trimReviewedShot(selected, selected.startUs, split),
      { ...trimReviewedShot(selected, split, selected.endUs), name: selected.name.slice(0, 110) + " B", thumbnail: undefined },
    );
    setDraft({ ...draft, shots: parts });
    setIndex(index + 1);
    setError("");
    seekFilm(split);
  }
  function mergeNext() {
    const next = draft?.shots[index + 1];
    if (!draft || !selected || !next) return;
    const parts = draft.shots.slice();
    parts.splice(index, 2, mergeReviewedShots(selected, next));
    setDraft({ ...draft, shots: parts });
    setError("");
    seekFilm(selected.startUs);
  }
  const run = async () => {
    if (job.current || committing.current) return;
    const id = crypto.randomUUID();
    const currentView = () => {
      const v = useStore.getState().view;
      return job.current === id && active.current && v?.projectId === projectId && v.branchId === branchId
        ? v
        : null;
    };
    job.current = id;
    setBusy(true);
    setError("");
    setProgress(null);
    try {
      const [grant] = await dx().files.pick("video");
      const view = currentView();
      if (!grant || !view) return;
      if (!open && !vision) {
        setPanel("review");
        onExpand();
      }
      const imported = await send(view, "asset.import", { fileGrantId: grant.grantId });
      const asset = imported.value as { assetHash: string; mediaType: string };
      if (!currentView()) return;
      if (asset.mediaType !== "video") throw Error(tr("请选择视频文件", "Choose a video file"));
      if (vision) onShowDirector();
      const result = await dx().referenceVideo.analyze({
        name: grant.name,
        projectId,
        assetHash: asset.assetHash,
        jobId: id,
        vision,
        smartWhiteModel,
        dialogueMode,
        attachAudio,
      });
      if (!currentView()) return;
      if (!result.shots.length) throw Error(tr("没有找到可用镜头", "No usable shots found"));
      setDraft({ ...makeDraft(asset.assetHash, grant.name, result, smartWhiteModel, tr),
        ...(vision ? { directorTurnId: "reference-" + id } : {}) });
      setIndex(0);
      setSection("shots");
      setPanel("review");
      setDecodeError(false);
      seekFilm(0);
    } catch (err) {
      if (currentView()) {
        const cancelled = String(err).includes("reference-analysis-cancelled");
        setError(cancelled ? "" : String(err));
        if (vision && !cancelled && !useStore.getState().turns.some(turn => turn.turnId === "reference-" + id)) {
          setPanel("review"); onExpand();
        }
      }
    } finally {
      if (job.current === id) {
        job.current = null;
        setBusy(false);
        setProgress(null);
      }
    }
  };
  const adopt = async () => {
    if (!draft || !chosen.length || committing.current || busy) return;
    committing.current = true;
    setSaving(true);
    setError("");
    try {
      if (chosen.length > 128)
        throw Error(
          tr(
            "每个场次最多 128 个镜头，请取消勾选部分镜头。",
            "A scene supports up to 128 shots. Deselect shots before creating it.",
          ),
        );
      if (!draft.title.trim() || chosen.some((s) => !s.name.trim() || s.actors.some((a) => !a.name.trim())))
        throw Error(tr("请填写场次、镜头和角色名称。", "Enter a name for the scene, each shot and actor."));
      if (
        draft.lines.some(
          (l) => !l.text.trim() || l.startUs < 0 || l.startUs >= l.endUs || l.endUs > draft.source.durationUs,
        )
      )
        throw Error(tr("请核对对白文字与起止时间。", "Check each dialogue line and its time range."));
      const cues = draft.lines.map((l) => ({
        ...l,
        speaker: l.speaker && cast.includes(l.speaker) ? l.speaker : undefined,
      }));
      const generated = createReferenceScene(draft.source, chosen, draft.title.trim(), cues, draft.audio, { smartWhiteModel: draft.smartWhiteModel });
      if (!(await onAdopt(generated)))
        throw Error(tr("场次未能保存，请重试。", "Could not save the scene. Try again."));
    } catch (err) {
      if (active.current) setError(String(err));
    } finally {
      committing.current = false;
      if (active.current) setSaving(false);
    }
  };
  if (!open && !inlineHost) return null;
  const title = tr("参考视频3D重建", "3D from reference video");
  const importControls = (
    <div className="ref-import">
      <div className="ref-import-options">
        <fieldset>
          <legend>{tr("画面分析", "Picture analysis")}</legend>
          <label className="ref-option">
            <input type="checkbox" checked={vision} disabled={busy}
              onChange={e => { setCastVision(e.target.checked); if (!e.target.checked) setSmartWhiteModel(false); }} />
            {tr("发送关键帧给 Codex 分析人物与场景", "Send keyframes to Codex for cast and setting analysis")}
          </label>
          <label className="ref-option">
            <input type="checkbox" data-testid="stage-reference-smart-tier" checked={smartWhiteModel} disabled={busy}
              onChange={e => setSmartWhiteModel(e.target.checked)} />
            {tr("智能白模（发送关键帧给 Codex，按镜头为角色选档）", "Smart white models (send keyframes to Codex to choose each actor’s tier per shot)")}
          </label>
          {vision && <CodexModelPicker disabled={busy || saving} />}
        </fieldset>
        <fieldset>
          <legend>{tr("对白与声音", "Dialogue and audio")}</legend>
          <label className="ref-source-select">
            {tr("对白来源", "Dialogue source")}
            <select disabled={busy} value={dialogueMode}
              onChange={e => setDialogueMode(e.target.value as typeof dialogueMode)}>
              <option value="auto">{tr("自动读取字幕", "Read subtitles automatically")}</option>
              <option value="speech-en">{tr("本地英语听写", "Local English transcription")}</option>
              <option value="speech-zh">{tr("本地中文听写", "Local Chinese transcription")}</option>
            </select>
          </label>
          {dialogueMode !== "auto" && <small>{tr("首次听写可能需要下载语音模型。", "The first transcription may download a speech model.")}</small>}
          <label className="ref-option">
            <input type="checkbox" checked={attachAudio} disabled={busy} onChange={e => setAttachAudio(e.target.checked)} />
            {tr("将原片同期声附到对白（含背景声）", "Attach film audio to dialogue (includes background sound)")}
          </label>
        </fieldset>
      </div>
      <button type="button" className="ref-primary" data-testid="stage-reference-import"
        disabled={busy || saving || (vision && selectingModel)} onClick={() => void run()}>
        <FileVideo size={16} aria-hidden="true" />{tr("导入并分析视频", "Import and analyze video")}
      </button>
    </div>
  );
  if (!open && inlineHost) {
    return createPortal(
      <div className="ref-inline">
        {scene.referenceVideo && <button className="ref-primary" type="button" onClick={() => { setPanel("compare"); onExpand(); }}>
          {tr("对照原片与3D场景", "Compare video and 3D scene")}
        </button>}
        {draft && <button type="button" onClick={() => { setPanel("review"); onExpand(); }}>
          {tr("继续编辑重建结果", "Continue editing the reconstruction")}
        </button>}
        {busy && vision && <button type="button" onClick={onShowDirector}>{tr("在导演对话中查看进度", "View progress in Director chat")}</button>}
        {draft || scene.referenceVideo
          ? <details className="ref-import-disclosure"><summary>{tr("分析另一个视频", "Analyze another video")}</summary>{importControls}</details>
          : importControls}
        {error && <p role="alert">{error}</p>}
      </div>, inlineHost,
    );
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="ref-desk"
      data-testid="stage-reference-desk"
      aria-label={title}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="ref-desk-header">
        <h2>{title}</h2>
        {scene.referenceVideo && (
          <nav className="ref-mode-switch" aria-label={title}>
            <button type="button" aria-pressed={panel === "compare"} onClick={() => setPanel("compare")}>
              {tr("原片与预演", "Compare film and previs")}
            </button>
            <button type="button" aria-pressed={panel === "review"} onClick={() => setPanel("review")}>
              {tr("分析新参考片", "Stage another film")}
            </button>
          </nav>
        )}
        <button type="button" className="ref-close" aria-label={tr("关闭", "Close")} title={tr("关闭", "Close")} disabled={saving} onClick={close}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="ref-desk-body" key={panel}>
        {panel === "compare" && scene.referenceVideo ? (
          <ReferenceCompare projectId={projectId} branchId={branchId} nodeId={nodeId} scene={scene} meshes={meshes}
            startUs={startUs} tr={tr} onSeek={onSeek} bundleExport={bundleExport} />
        ) : (
          <>
            {draft
              ? <details className="ref-import-disclosure"><summary>{tr("分析另一个视频", "Analyze another video")}</summary>{importControls}</details>
              : importControls}
            {busy && (
              <div className="ref-actions ref-progress" role="status">
                <span>
                  {progress?.phase === "vision"
                    ? tr("分析人物与布景…", "Analyzing cast and setting…")
                    : progress?.phase === "faces"
                      ? tr("识别人物…", "Detecting cast…")
                      : progress?.phase === "dialogue"
                        ? tr("提取对白…", "Extracting dialogue…")
                        : progress?.phase === "audio"
                          ? tr("读取原声…", "Preparing reference audio…")
                          : progress?.phase === "frames"
                            ? tr("读取关键帧…", "Reading keyframes…")
                            : tr("分析参考片…", "Analyzing film…")}
                </span>
                <progress max={1} value={progress?.progress} />
                <button
                  onClick={() => {
                    const id = job.current;
                    job.current = null;
                    if (id)
                      void dx()
                        .referenceVideo.cancel(id)
                        .catch(() => {});
                    setBusy(false);
                    setProgress(null);
                  }}
                >
                  {tr("取消分析", "Cancel analysis")}
                </button>
              </div>
            )}
            {draft && selected && (
              <>
                <div className="ref-review">
                  <div className="ref-film-column">
                    <figure>
                      <figcaption>{draft.source.name}</figcaption>
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        src={assetUrl(draft.source.assetHash)}
                        ref={preview}
                        onError={() => setDecodeError(true)}
                        onLoadedMetadata={() => seekFilm(initialSeek.current)}
                      />
                    </figure>
                    {decodeError && (
                      <small role="alert">
                        {tr(
                          "视频解码失败，可通过下方关键帧审阅镜头。",
                          "Cannot decode this film. Use the shot keyframes below.",
                        )}
                      </small>
                    )}
                    <div className="ref-actions">
                      <button onClick={splitShot} disabled={decodeError}>
                        {tr("在视频当前时间拆分镜头", "Split shot at current video time")}
                      </button>
                      <button
                        onClick={mergeNext}
                        disabled={index + 1 >= draft.shots.length}
                        title={tr(
                          "保留当前镜头的场景与机位设置",
                          "Keep the selected shot’s set and camera settings",
                        )}
                      >
                        {tr("合并下一镜", "Merge next shot")}
                      </button>
                    </div>
                    <div className="ref-list-heading">
                      <h3>{tr("镜头列表", "Shot list")}</h3>
                      <span>{tr("已选", "Selected")} {chosen.length} / {draft.shots.length}</span>
                    </div>
                    <div className="ref-storyboard" aria-label={tr("分镜", "Shots")}>
                      {draft.shots.map((s, i) => (
                        <div key={s.startUs} className={i === index ? "current" : ""}>
                          <input
                            aria-label={tr("采用镜头 ", "Include shot ") + (i + 1)}
                            type="checkbox"
                            checked={s.included}
                            onChange={(e) => patchShot({ included: e.target.checked }, i)}
                          />
                          <button aria-pressed={i === index} title={s.name} onClick={() => pickShot(i)}>
                            {s.thumbnail && <img loading="lazy" alt="" src={s.thumbnail} />}
                            <span>
                              {s.name}
                              <small>
                                {(s.startUs / 1e6).toFixed(2)}–{(s.endUs / 1e6).toFixed(2)} s
                              </small>
                            </span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="ref-review-fields">
                    <nav className="ref-mode-switch ref-review-switch" aria-label={tr("编辑内容", "Review settings")}>
                      <button aria-pressed={section === "shots"} onClick={() => setSection("shots")}>
                        {tr("镜头设置", "Shot settings")}
                      </button>
                      <button aria-pressed={section === "dialogue"} onClick={() => setSection("dialogue")}>
                        {tr("对白", "Dialogue")} ({draft.lines.length})
                      </button>
                    </nav>
                    {section === "shots" ? (
                      <ReferenceShotEditor shot={selected} change={patchShot} smartWhiteModel={draft.smartWhiteModel} tr={tr} />
                    ) : (
                      <ReferenceDialogueEditor
                        lines={draft.lines}
                        setLines={(lines) => setDraft((d) => d && { ...d, lines })}
                        source={draft.dialogueSource}
                        cast={cast}
                        tr={tr}
                        duration={draft.source.durationUs}
                        seek={seekFilm}
                        at={() => Math.round((preview.current?.currentTime ?? 0) * 1e6)}
                      />
                    )}
                  </div>
                </div>
                {draft.warnings.map((warning, i) => (
                  <p role="status" key={i}>
                    {warning}
                  </p>
                ))}

              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      {!(panel === "compare" && scene.referenceVideo) && draft && selected && (
        <footer className="ref-review-footer">
          <label>
            {tr("新场次名称", "New scene name")}
            <input
              maxLength={120}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </label>
          <button className="ref-primary"
            disabled={busy || saving || !chosen.length}
            data-testid="stage-reference-generate"
            onClick={() => void adopt()}
          >
            {tr("创建场次并对照", "Create scene and compare")} ({chosen.length})
          </button>
        </footer>
      )}
    </dialog>,
    document.body,
  );
}
