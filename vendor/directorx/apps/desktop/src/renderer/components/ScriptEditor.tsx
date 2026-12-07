import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { DELIVERY_VALUE, isPinyinReading, parseMarked, toneMarks, type CanvasView, type DeliveryKind, type L10n, type NodeView } from "@dx/contracts";
import { setParam } from "../actions";
import { dx } from "../bridge";
import { l10n, t } from "../i18n";

/**
 * Lines drawn with their marks, the way voice actors mark a script, for the
 * node cards and the inspector; the reading guide's word list. The line editor itself is LineEditor.tsx.
 */

/** A place a voice may misread (the core's reading check). */
export interface Finding {
  kind: string;
  text: string;
  suggest: string[];
  note: L10n;
  covered: boolean;
}

/** The reading guides wired into the node: their words, read wherever they appear. */
export function guideRules(n: NodeView, view: CanvasView): Array<{ write: string; read: string; nodeId: string }> {
  return view.edges
    .filter((e) => e.target === n.id && e.targetPort === "reading")
    .flatMap((e) => {
      const g = view.nodes.find((x) => x.id === e.source);
      if (g?.type !== "ref.reading") return [];
      return ((g.params["rules"] as string[][]) ?? []).filter((r) => r[0]?.trim() && r[1]?.trim()).map((r) => ({ write: r[0]!.trim(), read: r[1]!.trim(), nodeId: g.id }));
    });
}

/** How a reading is shown above its words: pinyin with tone marks, other words as they are said. */
export function readingLabel(read: string): string {
  return isPinyinReading(read) ? toneMarks(read) : read;
}

const KINDS: Array<{ kind: DeliveryKind; cls: string }> = [
  { kind: "stress", cls: "s" },
  { kind: "light", cls: "l" },
  { kind: "long", cls: "h" },
  { kind: "together", cls: "tg" },
  { kind: "slow", cls: "sl" },
  { kind: "fast", cls: "fa" },
];

export interface Soft {
  start: number;
  end: number;
  read: string;
}

/**
 * One region drawn with its marks: stressed characters bold with a dot under them, light ones grey, a held syllable
 * followed by a dash, words run together on an arc, slower and faster stretches tinted, pauses as slashes, readings
 * above their words (a guide's readings fainter). `flags` are words a voice may misread.
 */
export function MarkedLine({
  source,
  soft = [],
  flags = [],
  sel,
  compact,
  onFlag,
}: {
  source: string;
  soft?: Soft[];
  flags?: Array<{ start: number; end: number; index: number }>;
  sel?: { start: number; end: number } | null;
  compact?: boolean;
  onFlag?: (index: number, at: number) => void;
}) {
  const m = useMemo(() => parseMarked(source), [source]);
  const n = m.text.length;
  const cls: string[] = Array.from({ length: n }, () => "mk");
  for (const s of m.spans) {
    const c = KINDS.find((k) => k.kind === s.kind)!.cls;
    for (let i = s.start; i < s.end; i++) {
      if (s.kind === "long") continue;
      cls[i] += ` ${c}`;
      if (i === s.start) cls[i] += ` ${c}0`;
      if (i === s.end - 1) cls[i] += ` ${c}1`;
    }
  }
  const holds = new Set(m.spans.filter((s) => s.kind === "long").map((s) => s.end - 1));
  const tags = new Map(m.spans.filter((s) => s.kind === "slow" || s.kind === "fast").map((s) => [s.start, s]));
  const pauses = new Map(m.pauses.map((p) => [p.at, p.seconds]));
  const flagAt = new Map<number, number>();
  for (const f of flags) for (let i = f.start; i < f.end; i++) if (!flagAt.has(i)) flagAt.set(i, f.index);
  if (sel && sel.end > sel.start) for (let i = sel.start; i < sel.end; i++) cls[i] += " sel";
  const readings = new Map<number, { end: number; read: string; soft: boolean }>();
  for (const r of m.readings) readings.set(r.start, { end: r.end, read: r.read, soft: false });
  for (const r of soft) if (![...readings].some(([s, x]) => r.start < x.end && r.end > s)) readings.set(r.start, { end: r.end, read: r.read, soft: true });
  const out: ReactNode[] = [];
  const char = (i: number) => {
    const f = flagAt.get(i);
    return (
      <span key={`c${i}`} data-i={i} className={cls[i] + (f !== undefined ? " flag" : "")} onClick={f !== undefined && onFlag ? () => onFlag(f, i) : undefined}>
        {m.text[i]}
      </span>
    );
  };
  for (let i = 0; i <= n; ) {
    const p = pauses.get(i);
    if (p !== undefined)
      out.push(
        <span key={`p${i}`} className="m-pause" data-gap={i} title={t("script.pauseOf", { s: p })}>
          {p >= 1 ? "///" : p >= 0.5 ? "//" : "/"}
          {!compact && <small>{p}</small>}
        </span>,
      );
    if (i === n) break;
    const tag = tags.get(i);
    if (tag && !compact) {
      const v = tag.value ?? DELIVERY_VALUE[tag.kind]!.default;
      out.push(
        <span key={`t${i}`} className={`m-tag ${tag.kind === "slow" ? "sl" : "fa"}`}>
          {t(tag.kind === "slow" ? "script.tagSlow" : "script.tagFast")}
          {v !== DELIVERY_VALUE[tag.kind]!.default ? ` ×${v}` : ""}
        </span>,
      );
    }
    const r = readings.get(i);
    if (r) {
      const kids: ReactNode[] = [];
      for (let k = i; k < r.end; k++) kids.push(char(k));
      // A tint over the whole reading, the space its pinyin makes included.
      const band = ["sl", "fa"].find((c) => cls.slice(i, r.end).every((x) => x.split(" ").includes(c)));
      out.push(
        <ruby key={`r${i}`} className={`rd ${r.soft ? "soft" : ""} ${band ? `band ${band}` : ""}`}>
          {kids}
          <rt>{readingLabel(r.read)}</rt>
        </ruby>,
      );
      if (holds.has(r.end - 1)) out.push(<span key={`h${i}`} className="m-hold">—</span>);
      i = r.end;
      continue;
    }
    out.push(char(i));
    if (holds.has(i)) out.push(<span key={`h${i}`} className="m-hold">—</span>);
    i++;
  }
  return <span className={`marked ${compact ? "compact" : ""}`}>{out}</span>;
}

/** Where a voice may misread the node's words (the core's reading check), kept up as the words and guides change. */
export function useFindings(nodeId: string, deps: string): Finding[] {
  const [f, setF] = useState<Finding[]>([]);
  useEffect(() => {
    let gone = false;
    const timer = setTimeout(() => {
      dx()
        .core.read({ kind: "reading.check", nodeId })
        .then((r) => !gone && setF(((r as { findings?: Finding[] }).findings ?? []).filter((x) => !x.covered)))
        .catch(() => !gone && setF([]));
    }, 250);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [nodeId, deps]);
  return f;
}

export function occurrences(text: string, word: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (!word) return out;
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) out.push([at, at + word.length]);
  return out;
}

/** The suggested mark "{written|reading}" as its parts. */
export function parseSuggest(s: string): { write: string; read: string } | null {
  const m = s.match(/^\{([^|｜]*)[|｜]([^}]*)\}$/);
  return m ? { write: m[1]!, read: m[2]! } : null;
}

// ─── the reading guide ─────────────────────────────────────────────────────────────────────────────────

/** "重庆 chong2 qing4", "MOSS=莫斯", "GitHub → Git Hub": a word and how it is read, from one line of typing. */
export function parseEntry(s: string): { write: string; read: string } | null {
  const v = s.trim();
  const sep = v.match(/\s*(?:=|→|->|：|:)\s*/);
  if (sep?.index) return { write: v.slice(0, sep.index).trim(), read: v.slice(sep.index + sep[0].length).trim() };
  const sp = v.search(/\s/);
  if (sp > 0) return { write: v.slice(0, sp), read: v.slice(sp).trim() };
  return null;
}

/**
 * A reading guide as a word list: each word with its reading above it, the way a dictionary shows it; one box to
 * add a word and its reading; and the words the lines it is wired into would misread, to add with one click.
 */
export function ReadingWords({ n, view }: { n: NodeView; view: CanvasView }) {
  const rows = ((n.params["rules"] as string[][]) ?? []).map((r) => [String(r[0] ?? "").trim(), String(r[1] ?? "").trim()] as [string, string]).filter(([w, r]) => w && r);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const set = (next: Array<[string, string]>) => void setParam(n.id, "rules", next.length ? next : [["", ""]]);
  const entry = parseEntry(draft);
  const add = () => {
    if (!entry || !entry.write || !entry.read) return;
    set([...rows.filter(([w]) => w !== entry.write), [entry.write, entry.read]]);
    setDraft("");
  };
  const suggestions = useGuideSuggestions(n, view, rows);
  return (
    <div className="field reading-words" data-param="rules">
      <div className="fh">
        <span className="fn">{t("guide.words")}</span>
        <span className="note">{rows.length}</span>
      </div>
      {rows.length > 0 && (
        <div className="word-list">
          {rows.map(([w, r], i) =>
            editing === i ? (
              <WordEdit
                key={`${w}:${r}`}
                value={`${w} ${r}`}
                onDone={(v) => {
                  setEditing(null);
                  const e = v === null ? null : parseEntry(v);
                  if (v === null) return;
                  set(e && e.write && e.read ? rows.map((x, k) => (k === i ? [e.write, e.read] : x)) : rows.filter((_, k) => k !== i));
                }}
              />
            ) : (
              <span key={`${w}:${r}`} className={`word ${isPinyinReading(r) ? "py" : "say"}`} onClick={() => setEditing(i)} title={t("guide.editTip")}>
                {isPinyinReading(r) ? (
                  <ruby>
                    {w}
                    <rt>{toneMarks(r)}</rt>
                  </ruby>
                ) : (
                  <>
                    {w}
                    <span className="say-as">{r}</span>
                  </>
                )}
                <button
                  className="x"
                  aria-label={t("insp.reading.remove")}
                  onClick={(e) => {
                    e.stopPropagation();
                    set(rows.filter((_, k) => k !== i));
                  }}
                >
                  <X size={10} />
                </button>
              </span>
            ),
          )}
        </div>
      )}
      <div className="row" style={{ gap: 6 }}>
        <input className="input" value={draft} placeholder={t("guide.addPlaceholder")} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button className="btn secondary sm" disabled={!entry?.read} onClick={add}>
          <Plus />
          {t("guide.add")}
        </button>
      </div>
      {draft.trim() && <span className="help">{entry?.read ? (isPinyinReading(entry.read) ? t("guide.previewPinyin", { w: entry.write, shown: toneMarks(entry.read) }) : t("guide.previewSay", { w: entry.write, said: entry.read })) : t("guide.addHelp")}</span>}
      {suggestions.length > 0 && (
        <div className="guide-suggest">
          <span className="label">{t("guide.found")}</span>
          <div className="row wrap" style={{ gap: 6 }}>
            {suggestions.map((s) => (
              <button key={`${s.write}|${s.read}`} className="btn ghost sm suggest" title={l10n(s.note)} onClick={() => set([...rows, [s.write, s.read]])}>
                <Plus size={11} />
                {s.write} · {readingLabel(s.read)}
              </button>
            ))}
          </div>
        </div>
      )}
      {rows.length === 0 && !suggestions.length && <span className="help">{t("guide.emptyHelp")}</span>}
    </div>
  );
}

function WordEdit({ value, onDone }: { value: string; onDone: (v: string | null) => void }) {
  const [v, setV] = useState(value);
  return <input className="input word-edit" autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onDone(v)} onKeyDown={(e) => (e.key === "Enter" ? onDone(v) : e.key === "Escape" ? onDone(null) : undefined)} />;
}

/** Readings the voice-overs and dialogues this guide is wired into would want: the reading check's suggestions. */
function useGuideSuggestions(n: NodeView, view: CanvasView, rows: Array<[string, string]>): Array<{ write: string; read: string; note: L10n }> {
  const targets = view.edges.filter((e) => e.source === n.id).map((e) => view.nodes.find((x) => x.id === e.target)).filter((x): x is NodeView => !!x && (x.type === "gen.tts" || x.type === "gen.dialogue"));
  const deps = JSON.stringify([targets.map((x) => [x.id, x.params["line"], x.params["script"]]), rows]);
  const [out, setOut] = useState<Array<{ write: string; read: string; note: L10n }>>([]);
  useEffect(() => {
    let gone = false;
    const timer = setTimeout(() => {
      Promise.all(targets.map((x) => dx().core.read({ kind: "reading.check", nodeId: x.id }).catch(() => null)))
        .then((all) => {
          if (gone) return;
          const have = new Set(rows.map(([w]) => w));
          const seen = new Set<string>();
          const list: Array<{ write: string; read: string; note: L10n }> = [];
          for (const r of all) {
            for (const f of ((r as { findings?: Finding[] } | null)?.findings ?? []).filter((x) => !x.covered && x.kind !== "number" && x.kind !== "phrase" && x.kind !== "markup")) {
              for (const s of f.suggest.map(parseSuggest)) {
                if (!s || s.read === "…" || have.has(s.write) || seen.has(s.write)) continue;
                seen.add(s.write);
                list.push({ ...s, note: f.note });
                break;
              }
            }
          }
          setOut(list.slice(0, 12));
        })
        .catch(() => !gone && setOut([]));
    }, 300);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [deps]);
  return out;
}

/** A reading guide on the canvas: its words with their readings, and whether numbers are written out. */
export function ReadingChips({ n }: { n: NodeView }) {
  const rows = ((n.params["rules"] as string[][]) ?? []).filter((r) => String(r[0] ?? "").trim() && String(r[1] ?? "").trim());
  return (
    <div className="reading-rules">
      {rows.length ? (
        <div className="word-list compact">
          {rows.slice(0, 6).map((r, i) =>
            isPinyinReading(String(r[1])) ? (
              <span key={i} className="word py">
                <ruby>
                  {r[0]}
                  <rt>{toneMarks(String(r[1]))}</rt>
                </ruby>
              </span>
            ) : (
              <span key={i} className="word say">
                {r[0]}
                <span className="say-as">{r[1]}</span>
              </span>
            ),
          )}
        </div>
      ) : (
        <span className="muted">{t("node.reading.empty")}</span>
      )}
      <div className="row">
        {rows.length > 6 && <span className="muted">{t("node.reading.more", { n: rows.length - 6 })}</span>}
        <span className="chip">{n.params["numbers"] === false ? t("node.reading.numbersOff") : t("node.reading.numbersOn")}</span>
      </div>
    </div>
  );
}
