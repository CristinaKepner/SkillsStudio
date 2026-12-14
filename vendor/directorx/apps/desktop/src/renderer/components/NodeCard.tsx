import { memo, useEffect, useRef, useState } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { AudioWaveform, Film, Image as ImageIcon, Mic, Minus, Move, MoveDownLeft, MoveDown, MoveLeft, MoveRight, MoveUp, MoveUpRight, Orbit, PenLine, Play, Plus, ScanText, Sparkles, Speech, Square, AudioLines, Vibrate, Crosshair } from "lucide-react";
import { getNodeDef, parseMarked, type CanvasView, type NodeDef, type NodeView } from "@dx/contracts";
import { assetUrl, dx } from "../bridge";
import { openLineEditor, setParam } from "../actions";
import { elapsed, failureText, nodeTitle, seconds, stepFor, yuan } from "../format";
import { l10n, t } from "../i18n";
import { useStore } from "../store";
import { useVoices, voiceName, voicesUsed } from "../voices";
import { larger, ResizeGrip, takeSet, VIEWER_KIND, ViewerBody, viewerWidth, viewSet } from "./MediaViewer";
import { ClipBody, SegmentBody } from "./Timeline";
import { NumberBox } from "./NumberBox";
import { MarkedLine, ReadingChips } from "./ScriptEditor";
import { useNodeCreation } from "./NodePicker";
import { openStage } from "../previs/actions";
import type { StageDocument } from "@dx/previs";
import "../previs/stage.css";

/** When the canvas opened: the nodes it opens with appear as they are; a node added later arrives (M0, `base`). */
let openedAt = 0;
export const markCanvasOpened = () => (openedAt = performance.now());

/** One content-first card for every type, with its title outside the preview.
 *  One input handle and one output handle (node definitions, "One handle on the canvas"). */
function NodeCardImpl({ id, selected }: NodeProps) {
  const create = useNodeCreation();
  const [arrives] = useState(() => performance.now() - openedAt > 600);
  const n = useStore((s) => s.view?.nodes.find((x) => x.id === id));
  const view = useStore((s) => s.view);
  if (!n || !view) return null;
  const def = getNodeDef(n.type);
  if (!def) return null;
  const busy = n.status === "running" || n.status === "queued";
  // Picture, clip and sound nodes are viewers: as wide as their corner was dragged, their media at its own shape.
  const viewer = !!VIEWER_KIND[n.type];
  const generated = n.type.startsWith("gen.") || n.type.startsWith("an.") || n.type === "ref.voice";
  const cls = ["dxnode", viewer ? "w-viewer" : generated ? "w-generate" : "", selected ? "selected" : "", busy ? "busy" : "", n.status === "failed" ? "failed" : "", arrives ? "arrive" : ""].join(" ");
  const out = def.outputs[0];
  return (
    <div className={cls} data-node-type={n.type} data-status={n.status} style={{ width: viewer ? viewerWidth(n) : widthFor(n.type) }} onDoubleClick={n.type === "scene.program" ? (event) => { event.stopPropagation(); openStage(n.id); } : undefined}>
      {def.inputs.length > 0 && <Handle type="target" position={Position.Left} role="button" tabIndex={0} aria-label={t("canvas.addUpstream")} onClick={(event) => { event.stopPropagation(); create?.({ nodeId: id, direction: "upstream" }); }} onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); create?.({ nodeId: id, direction: "upstream" }); }
      }} />}
      <Title n={n} view={view} />
      <div className="dxnode-card">
        <div className="nbody">
          <Body n={n} def={def} view={view} />
        </div>
      </div>
      {viewer && <ResizeGrip n={n} />}
      {out && <Handle type="source" position={Position.Right} role="button" tabIndex={0} aria-label={t("canvas.addDownstream")} onClick={(event) => { event.stopPropagation(); create?.({ nodeId: id, direction: "downstream" }); }} onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); create?.({ nodeId: id, direction: "downstream" }); }
      }} />}
    </div>
  );
}
export const NodeCard = memo(NodeCardImpl);

/** Stable per-kind widths: the canvas must not reflow when a label or a thumbnail changes size. */
function widthFor(type: string): number {
  if (type === "scene.program") return 280;
  if (type === "asset.text" || type === "asset.table" || type === "ref.line") return 264;
  if (type === "ref.threeview") return 320;
  if (type.startsWith("gen.") || type.startsWith("an.")) return 300;
  if (type === "edit.segment" || type === "edit.clip") return 236;
  return 208;
}

/** The title and one useful media measurement sit outside the content surface. */
function Title({ n, view }: { n: NodeView; view: CanvasView }) {
  // The right side of the title row carries the one piece of metadata worth showing at a glance (LibTV does the same).
  const meta = glanceMeta(n, view);
  return (
    <div className="dxnode-title head" title={t("node.drag")}>
      <span className="dxnode-name title" title={nodeTitle(n)}>{nodeTitle(n)}</span>
      {meta && <span className="dxnode-glance">{meta}</span>}
    </div>
  );
}

function glanceMeta(n: NodeView, view: CanvasView): string {
  const wired = (port: string) => {
    const e = view.edges.find((x) => x.target === n.id && x.targetPort === port);
    return e ? view.nodes.find((x) => x.id === e.source) : null;
  };
  switch (n.type) {
    case "gen.t2v":
    case "gen.i2v": {
      const length = wired("duration");
      const sec = length ? Number(length.params["seconds"] ?? 0) : Number(n.params["duration"] ?? 0);
      return [n.params["resolution"], sec ? `${sec}s` : ""].filter(Boolean).join(" · ");
    }
    case "gen.image":
    case "gen.seedream":
      return [n.params["aspect"], n.params["quality"] ?? n.params["size"]].filter(Boolean).join(" · ");
    case "asset.image":
    case "asset.video":
    case "asset.audio": {
      const a = n.output ? view.assets[n.output.assetHash] : null;
      return a?.durationUs ? seconds(a.durationUs) : a?.width && a.height ? `${a.width} × ${a.height}` : "";
    }
    default:
      return "";
  }
}

function Body({ n, def, view }: { n: NodeView; def: NodeDef; view: CanvasView }) {
  switch (n.type) {
    case "scene.program":
      return <StageCard n={n} />;
    case "asset.text":
      return <InlineText n={n} />;
    case "asset.table":
      return <MiniTable n={n} />;
    case "asset.image":
    case "asset.video":
    case "asset.audio":
      return <ViewerBody n={n} kind={VIEWER_KIND[n.type]!} view={view} />;
    case "ref.threeview":
      return <ThreeView n={n} view={view} />;
    case "ref.reading":
      return <ReadingChips n={n} />;
    case "ref.line":
      return <LineBody n={n} view={view} />;
    case "ref.timbre":
      return <TimbreBody n={n} view={view} />;
    case "ref.duration":
      return <LengthBody n={n} view={view} />;
    case "ctl.lighting":
      return <Lighting n={n} />;
    case "ctl.camera":
      return <Camera n={n} />;
    case "edit.segment":
      return <SegmentBody n={n} view={view} />;
    case "edit.clip":
      return <ClipBody n={n} view={view} />;
    default:
      return <Generate n={n} def={def} view={view} />;
  }
}

function StageCard({ n }: { n: NodeView }) {
  const doc = n.params["document"] as StageDocument | undefined;
  const lang = useStore((s) => s.lang);
  const assets = useStore((s) => s.view?.assets);
  const scenes = doc?.scenes ?? [];
  const shots = scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
  const latest = scenes.flatMap((scene) => scene.exports).at(-1);
  const rendered = scenes.flatMap((scene) => scene.exports).filter((job) => job.state === "succeeded" && job.assetHash && assets?.[job.assetHash]).at(-1);
  const media = rendered?.assetHash ? assets?.[rendered.assetHash]?.mediaType : null;
  return <div className="stage-card" onDoubleClick={(event) => { event.stopPropagation(); openStage(n.id); }} role="button" tabIndex={0} aria-label={lang === "zh" ? "3D 导演台场景卡片" : "3D director scene card"} onKeyDown={(event) => { if (event.key === "Enter") { event.stopPropagation(); openStage(n.id); } }}>
    {media === "image" && rendered?.assetHash ? <img src={assetUrl(rendered.assetHash)} alt={lang === "zh" ? `白模样帧 · 修订 ${rendered.revision}` : `Whitebox frame · revision ${rendered.revision}`} /> : media === "video" && rendered?.assetHash ? <video src={assetUrl(rendered.assetHash)} muted preload="metadata" aria-label={lang === "zh" ? "最近白模视频" : "Latest whitebox video"} /> : <svg viewBox="0 0 240 120" role="img" aria-label={lang === "zh" ? "3D 场景占位图" : "3D scene placeholder"}>
      <path d="M18 89 120 112 220 68 118 41Z" fill="#a9aaa6"/><path d="M18 89V28L118 5V41Z" fill="#c4c4bf"/><path d="M118 5 220 30V68L118 41Z" fill="#dadad5"/>
      <path d="m137 72 28 7 24-11-28-7Z" fill="#eeeee9"/><path d="M139 72v16m47-19v16" stroke="#7f817c" strokeWidth="4"/>
      <circle cx="93" cy="51" r="7" fill="#efefe9"/><path d="M93 61v20m0-15-11 12m11-12 10 9M93 81l-8 18m8-18 10 15" stroke="#efefe9" strokeWidth="7" strokeLinecap="round"/>
    </svg>}
    <div className="stage-card-meta">{scenes.length} {lang === "zh" ? "场次" : "scenes"} · {shots} {lang === "zh" ? "镜头" : "shots"}<span>{latest?.state ?? (lang === "zh" ? "尚未导出" : "No export")}</span></div>
    <button className="btn secondary sm nodrag" onClick={(event) => { event.stopPropagation(); openStage(n.id); }}>{lang === "zh" ? "打开导演台" : "Open 3D director"}</button>
  </div>;
}

/** Resting text is a draggable preview. Double-click or Enter gives the editor exclusive pointer ownership. */
function InlineText({ n }: { n: NodeView }) {
  const committed = String(n.params["text"] ?? "");
  const [value, setValue] = useState(committed);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setValue(committed);
  }, [committed, editing]);
  const commit = (v: string) => {
    if (v !== committed) void setParam(n.id, "text", v);
  };
  if (!editing) return <div className="inline-text-surface">
    <div className="inline-text-preview" role="button" tabIndex={0} aria-label={t("node.editText")} title={t("node.editText")} onDoubleClick={(event) => { event.stopPropagation(); setEditing(true); }} onKeyDown={(event) => {
      if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); setEditing(true); }
    }}>{committed || <span className="muted">{t("node.textPlaceholder")}</span>}</div>
    <button className="ib nodrag inline-text-edit" type="button" aria-label={t("dir.edit")} onClick={(event) => { event.stopPropagation(); setEditing(true); }}><PenLine /></button>
  </div>;
  return (
    <textarea
      className="inline nodrag nowheel"
      aria-label={nodeTitle(n)}
      value={value}
      placeholder={t("node.textPlaceholder")}
      autoFocus
      rows={Math.min(7, Math.max(3, Math.ceil(value.length / 30) + (value.match(/\n/g)?.length ?? 0)))}
      // Text editing owns the pointer. React Flow must not turn a caret drag into a node drag.
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={() => {
        commit(value);
        setEditing(false);
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); setValue(committed); setEditing(false); }
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); }
      }}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}

/** A Line node: its words with their marks; double-click, or Edit, opens the line editor. */
function LineBody({ n, view }: { n: NodeView; view: CanvasView }) {
  const text = String(n.params["text"] ?? "");
  const m = parseMarked(text);
  const marks = m.spans.length + m.pauses.length + m.readings.length;
  const fed = view.edges.filter((e) => e.source === n.id).length;
  return (
    <>
      <div className="line-preview nodrag nowheel" title={t("node.line.open")} onDoubleClick={() => openLineEditor(n.id)}>
        {text.trim() ? <MarkedLine source={text} /> : <span className="muted">{t("node.line.empty")}</span>}
      </div>
      <div className="row" style={{ gap: 6 }}>
        <span className="meta grow">
          {marks ? t("node.line.marks", { n: marks }) : t("node.line.noMarks")}
          {fed ? ` · ${t("node.line.fed", { n: fed })}` : ""}
        </span>
        <button className="btn secondary sm nodrag" onClick={() => openLineEditor(n.id)}>
          <PenLine />
          {t("node.line.edit")}
        </button>
      </div>
    </>
  );
}

/** A Voice node: the library voice by name, who speaks in it, and how many voice-overs use it. */
function TimbreBody({ n, view }: { n: NodeView; view: CanvasView }) {
  const hasKey = useStore((s) => !!s.app?.keys.mosi);
  const voices = useVoices(hasKey && voicesUsed(n, view).length > 0);
  const role = String(n.params["name"] ?? "").trim();
  const fed = view.edges.filter((e) => e.source === n.id).length;
  return (
    <div className="row" style={{ gap: 10, alignItems: "center" }}>
      <span className="glyph voice">
        <Speech />
      </span>
      <div className="col grow" style={{ minWidth: 0, gap: 2 }}>
        <span className="big-name">{voiceName(String(n.params["voice"] ?? ""), voices.voices)}</span>
        <span className="meta">
          {role || t("node.timbre.noRole")}
          {fed ? ` · ${t("node.line.fed", { n: fed })}` : ""}
        </span>
      </div>
    </div>
  );
}

/** A Length node: its seconds, typed in or stepped by the step its slider's range gives. */
function LengthBody({ n, view }: { n: NodeView; view: CanvasView }) {
  const sec = Number(n.params["seconds"] ?? 5);
  const step = stepFor(Number(n.params["to"] ?? 30) - Number(n.params["from"] ?? 0.5));
  const fed = view.edges.filter((e) => e.source === n.id).length;
  const set = (v: number) => void setParam(n.id, "seconds", Math.min(3600, Math.max(0.1, Math.round(v / step) * step)));
  const exact = (v: number) => v !== sec && void setParam(n.id, "seconds", v);
  return (
    <div className="length-body">
      <button className="ib nodrag" aria-label={t("node.length.less", { step })} disabled={sec - step < 0.1} onClick={() => set(sec - step)}>
        <Minus />
      </button>
      <NumberBox className="big" value={sec} unit="s" min={0.1} max={3600} label={t("node.length.type")} onCommit={exact} />
      <button className="ib nodrag" aria-label={t("node.length.more", { step })} disabled={sec + step > 3600} onClick={() => set(sec + step)}>
        <Plus />
      </button>
      <span className="meta grow" style={{ textAlign: "right" }}>
        {fed ? t("node.line.fed", { n: fed }) : t("node.length.unused")}
      </span>
    </div>
  );
}

function MiniTable({ n }: { n: NodeView }) {
  const cols = (n.params["columns"] as string[]) ?? [];
  const rows = ((n.params["rows"] as string[][]) ?? []).slice(0, 4);
  return (
    <table className="mini-table">
      <thead>
        <tr>{cols.map((c, i) => <th key={i}>{c}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{cols.map((_, j) => <td key={j}>{r[j] ?? ""}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

function VideoPreview({ url }: { url: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  return (
    <video
      ref={ref}
      className="nodrag"
      src={url}
      muted
      loop
      playsInline
      preload="metadata"
      onMouseEnter={() => void ref.current?.play().catch(() => undefined)}
      onMouseLeave={() => {
        ref.current?.pause();
      }}
      onDoubleClick={() => {
        if (ref.current) {
          ref.current.muted = false;
          void ref.current.play();
        }
      }}
    />
  );
}

/** A waveform from the decoded audio (peaks cached per URL), with play and the duration. */
const peaksCache = new Map<string, number[]>();
export function AudioRow({ url, durationUs }: { url: string; durationUs: number | null }) {
  const [peaks, setPeaks] = useState<number[] | null>(peaksCache.get(url) ?? null);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (peaksCache.has(url)) return;
    let gone = false;
    (async () => {
      try {
        const buf = await (await fetch(url)).arrayBuffer();
        const ctx = new OfflineAudioContext(1, 1, 44100);
        const audioBuf = await ctx.decodeAudioData(buf);
        const ch = audioBuf.getChannelData(0);
        const n = 44;
        const step = Math.floor(ch.length / n);
        const out: number[] = [];
        for (let i = 0; i < n; i++) {
          let m = 0;
          for (let j = i * step; j < (i + 1) * step; j += 64) m = Math.max(m, Math.abs(ch[j] ?? 0));
          out.push(m);
        }
        const max = Math.max(...out, 0.01);
        const norm = out.map((v) => v / max);
        peaksCache.set(url, norm);
        if (!gone) setPeaks(norm);
      } catch {
        if (!gone) setPeaks([]);
      }
    })();
    return () => {
      gone = true;
    };
  }, [url]);
  return (
    <div className="audio-row">
      <button
        className="round-play nodrag"
        onClick={(e) => {
          // Plays the take; the node isn't selected (that would open the inspector).
          e.stopPropagation();
          if (!audio.current) return;
          if (audio.current.paused) void audio.current.play();
          else audio.current.pause();
        }}
      >
        {playing ? <Square /> : <Play />}
      </button>
      <svg className="wave" viewBox="0 0 176 22" preserveAspectRatio="none">
        {(peaks ?? []).map((v, i) => (
          <line key={i} x1={i * 4 + 2} x2={i * 4 + 2} y1={11 - Math.max(1, v * 10)} y2={11 + Math.max(1, v * 10)} stroke="var(--text-3)" strokeWidth="2" strokeLinecap="round" />
        ))}
      </svg>
      <span className="meta">{seconds(durationUs)}</span>
      <audio ref={audio} src={url} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
    </div>
  );
}

/** The views come from what is wired into front, side and back; a click on one opens the views larger, from it. */
function ThreeView({ n, view }: { n: NodeView; view: CanvasView }) {
  const viewOf = (port: string) => {
    const e = view.edges.find((x) => x.target === n.id && x.targetPort === port);
    const src = e ? view.nodes.find((x) => x.id === e.source) : null;
    return src?.output?.mediaType === "image" ? src.output.assetHash : null;
  };
  const kind = getNodeDef(n.type)?.params.find((p) => p.name === "kind")?.options?.find((o) => o.value === n.params["kind"]);
  const ports = ["front", "side", "back"] as const;
  return (
    <>
      <div className="views">
        {ports.map((v, k) => {
          const h = viewOf(v);
          // Its place among the views that have a picture.
          const at = ports.slice(0, k).filter((p) => viewOf(p)).length;
          return (
            <div className="v" key={v}>
              {h ? (
                <div className="thumb has zoom" data-view={v} onClick={larger(nodeTitle(n), viewSet(n, view), at)}>
                  <img src={assetUrl(h)} alt="" draggable={false} />
                </div>
              ) : (
                <div className="thumb">
                  <Plus />
                </div>
              )}
              <span className="vl">{l10n(getNodeDef(n.type)?.inputs.find((p) => p.name === v)?.label)}</span>
            </div>
          );
        })}
      </div>
      <div className="ref-summary">
        <span>{String(n.params["name"] || l10n(kind?.label))}</span>
        {!!n.params["words"] && <span className="meta">{String(n.params["words"])}</span>}
      </div>
    </>
  );
}

function Lighting({ n }: { n: NodeView }) {
  const dir = Number(n.params["direction"] ?? 300);
  const temp = Number(n.params["temperature"] ?? 4300);
  const a = ((dir - 90) * Math.PI) / 180;
  const def = getNodeDef(n.type)!;
  const opt = (name: string) => l10n(def.params.find((p) => p.name === name)?.options?.find((o) => o.value === n.params[name])?.label);
  return (
    <div className="row" style={{ gap: 10, alignItems: "center" }}>
      <div className="dial">
        <span className="s" />
        <span className="k" style={{ left: 17 + 18 * Math.cos(a), top: 17 + 18 * Math.sin(a) }} />
      </div>
      <div className="ref-summary">
        <span>{opt("key")}</span>
        <span className="meta">{temp} K</span>
      </div>
    </div>
  );
}

const MOVE_ICON: Record<string, typeof Move> = { static: Crosshair, push_in: MoveUpRight, pull_out: MoveDownLeft, pan_left: MoveLeft, pan_right: MoveRight, tilt_up: MoveUp, tilt_down: MoveDown, orbit: Orbit, crane_up: MoveUp, handheld: Vibrate };
function Camera({ n }: { n: NodeView }) {
  const def = getNodeDef(n.type)!;
  const opt = (name: string) => l10n(def.params.find((p) => p.name === name)?.options?.find((o) => o.value === n.params[name])?.label);
  const I = MOVE_ICON[String(n.params["move"])] ?? Move;
  return (
    <div className="row" style={{ gap: 10, alignItems: "center" }}>
      <span className="glyph">
        <I />
      </span>
      <div className="ref-summary">
        <span>{opt("move")}</span>
        <span className="meta">{opt("speed")} · {String(n.params["lens"])} mm</span>
      </div>
    </div>
  );
}

/** Generate and understand nodes show their output; editable parameters live in the inspector. */
const RUNS_ON: Record<string, string> = {
  "gen.image": "MOSS-IMAGE",
  "gen.seedream": "SEEDREAM",
  "gen.i2v": "SEEDANCE",
  "gen.t2v": "SEEDANCE",
  "gen.tts": "MOSS-TTS",
  "gen.dialogue": "MOSS-TTSD",
  "gen.voice": "MOSS",
  "ref.voice": "MOSS",
  "an.transcribe": "MOSS-TRANSCRIBE",
  "an.describe": "MOSS-VL",
};

function resultOf(n: NodeView): string {
  const r = n.params["result"] as { text?: unknown } | null | undefined;
  return typeof r?.text === "string" ? r.text : "";
}

function Generate({ n, def, view }: { n: NodeView; def: NodeDef; view: CanvasView }) {
  const [, tick] = useState(0);
  const busy = n.status === "running" || n.status === "queued";
  useEffect(() => {
    if (!busy) return;
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [busy]);
  const kind = def.preview;
  const url = n.output ? assetUrl(n.output.assetHash) : null;
  const a = n.output ? view.assets[n.output.assetHash] : null;
  const provider = n.type === "gen.dialogue" && n.params["voicing"] === "lines" ? "MOSS-TTS" : (RUNS_ON[n.type] ?? "MOSS");
  const text = kind === "output-text" ? resultOf(n) : "";
  const sound = kind === "output-audio" || kind === "output-voice";
  const height = kind === "output-video" ? 169 : sound ? 90 : kind === "output-text" ? undefined : 169;
  return (
    <>
      {kind === "output-text" && text ? (
        <div className="result-box nodrag nowheel">
          {text}
          {busy && (
            <span className="working nodrag" data-state="working">
              <i />
              {n.status === "queued" ? t("state.queued") : t("node.elapsed", { provider, time: elapsed(n.activeJob?.startedAt) })}
            </span>
          )}
        </div>
      ) : (
        <div className="preview" style={{ height: height ?? 72 }}>
          {url && kind === "output-video" ? (
            <VideoPreview url={url} />
          ) : url && sound ? (
            <div style={{ width: "100%", padding: "0 10px" }}>
              <AudioRow url={url} durationUs={a?.durationUs ?? null} />
            </div>
          ) : url && kind === "output-image" ? (
            <img className="zoom" src={url} alt="" draggable={false} onClick={larger(nodeTitle(n), [{ hash: n.output!.assetHash, label: "" }])} />
          ) : (
            !busy && (
              <>
                {(kind === "output-video" || kind === "output-image") && (
                  <span className="empty-play" aria-hidden="true">
                    <Play />
                  </span>
                )}
                <span className="empty-hint">{t("node.notMade")}</span>
              </>
            )
          )}
          {busy && (
            <span className="working">
              <i />
              {n.status === "queued" ? t("state.queued") : t("node.elapsed", { provider, time: elapsed(n.activeJob?.startedAt) })}
            </span>
          )}
        </div>
      )}
      {kind === "output-text" && (n.runs?.count ?? 0) > 0 && (
        <div className="takes-row">
          <span className="label">{t("node.runs")}</span>
          <span className="grow" />
          <span className="meta">
            {n.runs!.count} · {yuan(n.runs!.spent)}
          </span>
        </div>
      )}
      {n.takes.length > 0 && (
        <div className="takes-row">
          <span className="label">{t("node.takes")}</span>
          {n.takes.slice(0, 5).map((tk, i) =>
            tk.mediaType === "video" ? (
              <video key={tk.assetHash + tk.runId} className={tk.assetHash === n.output?.assetHash ? "on" : ""} src={`${assetUrl(tk.assetHash)}#t=0.5`} muted preload="metadata" />
            ) : tk.mediaType === "audio" ? (
              <span key={tk.assetHash + tk.runId} className={`aud ${tk.assetHash === n.output?.assetHash ? "on" : ""}`}>
                <AudioLines />
              </span>
            ) : (
              <img
                key={tk.assetHash + tk.runId}
                className={`zoom ${tk.assetHash === n.output?.assetHash ? "on" : ""}`}
                src={assetUrl(tk.assetHash)}
                alt=""
                draggable={false}
                // The node's picture takes open larger from this one.
                onClick={larger(nodeTitle(n), takeSet(n), n.takes.slice(0, i).filter((x) => x.mediaType === "image").length)}
              />
            ),
          )}
          <span className="grow" />
          <span className="meta">
            {n.takes.length} · {yuan({ currency: "CNY", micros: n.takes.reduce((s, x) => s + x.cost.micros, 0) })}
          </span>
        </div>
      )}
      {n.status === "failed" && n.lastFailure && <div className="failure-bar failure-line">{failureText(n.lastFailure)}</div>}
    </>
  );
}


/** Free to run: MOSS-Image on OpenMOSS's demo Space, MOSS-VL for a limited time. */
export const FREE_NODES = new Set(["gen.image", "an.describe"]);
