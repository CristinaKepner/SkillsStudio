import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Check, ChevronRight, Play, Plus, Speech, Timer, Trash2, Unlink, X } from "lucide-react";
import { DEFAULT_VOICE_ID, getNodeDef, isList, portAccepts, TYPE_INFO, type CanvasView, type NodeDef, type NodeView, type ParamDef } from "@dx/contracts";
import { adoptTake, cancelRun, extractToNode, importGrants, moveWire, removeEdges, removeNodes, rename, runNode, setParam } from "../actions";
import { assetUrl, dx } from "../bridge";
import { blockedLine, nodeTitle, PROVIDER_NAME, seconds, stepFor, trackTitle, yuan } from "../format";
import { l10n, t } from "../i18n";
import { useStore } from "../store";
import { loadVoices, useVoices, voiceName, wiredVoiceName } from "../voices";
import { FREE_NODES } from "./NodeCard";
import { LineField } from "./LineEditor";
import { larger, takeSet } from "./MediaViewer";
import { NumberBox } from "./NumberBox";
import { Hint, Tip } from "./NodeInfo";
import { ReadingWords } from "./ScriptEditor";
import { SegmentedControl } from "./SegmentedControl";
import type { StageDocument } from "@dx/previs";

/**
 * The selected node: its settings as a form generated from the node definition, its inputs, its takes. While the
 * panel slides shut it keeps showing the node it showed, even one just deleted.
 */
export function Inspector({ id }: { id: string }) {
  const found = useStore((s) => s.view?.nodes.find((x) => x.id === id));
  const view = useStore((s) => s.view);
  useStore((s) => s.lang);
  const last = useRef(found);
  if (found) last.current = found;
  const n = found ?? last.current;
  if (!n || !view) return null;
  return (
    <aside className="side" data-inspector={n.id}>
      <InspectorFor key={n.id} n={n} view={view} />
    </aside>
  );
}

function InspectorFor({ n, view }: { n: NodeView; view: CanvasView }) {
  const def = getNodeDef(n.type)!;
  const set = useStore((s) => s.set);
  const wired = view.edges.filter((e) => e.target === n.id).length;
  return (
    <div className="insp-body">
      <div className="head">
        <div className="col grow">
          <TitleInput n={n} />
          {nodeTitle(n) !== l10n(def.title) && <span className="s">{l10n(def.title)}</span>}
        </div>
        <Tip text={t("insp.delete")}>
          <button className="ib danger" aria-label={t("insp.delete")} onClick={() => void removeNodes([n.id])}>
            <Trash2 />
          </button>
        </Tip>
        <button className="ib" title="Close" onClick={() => set({ panel: null })}>
          <X />
        </button>
      </div>
      <div className="scroll">
        {n.previsSource && <PrevisOrigin n={n} view={view} />}
        <SettingsTab n={n} def={def} view={view} />
        {def.inputs.length > 0 && (
          <details className="insp-fold">
            <summary>{`${t("insp.inputs")} · ${wired}`}</summary>
            <InputsTab n={n} def={def} view={view} />
          </details>
        )}
        {def.exec === "api" && (
          <details className="insp-fold">
            <summary>{`${t("insp.takes")} · ${n.takes.length}`}</summary>
            <TakesTab n={n} view={view} />
          </details>
        )}
      </div>
      {def.exec === "api" && <PriceFoot n={n} view={view} />}
    </div>
  );
}

function PrevisOrigin({ n, view }: { n: NodeView; view: CanvasView }) {
  const origin = n.previsSource!;
  const stage = view.nodes.find((node) => node.id === origin.nodeId);
  const scene = (stage?.params["document"] as StageDocument | undefined)?.scenes.find((item) => item.sceneId === origin.sceneId);
  return <div className="stage-origin" data-testid="previs-origin">
    <span>{l10n({ zh: "白模来源", en: "Whitebox source" })}: {scene?.name ?? origin.sceneId} · r{origin.revision}</span>
    {scene && <button className="btn secondary sm" onClick={() => useStore.getState().set({ selected: origin.nodeId, stageFocus: { nodeId: origin.nodeId, sceneId: origin.sceneId, regionId: null, objectIds: [] } })}>{l10n({ zh: "打开来源场次", en: "Open source scene" })}</button>}
    <details><summary>{l10n({ zh: "来源记录", en: "Provenance" })}</summary><dl><dt>Scene</dt><dd>{origin.sceneId}</dd><dt>Revision</dt><dd>{origin.revision}</dd><dt>Branch</dt><dd>{origin.branchId}</dd><dt>Head</dt><dd>{origin.head}</dd><dt>Job</dt><dd>{origin.jobId}</dd></dl></details>
  </div>;
}

function TitleInput({ n }: { n: NodeView }) {
  const [v, setV] = useState(nodeTitle(n));
  useEffect(() => setV(nodeTitle(n)), [n.title]);
  const commit = () => {
    const next = v.trim();
    if (next && next !== nodeTitle(n)) void rename(n.id, next);
    else setV(nodeTitle(n));
  };
  return <input className="t" value={v} aria-label={t("insp.title")} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

// ─── settings ──────────────────────────────────────────────────────────────────────────────────────────

function SettingsTab({ n, def, view }: { n: NodeView; def: NodeDef; view: CanvasView }) {
  const media = n.type === "asset.image" ? "image" : n.type === "asset.video" ? "video" : n.type === "asset.audio" ? "audio" : null;
  // A Length node's slider range is edited with its seconds, not as settings of its own.
  const params = def.params.filter((p) => p.type !== "columns" && p.type !== "rows" && !(n.type === "ref.duration" && (p.name === "from" || p.name === "to")));
  const onNode = params.filter((p) => p.shown === "node");
  const advanced = params.filter((p) => p.shown === "inspector");
  const open = useStore((s) => s.moreOpen);
  const set = useStore((s) => s.set);
  return (
    <>
      {media && <MediaField n={n} kind={media} view={view} />}
      {n.type === "asset.table" && <TableEditor n={n} />}
      {n.type === "ref.reading" && <ReadingWords n={n} view={view} />}
      {onNode.map((p) => (
        <ParamField key={p.name} n={n} p={p} view={view} />
      ))}
      {advanced.length > 0 && (
        <div className={`more ${open ? "open" : ""}`}>
          <button className="more-toggle" aria-expanded={open} onClick={() => set({ moreOpen: !open })}>
            <ChevronRight className="chev" />
            {t("insp.more")}
            <span className="count">{advanced.length}</span>
          </button>
          {open && (
            <div className="more-body">
              {advanced.map((p) => (
                <ParamField key={p.name} n={n} p={p} view={view} />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function MediaField({ n, kind, view }: { n: NodeView; kind: "image" | "video" | "audio"; view: CanvasView }) {
  const a = n.output ? view.assets[n.output.assetHash] : null;
  // A viewer with its Source wired shows that node's output on the canvas; its own file waits here.
  const producer = n.viewing ? view.nodes.find((x) => x.id === n.viewing!.nodeId) : null;
  const pick = async () => {
    const grants = await dx().files.pick(kind);
    if (grants.length) await importGrants(grants.slice(0, 1), n.position, n.id);
  };
  return (
    <div className="field">
      {producer && <span className="help" style={{ fontSize: 12, color: "var(--text-3)", lineHeight: 1.5 }}>{t("insp.viewing", { name: nodeTitle(producer) })}</span>}
      {n.output && kind !== "audio" && (
        <div className="preview contain" style={{ height: 180 }}>
          {kind === "image" ? (
            <img className="zoom" src={assetUrl(n.output.assetHash)} alt="" onClick={larger(nodeTitle(n), [{ hash: n.output.assetHash, label: "" }])} />
          ) : (
            <video src={assetUrl(n.output.assetHash)} controls preload="metadata" />
          )}
        </div>
      )}
      {n.output && kind === "audio" && <audio src={assetUrl(n.output.assetHash)} controls style={{ width: "100%" }} />}
      {a && (
        <span className="meta">
          {a.name ? `${a.name} · ` : ""}
          {a.width ? `${a.width} × ${a.height} · ` : ""}
          {a.durationUs ? `${seconds(a.durationUs)} · ` : ""}
          {(a.sizeBytes / 1024 / 1024).toFixed(1)} MB · {a.hash.slice(7, 19)}
        </span>
      )}
      <button className="btn secondary" onClick={() => void pick()}>
        {n.output ? t("insp.replace") : t("insp.choose")}
      </button>
    </div>
  );
}

function TableEditor({ n }: { n: NodeView }) {
  const cols = (n.params["columns"] as string[]) ?? [];
  const rows = (n.params["rows"] as string[][]) ?? [];
  const setCell = (r: number, c: number, v: string) => {
    const next = rows.map((row) => cols.map((_, j) => row[j] ?? ""));
    if (next[r]![c] === v) return;
    next[r]![c] = v;
    void setParam(n.id, "rows", next);
  };
  const setCol = (c: number, v: string) => {
    if (cols[c] === v || !v.trim()) return;
    void setParam(n.id, "columns", cols.map((x, j) => (j === c ? v.trim() : x)));
  };
  return (
    <div className="field">
      <table className="table-edit">
        <thead>
          <tr>
            {cols.map((c, j) => (
              <th key={`${j}:${c}`}>
                <input defaultValue={c} onBlur={(e) => setCol(j, e.target.value)} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((_, j) => (
                <td key={`${j}:${r[j] ?? ""}`}>
                  <input defaultValue={r[j] ?? ""} onBlur={(e) => setCell(i, j, e.target.value)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button className="btn secondary sm" disabled={rows.length >= 64} onClick={() => void setParam(n.id, "rows", [...rows, cols.map(() => "")])}>
          <Plus />
          {t("insp.addRow")}
        </button>
        <button
          className="btn secondary sm"
          disabled={cols.length >= 12}
          onClick={() =>
            void (async () => {
              await setParam(n.id, "columns", [...cols, `${cols.length + 1}`]);
              await setParam(n.id, "rows", rows.map((r) => [...cols.map((_, j) => r[j] ?? ""), ""]));
            })()
          }
        >
          <Plus />
          {t("insp.addColumn")}
        </button>
      </div>
    </div>
  );
}

/**
 * A node wired into the input of the same name is the one used (a voice: a Voice node, a voice design or a
 * recording; a length: a Length node): the field names it instead of offering a setting that would not count.
 */
function wiredFor(n: NodeView, p: ParamDef, view: CanvasView, voices: Array<{ id: string; name: string; createdAt: number }>): { text: string; help: string } | null {
  const lengthPort = p.name === "duration" && getNodeDef(n.type)?.inputs.some((x) => x.name === "duration" && x.type === "Duration");
  if (p.type !== "voice" && !lengthPort) return null;
  const e = view.edges.find((x) => x.target === n.id && x.targetPort === p.name);
  const src = e ? view.nodes.find((x) => x.id === e.source) : undefined;
  if (!src) return null;
  if (lengthPort) return { text: t("insp.length.wired", { s: Number(src.params["seconds"] ?? 0), name: nodeTitle(src) }), help: t("insp.length.wiredHelp") };
  return { text: t("insp.voice.wired", { name: wiredVoiceName(src, view, voices) }), help: t("insp.voice.wiredHelp") };
}

/** Words to be spoken: the line editor's field, in place of a text box. */
const WORDS = new Set(["gen.tts:line", "gen.dialogue:script", "ref.line:text"]);

/** One parameter, by its definition: text, long text, a choice, a number, a boolean or a seed. */
function ParamField({ n, p, view }: { n: NodeView; p: ParamDef; view: CanvasView }) {
  const hasKey = useStore((s) => !!s.app?.keys.mosi);
  // Names for a wired Voice node's library voice.
  const vs = useVoices(hasKey && p.type === "voice");
  if (WORDS.has(`${n.type}:${p.name}`)) return <LineField n={n} view={view} label={l10n(p.label)} help={n.type === "ref.line" ? l10n(p.help) : undefined} />;
  // A Length node's seconds carry the slider's range with them; the range is set there.
  if (n.type === "ref.duration" && p.name === "seconds") return <LengthField n={n} p={p} />;
  if (n.type === "ref.duration" && (p.name === "from" || p.name === "to")) return null;
  // A segment's start: after the piece before it on its track, or a time of its own.
  if (n.type === "edit.clip" && p.name === "start") return <StartField n={n} p={p} />;
  const value = n.params[p.name] ?? p.default;
  const wired = wiredFor(n, p, view, vs.voices);
  // A voice or a length several nodes share is its own node: one click moves this one out, wired back in.
  const port = getNodeDef(n.type)?.inputs.find((x) => x.name === p.name);
  const extract = !wired && port && n.type !== "ref.timbre" && (p.type === "voice" || (p.name === "duration" && port.type === "Duration" && Number(value) > 0));
  return (
    <div className="field" data-param={p.name}>
      <div className="fh">
        <span className="fn">{l10n(p.label)}</span>
        <Hint text={wired ? wired.help : l10n(p.help)} />
        {extract && (
          <Tip text={t(p.type === "voice" ? "insp.toVoiceTip" : "insp.toLengthTip")} side="left">
            <button className="btn ghost xs extract" onClick={() => void extractToNode(n.id, p.type === "voice" ? (p.name as "voice" | "voice_a" | "voice_b") : "duration")}>
              {p.type === "voice" ? <Speech /> : <Timer />}
              {t(p.type === "voice" ? "insp.toVoice" : "insp.toLength")}
            </button>
          </Tip>
        )}
      </div>
      {wired ? <div className="wired-value">{wired.text}</div> : <Control n={n} p={p} value={value} />}
    </div>
  );
}

function Control({ n, p, value }: { n: NodeView; p: ParamDef; value: unknown }) {
  const commit = (v: unknown) => {
    if (JSON.stringify(v) !== JSON.stringify(value)) void setParam(n.id, p.name, v);
  };
  const view = useStore((s) => s.view);
  const span = view ? segmentRange(view, n, p.name, value) : undefined;
  switch (p.type) {
    case "text":
      return <TextInput value={String(value ?? "")} max={p.maxLength} onCommit={commit} />;
    case "longtext":
      return <LongText value={String(value ?? "")} max={p.maxLength} onCommit={commit} />;
    case "enum": {
      const opts = p.options ?? [];
      const short = opts.length <= 4 && opts.every((o) => l10n(o.label).length <= 14);
      if (short)
        return (
          <SegmentedControl label={l10n(p.label)} value={String(value)} options={opts.map((o) => ({ value: o.value, label: l10n(o.label) }))} onChange={commit} />
        );
      return (
        <select className="select" value={String(value)} onChange={(e) => commit(e.target.value)}>
          {opts.map((o) => (
            <option key={o.value} value={o.value}>
              {l10n(o.label)}
            </option>
          ))}
        </select>
      );
    }
    case "number":
    case "int":
      return <Slider p={p} value={Number(value)} onCommit={commit} range={span} />;
    case "bool":
      return (
        <SegmentedControl
          label={l10n(p.label)}
          value={value ? "on" : "off"}
          options={[{ value: "on", label: l10n({ en: "On", zh: "开" }) }, { value: "off", label: l10n({ en: "Off", zh: "关" }) }]}
          onChange={(next) => commit(next === "on")}
        />
      );
    case "seed":
      return <SeedInput value={value as number | null} onCommit={commit} />;
    case "voice":
      return <VoicePicker value={String(value ?? "")} onCommit={commit} />;
    case "track":
      return <TrackPicker nodeId={n.id} value={String(value ?? "")} onCommit={commit} />;
    case "result":
      return <ResultView value={value} />;
    default:
      return null;
  }
}

/**
 * The range a segment's number slides across (r44): what the timeline holds now, not everything the setting allows, so a
 * small move is a small change. An old linked segment's order runs over the segments there are; a length, a start or a
 * voice's offset over the segment and its media, with room past it; a start into the media over the media. Any allowed
 * value can still be typed.
 */
function segmentRange(v: CanvasView, n: NodeView, name: string, value: unknown): [number, number] | undefined {
  const tl = v.timeline;
  const now = Number(value) || 0;
  const roomy = (s: number) => Math.max(1, Math.ceil(s * 1.5));
  if (n.type === "edit.segment") {
    const seg = tl.segments.find((x) => x.nodeId === n.id);
    if (!seg) return undefined;
    const length = seg.durationUs / 1e6;
    if (name === "order") return [0, Math.max(1, tl.segments.length)];
    if (name === "length") return [0, roomy(Math.max(length, now, (seg.picture?.durationUs ?? 0) / 1e6))];
    if (name === "voice_at") return [0, Math.max(1, Math.ceil(length * 10) / 10)];
    return undefined;
  }
  if (n.type !== "edit.clip") return undefined;
  const it = tl.items.find((x) => x.id === n.id);
  const media = it?.clip && it.clip.kind !== "image" && it.clip.durationUs ? it.clip.durationUs / 1e6 : null;
  const length = (it?.durationUs ?? 0) / 1e6;
  // A start runs over the cut and a little past it: half a second a step on a minute-long film.
  if (name === "start") return [0, Math.max(10, Math.ceil(Math.max(tl.durationUs / 1e6, now) + 5))];
  if (name === "trim") return [0, Math.max(1, media ?? roomy(now))];
  if (name === "length") return [0, media && !it?.loop ? Math.max(media, now) : roomy(Math.max(length, now, media ?? 0, 4))];
  if (name === "fade_in" || name === "fade_out") return [0, Math.max(0.5, Math.min(10, length))];
  return undefined;
}

/** The track a segment sits on, from the timeline's tracks; left empty, what it plays decides. A still is offered
 *  picture tracks only (on a sound track it would be neither seen nor heard). */
function TrackPicker({ nodeId, value, onCommit }: { nodeId: string; value: string; onCommit: (v: string) => void }) {
  const tracks = useStore((s) => s.view?.timeline.tracks ?? []);
  const still = useStore((s) => s.view?.timeline.items.find((x) => x.id === nodeId)?.clip?.kind === "image");
  // A segment pinned by a default's key (as the Director writes it) shows as that track.
  const named = tracks.find((x) => x.id === value) ?? tracks.find((x) => x.key !== null && x.key === value);
  return (
    <select className="select" value={named?.id ?? ""} onChange={(e) => onCommit(e.target.value)}>
      <option value="">{t("insp.trackAuto")}</option>
      {tracks.filter((x) => !still || x.media === "picture" || x.id === named?.id).map((x) => (
        <option key={x.id} value={x.id}>
          {trackTitle(x)}
        </option>
      ))}
    </select>
  );
}

/** A segment's start: Auto follows the piece before it on its track; a time puts it there. */
function StartField({ n, p }: { n: NodeView; p: ParamDef }) {
  const value = Number(n.params["start"] ?? -1);
  const view = useStore((s) => s.view);
  const placed = view?.timeline.items.find((x) => x.id === n.id);
  const auto = !(value >= 0);
  return (
    <div className="field" data-param="start">
      <div className="fh">
        <span className="fn">{l10n(p.label)}</span>
        <Hint text={l10n(p.help)} />
      </div>
      <div className="row" style={{ gap: 8 }}>
        <div className="seg" style={{ width: 150 }}>
          <button className={auto ? "on" : ""} onClick={() => !auto && void setParam(n.id, "start", -1)}>
            {t("insp.startAuto")}
          </button>
          <button className={auto ? "" : "on"} onClick={() => auto && void setParam(n.id, "start", Math.round((placed?.startUs ?? 0) / 1000) / 1000)}>
            {t("insp.startSet")}
          </button>
        </div>
        {auto && <span className="help">{placed ? t("insp.startAt", { s: (placed.startUs / 1e6).toFixed(1) }) : ""}</span>}
      </div>
      {!auto && view && <Slider p={p} value={value} range={segmentRange(view, n, "start", value)} onCommit={(v) => v !== value && void setParam(n.id, "start", v)} />}
    </div>
  );
}

/** What a run answered (a transcript, a description): read-only, with a copy button. */
function ResultView({ value }: { value: unknown }) {
  const text = typeof (value as { text?: unknown } | null)?.text === "string" ? (value as { text: string }).text : "";
  const [copied, setCopied] = useState(false);
  if (!text) return <span className="help">{t("insp.noResult")}</span>;
  return (
    <div className="result-view">
      <div className="result-box">{text}</div>
      <button
        className="btn ghost sm"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          });
        }}
      >
        {copied ? <Check size={12} /> : null}
        {copied ? t("insp.copied") : t("insp.copy")}
      </button>
    </div>
  );
}

/** The account's voices by name (searchable), the default voice, and any voice id pasted from the library. */
function VoicePicker({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const hasKey = useStore((s) => !!s.app?.keys.mosi);
  const vs = useVoices(hasKey);
  const [q, setQ] = useState("");
  const [paste, setPaste] = useState("");
  const [pasting, setPasting] = useState(false);
  // A key added after a failed load: try again.
  useEffect(() => {
    if (hasKey && vs.status === "failed") loadVoices(true);
  }, [hasKey]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const named = vs.voices.filter((v) => v.name);
    const counts = new Map<string, number>();
    for (const v of named) counts.set(v.name, (counts.get(v.name) ?? 0) + 1);
    return named
      .filter((v) => !needle || v.name.toLowerCase().includes(needle) || v.id.startsWith(needle))
      .slice(0, 300)
      .map((v) => ({ id: v.id, label: (counts.get(v.name) ?? 0) > 1 ? `${v.name} · ${v.id.slice(0, 4)}` : v.name }));
  }, [q, vs.voices]);
  const listed = value === DEFAULT_VOICE_ID || shown.some((v) => v.id === value);
  return (
    <div className="voice-pick">
      {hasKey && vs.status === "ready" && vs.voices.length > 12 && (
        <input className="input" placeholder={t("insp.voice.search", { n: vs.voices.length })} value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <select className="select" value={value || DEFAULT_VOICE_ID} onChange={(e) => onCommit(e.target.value)}>
        <option value={DEFAULT_VOICE_ID}>{t("insp.voice.default")}</option>
        {!listed && value && <option value={value}>{voiceName(value, vs.voices)}</option>}
        {shown.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
      {!hasKey && <span className="help">{t("insp.voice.needsKey")}</span>}
      {hasKey && vs.status === "loading" && <span className="help">{t("insp.voice.loading")}</span>}
      {hasKey && vs.status === "failed" && <span className="help">{t("insp.voice.failed")}</span>}
      {pasting ? (
        <input
          className="input mono"
          autoFocus
          placeholder={t("insp.voice.paste")}
          value={paste}
          spellCheck={false}
          onChange={(e) => setPaste(e.target.value.trim())}
          onBlur={() => !paste && setPasting(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setPasting(false);
            if (e.key === "Enter" && /^[A-Za-z0-9_-]{1,64}$/.test(paste)) {
              onCommit(paste);
              setPaste("");
              setPasting(false);
            }
          }}
        />
      ) : (
        <button className="link-btn" onClick={() => setPasting(true)}>
          {t("insp.pasteId")}
        </button>
      )}
    </div>
  );
}

function TextInput({ value, max, onCommit }: { value: string; max?: number; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input className="input" value={v} maxLength={max} onChange={(e) => setV(e.target.value)} onBlur={() => onCommit(v)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

/** Long text commits on each pause, so one sentence is one undo step, not one per key. */
function LongText({ value, max, onCommit }: { value: string; max?: number; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  const editing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!editing.current) setV(value);
  }, [value]);
  return (
    <textarea
      className="area"
      value={v}
      maxLength={max}
      rows={4}
      onFocus={() => (editing.current = true)}
      onChange={(e) => {
        const next = e.target.value;
        setV(next);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => onCommit(next), 900);
      }}
      onBlur={() => {
        editing.current = false;
        if (timer.current) clearTimeout(timer.current);
        onCommit(v);
      }}
    />
  );
}

/** A number: a slider across its range, and a box to type any valid value. The step follows the range. */
function Slider({ p, value, onCommit, range }: { p: ParamDef; value: number; onCommit: (v: number) => void; range?: [number, number] }) {
  const [v, setV] = useState(value);
  // The value the input last reported: a quick click releases before React re-renders with it.
  const latest = useRef(value);
  const dragging = useRef(false);
  useEffect(() => {
    if (!dragging.current) {
      setV(value);
      latest.current = value;
    }
  }, [value]);
  const lo = range?.[0] ?? p.min ?? 0;
  const hi = range?.[1] ?? p.max ?? 100;
  const step = p.type === "int" ? Math.max(1, Math.round(p.step ?? 1)) : range ? stepFor(hi - lo) : (p.step ?? stepFor(hi - lo));
  const done = () => {
    dragging.current = false;
    onCommit(p.type === "int" ? Math.round(latest.current) : latest.current);
  };
  return (
    <div className="slider">
      <input
        type="range"
        min={lo}
        max={hi}
        step={step}
        value={Math.min(hi, Math.max(lo, v))}
        onPointerDown={() => (dragging.current = true)}
        onChange={(e) => {
          latest.current = Number(e.target.value);
          setV(latest.current);
        }}
        onPointerUp={done}
        onKeyUp={done}
      />
      <NumberBox
        className="val"
        value={v}
        unit={p.unit}
        int={p.type === "int"}
        min={p.min}
        max={p.max}
        label={l10n(p.label)}
        onCommit={(x) => {
          setV(x);
          latest.current = x;
          onCommit(x);
        }}
      />
    </div>
  );
}

/** A Length node's seconds: the slider over the person's range, any length typed, and the range itself. */
function LengthField({ n, p }: { n: NodeView; p: ParamDef }) {
  const def = getNodeDef(n.type)!;
  const num = (k: string) => Number(n.params[k] ?? def.params.find((x) => x.name === k)!.default);
  const from = num("from");
  const to = num("to");
  // A range turned around is put right: the slider always runs from the smaller to the larger.
  const setRange = (a: number, b: number) => {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    if (lo !== from) void setParam(n.id, "from", lo);
    if (hi !== to && hi > lo) void setParam(n.id, "to", hi);
  };
  return (
    <div className="field" data-param="seconds">
      <div className="fh">
        <span className="fn">{l10n(p.label)}</span>
        <Hint text={l10n(p.help)} />
        <span className="note">{t("insp.length.step", { step: stepFor(to - from) })}</span>
      </div>
      <Slider p={p} value={num("seconds")} range={[from, to]} onCommit={(v) => v !== num("seconds") && void setParam(n.id, "seconds", v)} />
      <div className="range-row">
        <span className="help">{t("insp.length.range")}</span>
        <NumberBox value={from} unit="s" min={0} max={3600} label={t("insp.length.from")} onCommit={(v) => setRange(v, to)} />
        <span className="help">–</span>
        <NumberBox value={to} unit="s" min={0.1} max={3600} label={t("insp.length.to")} onCommit={(v) => setRange(from, v)} />
      </div>
    </div>
  );
}

function SeedInput({ value, onCommit }: { value: number | null; onCommit: (v: number | null) => void }) {
  const [v, setV] = useState(value === null ? "" : String(value));
  useEffect(() => setV(value === null ? "" : String(value)), [value]);
  const commit = () => {
    const s = v.trim();
    if (!s) return onCommit(null);
    const x = Number.parseInt(s, 10);
    if (Number.isFinite(x) && x >= 0 && x <= 2_147_483_647) onCommit(x);
    else setV(value === null ? "" : String(value));
  };
  return <input className="input mono" inputMode="numeric" value={v} placeholder={t("insp.random")} onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, ""))} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

// ─── inputs ────────────────────────────────────────────────────────────────────────────────────────────

function InputsTab({ n, def, view }: { n: NodeView; def: NodeDef; view: CanvasView }) {
  return (
    <>
      {def.inputs.map((p) => {
        const wires = view.edges.filter((e) => e.target === n.id && e.targetPort === p.name);
        const required = p.mult === "1" || p.mult === "+";
        const need = required ? t("insp.required") : isList(p.mult) ? t("insp.many") : t("insp.optional");
        return (
          <div className="port-field" key={p.name} data-port={p.name}>
            <div className={`input-row ${wires.length === 0 && required ? "missing" : ""}`}>
              <span className="nm">{l10n(p.label)}</span>
              <Hint text={[need, l10n(TYPE_INFO[p.type].about), l10n(p.note)].filter(Boolean).join("\n")} />
              <span className="grow" />
              {wires.length === 0 && <span className={`in-state ${required ? "warn" : ""}`}>{required ? t("insp.required") : t("insp.notWired")}</span>}
            </div>
            {wires.map((e) => {
              const src = view.nodes.find((x) => x.id === e.source);
              const srcType = src ? getNodeDef(src.type)?.outputs[0]?.type : undefined;
              const others = def.inputs.filter((q) => q.name !== p.name && srcType && portAccepts(q, srcType));
              return (
                <div className="row wire-row" key={e.id}>
                  <span className="src grow" style={{ fontSize: 12 }}>
                    {src ? nodeTitle(src) : "?"}
                  </span>
                  {others.length > 0 && (
                    <select className="select" style={{ width: 110, height: 24, fontSize: 11 }} value="" onChange={(ev) => ev.target.value && void moveWire(e.id, ev.target.value)}>
                      <option value="">{t("insp.moveTo")}</option>
                      {others.map((q) => (
                        <option key={q.name} value={q.name}>
                          {l10n(q.label)}
                        </option>
                      ))}
                    </select>
                  )}
                  <button className="ib" title={t("insp.disconnect")} onClick={() => void removeEdges([e.id])}>
                    <Unlink />
                  </button>
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

// ─── takes ─────────────────────────────────────────────────────────────────────────────────────────────

function TakesTab({ n, view }: { n: NodeView; view: CanvasView }) {
  if (!n.takes.length) return <span className="help">{t("insp.noTakes")}</span>;
  return (
    <>
      {n.takes.map((tk, i) => {
        const on = tk.assetHash === n.output?.assetHash;
        const a = view.assets[tk.assetHash];
        const when = new Date(tk.createdAt);
        return (
          <div className={`take ${on ? "on" : ""}`} key={tk.assetHash + tk.runId}>
            <div className="th">
              {tk.mediaType === "image" ? (
                <img className="zoom" src={assetUrl(tk.assetHash)} alt="" onClick={larger(nodeTitle(n), takeSet(n), n.takes.slice(0, i).filter((x) => x.mediaType === "image").length)} />
              ) : tk.mediaType === "audio" ? (
                <AudioLines />
              ) : (
                <video src={assetUrl(tk.assetHash)} muted preload="metadata" />
              )}
            </div>
            <div className="col grow" style={{ gap: 3 }}>
              <span className="row" style={{ gap: 4 }}>
                <span style={{ fontWeight: 500, fontSize: 12 }}>
                  #{n.takes.length - i} · {l10n(PROVIDER_NAME[tk.provider]) || tk.provider}
                </span>
                <Hint
                  text={t("insp.takeDetails", {
                    model: tk.model,
                    cost: yuan(tk.cost),
                    seed: tk.seed !== null ? ` · seed ${tk.seed}` : "",
                    when: Number.isNaN(when.getTime()) ? "" : when.toLocaleString(),
                  })}
                />
              </span>
              <span className="meta">
                {yuan(tk.cost)}
                {a?.durationUs ? ` · ${seconds(a.durationUs)}` : ""}
              </span>
              {tk.note && <span className="meta take-note">{l10n(tk.note)}</span>}
            </div>
            {on ? (
              <span className="chip ok">
                <Check size={11} />
                {t("insp.current")}
              </span>
            ) : (
              <button className="btn secondary sm" onClick={() => void adoptTake(n.id, tk.assetHash)}>
                {t("insp.useTake")}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

// ─── price ─────────────────────────────────────────────────────────────────────────────────────────────

function PriceFoot({ n, view }: { n: NodeView; view: CanvasView }) {
  const busy = n.status === "running" || n.status === "queued";
  const free = FREE_NODES.has(n.type);
  const held = busy && n.activeJob ? view.runs.find((r) => r.id === n.activeJob!.runId)?.maximum : null;
  return (
    <div className="price-foot">
      <span className="row" style={{ gap: 4 }}>
        <span className="label">{held ? t("node.held") : t("insp.estimate")}</span>
        <Hint text={free ? t("appr.free") : n.status === "ready" ? `${t("insp.upToDate")} ${t("insp.priceHow")}` : t("insp.priceHow")} side="top" />
      </span>
      <div className="row" style={{ alignItems: "baseline" }}>
        <span className="big">{free ? t("node.free") : held ? yuan(held) : n.price ? yuan(n.price.estimate) : "—"}</span>
        {!free && n.price && n.price.maximum.micros !== n.price.estimate.micros && <span className="meta">{t("insp.max", { max: yuan(n.price.maximum) })}</span>}
        <span className="grow" />
        {busy ? (
          <button className="btn ghost" onClick={() => n.activeJob && void cancelRun(n.activeJob.runId)}>
            {t("node.cancel")}
          </button>
        ) : (
          <button className="btn primary" disabled={n.status === "blocked" || (!n.price && !!n.cannotRun)} onClick={() => void runNode(n.id, n.status === "ready")}>
            <Play />
            {n.status === "ready" ? t("node.newTake") : t("node.run")}
          </button>
        )}
      </div>
      {(n.cannotRun || (n.price && n.price.steps > 1 && n.status !== "ready")) && (
        <span className={`how ${n.cannotRun ? "warn" : ""}`}>
          {n.cannotRun ? blockedLine(n.cannotRun, n, view) : l10n({ en: `Includes ${n.price!.steps - 1} node(s) upstream that are not made yet.`, zh: `包含上游 ${n.price!.steps - 1} 个尚未生成的节点。` })}
        </span>
      )}
    </div>
  );
}
