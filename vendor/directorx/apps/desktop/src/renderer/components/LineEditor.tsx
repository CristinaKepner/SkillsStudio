import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowRight, Eraser, MessagesSquare, Mic, Play, Plus, Redo2, TextQuote, Undo2, X } from "lucide-react";
import { clearMarks, DELIVERY_VALUE, parseMarked, retext, serializeMarked, setPause, setReading, type CanvasView, type DeliveryKind, type MarkedText, type NodeView } from "@dx/contracts";
import { addNode, addVoiceOverFor, extractToNode, openLineEditor, runNode, setParam, textToLine, wordsParam } from "../actions";
import { nodeTitle, yuan } from "../format";
import { l10n, t } from "../i18n";
import { useStore } from "../store";
import { erasePause, History, linesOf, longerPause, markable, markedAll, markSelection, shorterPause, typePause, type Snapshot } from "../lineEdit";
import { AudioRow } from "./NodeCard";
import { assetUrl } from "../bridge";
import { guideRules, MarkedLine, occurrences, parseSuggest, readingLabel, useFindings, type Finding, type Soft } from "./ScriptEditor";
import { Hint } from "./NodeInfo";

/**
 * The line editor: one place to write a line and mark how it is said. The
 * words are typed into a real text field, so the caret, selection, input methods and dragging behave as in any
 * text field; the marks are drawn under it, on the same words, the way voice actors mark a script. Select words
 * and a bar appears over them to stress them, soften them, draw them out, run them together, slow them or speed
 * them up, or give their reading; "/" at the caret puts a pause there, "/" again holds it longer, Backspace takes
 * it off. It edits a Line node's text, or a voice-over's or dialogue's own words, and lists every line in the
 * project, with the voice-overs that speak it, to listen to and voice again.
 */

const KINDS: Array<{ kind: DeliveryKind; key: string; cls: string }> = [
  { kind: "stress", key: "b", cls: "s" },
  { kind: "light", key: "l", cls: "l" },
  { kind: "long", key: "e", cls: "h" },
  { kind: "together", key: "j", cls: "tg" },
  { kind: "slow", key: "[", cls: "sl" },
  { kind: "fast", key: "]", cls: "fa" },
];
const VALUES: Partial<Record<DeliveryKind, number[]>> = { slow: [0.65, 0.8, 0.9], fast: [1.15, 1.25, 1.4], long: [1.5, 1.8, 2.5] };
const KEY_LABEL: Record<string, string> = { "[": "[", "]": "]" };
const mod = navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl+";
const keyHint = (k: string) => `${mod}${KEY_LABEL[k] ?? k.toUpperCase()}`;

/** Undo and redo while the editor has the caret: the Edit menu's items come here instead of moving the canvas. */
export const editorCommands: { undo: (() => void) | null; redo: (() => void) | null; at: number } = { undo: null, redo: null, at: 0 };

/** Which text a node's line editor edits, and whether its lines are a dialogue's turns. */
function wordsOf(n: NodeView, view: CanvasView): { param: string; dialogue: boolean } | null {
  const param = wordsParam(n.type);
  if (!param) return null;
  if (n.type === "gen.dialogue") return { param, dialogue: true };
  if (n.type === "gen.tts") return { param, dialogue: false };
  // A Line node is a script when a dialogue speaks it, or when every line it has opens with a speaker.
  const fed = spokenBy(n, view);
  if (fed.some((x) => x.type === "gen.dialogue")) return { param, dialogue: true };
  if (fed.length) return { param, dialogue: false };
  const lines = String(n.params[param] ?? "").split("\n").filter((x) => x.trim());
  return { param, dialogue: lines.length >= 2 && lines.every((x) => /^\s*[^:：\n]{1,24}[:：]/.test(x)) };
}

/** The voice-overs and dialogues that speak a node's words: the ones a Line node is wired into, or the node itself. */
function spokenBy(n: NodeView, view: CanvasView): NodeView[] {
  if (n.type !== "ref.line") return n.type === "gen.tts" || n.type === "gen.dialogue" ? [n] : [];
  const ids = new Set(view.edges.filter((e) => e.source === n.id).map((e) => e.target));
  return view.nodes.filter((x) => ids.has(x.id) && (x.type === "gen.tts" || x.type === "gen.dialogue"));
}

/** Every line in the project: Line nodes, then voice-overs and dialogues with words of their own. */
function allLines(view: CanvasView, current: string): NodeView[] {
  const lines = view.nodes.filter((n) => n.type === "ref.line");
  const own = view.nodes.filter((n) => (n.type === "gen.tts" || n.type === "gen.dialogue") && (String(n.params[wordsParam(n.type)!] ?? "").trim() || n.id === current));
  const at = (n: NodeView) => n.position.y * 10 + n.position.x / 100;
  return [...lines.sort((a, b) => at(a) - at(b)), ...own.sort((a, b) => at(a) - at(b))];
}

// ─── the overlay ───────────────────────────────────────────────────────────────────────────────────────

export function LineEditor() {
  const open = useStore((s) => s.lineEditor);
  const view = useStore((s) => s.view);
  const set = useStore((s) => s.set);
  useStore((s) => s.lang);
  const n = view?.nodes.find((x) => x.id === open?.nodeId);
  // A node deleted (or undone away) while it is open closes the editor; one just made is waited for.
  const seen = useRef<string | null>(null);
  if (n) seen.current = n.id;
  useEffect(() => {
    if (open && view && !n && seen.current === open.nodeId) set({ lineEditor: null });
  }, [open, view, n]);
  if (!open || !view || !n) return null;
  const words = wordsOf(n, view);
  if (!words) return null;
  return (
    <div className="line-editor-scrim" onMouseDown={(e) => e.target === e.currentTarget && set({ lineEditor: null })}>
      <div className="line-editor" role="dialog" aria-label={t("le.title")} onKeyDown={(e) => e.stopPropagation()}>
        <EditorFor key={n.id} n={n} view={view} param={words.param} dialogue={words.dialogue} at={open.at} />
      </div>
    </div>
  );
}

function EditorFor({ n, view, param, dialogue, at }: { n: NodeView; view: CanvasView; param: string; dialogue: boolean; at?: number }) {
  const set = useStore((s) => s.set);
  const committed = String(n.params[param] ?? "");
  const [source, setSource] = useState(committed);
  const history = useRef(new History({ source: committed, start: at ?? parseMarked(committed).text.length, end: at ?? parseMarked(committed).text.length }));
  const [, redraw] = useState(0);
  const surface = useRef<SurfaceHandle>(null);
  const sent = useRef(committed);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composing = useRef(false);
  const latest = useRef(source);
  latest.current = source;

  const commit = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const v = latest.current;
    if (v !== sent.current) {
      sent.current = v;
      void setParam(n.id, param, v);
    }
  }, [n.id, param]);
  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => (composing.current ? schedule() : commit()), 600);
  }, [commit]);
  // Whatever is still pending lands when the editor closes or moves to another line.
  useEffect(() => () => commit(), [commit]);
  // Words changed from outside (the Director, undo on the canvas) while nothing here is pending: take them.
  useEffect(() => {
    if (committed !== sent.current && !timer.current && committed !== latest.current) {
      sent.current = committed;
      history.current.replace(committed);
      setSource(committed);
      redraw((x) => x + 1);
    }
  }, [committed]);

  const edit = useCallback(
    (next: Snapshot, kind: "type" | "mark") => {
      history.current.push(next, kind);
      setSource(next.source);
      latest.current = next.source;
      redraw((x) => x + 1);
      schedule();
    },
    [schedule],
  );
  const step = useCallback(
    (back: boolean) => {
      const snap = back ? history.current.undo() : history.current.redo();
      if (!snap) return;
      setSource(snap.source);
      latest.current = snap.source;
      surface.current?.restore(snap);
      redraw((x) => x + 1);
      schedule();
    },
    [schedule],
  );
  useEffect(() => {
    editorCommands.undo = () => step(true);
    editorCommands.redo = () => step(false);
    return () => {
      editorCommands.undo = null;
      editorCommands.redo = null;
    };
  }, [step]);

  const fed = spokenBy(n, view);
  const guides = (n.type === "ref.line" ? fed : [n]).flatMap((x) => guideRules(x, view));
  const m = useMemo(() => parseMarked(source), [source]);
  const findings = useFindings(n.id, JSON.stringify([committed, guides]));
  const soft: Soft[] = useMemo(() => guides.flatMap((g) => occurrences(m.text, g.write).map(([start, end]) => ({ start, end, read: g.read }))), [m.text, JSON.stringify(guides)]);
  const flags = useMemo(
    () =>
      findings
        .flatMap((f, index) => (f.kind === "phrase" || f.kind === "markup" ? [] : occurrences(m.text, f.text).map(([start, end]) => ({ start, end, index }))))
        .filter((f) => !m.readings.some((r) => f.start < r.end && f.end > r.start)),
    [findings, m],
  );
  const max = n.type === "gen.tts" ? 2000 : 6000;
  const close = () => {
    commit();
    set({ lineEditor: null });
  };
  return (
    <>
      <header className="le-head">
        <span className={`le-kind ${n.type === "ref.line" ? "line" : ""}`}>{n.type === "ref.line" ? <TextQuote /> : n.type === "gen.dialogue" ? <MessagesSquare /> : <Mic />}</span>
        <div className="col grow" style={{ minWidth: 0 }}>
          <span className="le-title">{nodeTitle(n)}</span>
          <span className="le-sub">{n.type === "ref.line" ? t(dialogue ? "le.kindScript" : "le.kindLine") : t("le.kindOwn", { node: l10n({ en: n.type === "gen.dialogue" ? "dialogue" : "voice-over", zh: n.type === "gen.dialogue" ? "对白" : "配音" }) })}</span>
        </div>
        <button className="ib" title={`${t("le.undo")} ${mod}Z`} disabled={!history.current.canUndo} onClick={() => step(true)}>
          <Undo2 />
        </button>
        <button className="ib" title={`${t("le.redo")} ${mod}⇧Z`} disabled={!history.current.canRedo} onClick={() => step(false)}>
          <Redo2 />
        </button>
        <button className="btn primary sm" onClick={close} title="Esc">
          {t("le.done")}
        </button>
      </header>
      <div className="le-body">
        <LineList view={view} current={n.id} onPick={(id) => (commit(), openLineEditor(id))} />
        <main className="le-main">
          <WiredWords n={n} view={view} param={param} />
          <Surface
            ref={surface}
            source={source}
            m={m}
            dialogue={dialogue}
            flags={flags}
            findings={findings}
            soft={soft}
            initial={history.current.current}
            onEdit={edit}
            onComposing={(c) => (composing.current = c)}
            onClose={close}
          />
          <div className="le-foot">
            <span className="le-help">{t("le.help", { pause: "/" })}</span>
            <span className={`le-count ${source.length > max ? "over" : ""}`}>{t("le.count", { n: m.text.length, marks: m.spans.length + m.pauses.length + m.readings.length })}</span>
          </div>
          {source.length > max && <span className="le-warn">{t("le.tooLong", { max })}</span>}
        </main>
        <aside className="le-side">
          <MarksList m={m} source={source} onEdit={(s) => edit({ source: s, ...surface.current!.selection() }, "mark")} onPick={(a, b) => surface.current?.select(a, b)} />
          <SpokenBy n={n} fed={fed} view={view} onMove={(id) => (commit(), openLineEditor(id))} />
        </aside>
      </div>
    </>
  );
}

// ─── the writing surface: a text field over the marks ──────────────────────────────────────────────────

interface SurfaceHandle {
  restore(s: Snapshot): void;
  select(start: number, end: number): void;
  selection(): { start: number; end: number };
}

interface Flag {
  start: number;
  end: number;
  index: number;
}

function Surface({
  ref,
  source,
  m,
  dialogue,
  flags,
  findings,
  soft,
  initial,
  onEdit,
  onComposing,
  onClose,
}: {
  ref: Ref<SurfaceHandle>;
  source: string;
  m: MarkedText;
  dialogue: boolean;
  flags: Flag[];
  findings: Finding[];
  soft: Soft[];
  initial: Snapshot;
  onEdit: (s: Snapshot, kind: "type" | "mark") => void;
  onComposing: (c: boolean) => void;
  onClose: () => void;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState({ start: initial.start, end: initial.end });
  const [focused, setFocused] = useState(true);
  const [dragging, setDragging] = useState(false);
  // The caret was put somewhere (a click, the arrows), not moved by typing: that is when a pause is offered.
  const [placed, setPlaced] = useState(false);
  const [reading, setReadingOpen] = useState<{ start: number; end: number } | null>(null);
  const [comp, setComp] = useState<[number, number] | null>(null);
  const compBase = useRef<{ at: number; len: number } | null>(null);
  const pendingSel = useRef<Snapshot | null>(initial);
  const sourceRef = useRef(source);
  sourceRef.current = source;

  const read = () => {
    const el = ta.current;
    if (!el) return;
    setSel((s) => (s.start === el.selectionStart && s.end === el.selectionEnd ? s : { start: el.selectionStart, end: el.selectionEnd }));
  };
  useImperativeHandle(ref, () => ({
    restore: (s) => {
      pendingSel.current = s;
    },
    select: (start, end) => {
      ta.current?.focus();
      ta.current?.setSelectionRange(start, end);
      setPlaced(true);
      read();
    },
    selection: () => ({ start: ta.current?.selectionStart ?? sel.start, end: ta.current?.selectionEnd ?? sel.end }),
  }));
  // A selection set with the words (undo, redo, opening at a place) is put back once the field has them.
  useLayoutEffect(() => {
    const s = pendingSel.current;
    const el = ta.current;
    if (!s || !el || el.value !== parseMarked(s.source).text) return;
    pendingSel.current = null;
    el.focus();
    el.setSelectionRange(s.start, s.end);
    read();
  });
  // "/" typed through an input method arrives as text, not as a key: it becomes a pause there too.
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    const before = (e: InputEvent) => {
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
        e.preventDefault();
        (e.inputType === "historyUndo" ? editorCommands.undo : editorCommands.redo)?.();
        return;
      }
      if (e.inputType !== "insertText" || (e.data !== "/" && e.data !== "／")) return;
      e.preventDefault();
      pause(el.selectionEnd);
    };
    el.addEventListener("beforeinput", before);
    return () => el.removeEventListener("beforeinput", before);
  });
  useEffect(() => {
    const up = () => {
      setDragging(false);
      read();
    };
    // Any way the selection moves (the mouse, keys, a script, the system) is read back.
    const moved = () => document.activeElement === ta.current && read();
    window.addEventListener("mouseup", up);
    document.addEventListener("selectionchange", moved);
    return () => {
      window.removeEventListener("mouseup", up);
      document.removeEventListener("selectionchange", moved);
    };
  }, []);

  const pause = (at: number) => {
    const r = typePause(sourceRef.current, at, dialogue);
    onEdit({ source: r.source, start: r.gap, end: r.gap }, "mark");
    pendingSel.current = { source: r.source, start: r.gap, end: r.gap };
    setPlaced(true);
  };
  const mark = (next: string) => {
    if (next === sourceRef.current) return;
    onEdit({ source: next, start: sel.start, end: sel.end }, "mark");
  };
  const toggle = (kind: DeliveryKind, value?: number) => mark(markSelection(sourceRef.current, sel.start, sel.end, kind, dialogue, value));

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const el = e.currentTarget;
    const a = el.selectionStart;
    const b = el.selectionEnd;
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === "Escape") {
      e.preventDefault();
      if (reading) setReadingOpen(null);
      else onClose();
      return;
    }
    if (cmd && e.key.toLowerCase() === "z") {
      e.preventDefault();
      editorCommands.at = performance.now();
      (e.shiftKey ? editorCommands.redo : editorCommands.undo)?.();
      return;
    }
    if ((e.key === "/" || e.key === "Tab") && !cmd && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      pause(b);
      return;
    }
    if ((e.key === "Backspace" || e.key === "Delete") && a === b && !cmd && !e.altKey) {
      const next = erasePause(sourceRef.current, a);
      if (next !== null) {
        e.preventDefault();
        onEdit({ source: next, start: a, end: a }, "mark");
        return;
      }
    }
    if (cmd && !e.altKey && !e.shiftKey) {
      const k = KINDS.find((x) => x.key === e.key.toLowerCase());
      if (k && b > a) {
        e.preventDefault();
        toggle(k.kind);
        return;
      }
      if (e.key.toLowerCase() === "p" && b > a) {
        e.preventDefault();
        setReadingOpen({ start: a, end: b });
        return;
      }
      if (e.key === "0" && b > a) {
        e.preventDefault();
        mark(clearMarks(sourceRef.current, a, b));
        return;
      }
    }
    if (e.key.startsWith("Arrow") || e.key === "Home" || e.key === "End") setPlaced(true);
  };

  const pieces = useMemo(() => markable(m.text, sel.start, sel.end, dialogue), [m.text, sel.start, sel.end, dialogue]);
  const range = sel.end > sel.start && pieces.length > 0;
  const caret = sel.end === sel.start;
  const pauseHere = caret ? m.pauses.find((p) => p.at === sel.start) : undefined;
  const flagHere = flags.find((f) => (caret ? sel.start > f.start && sel.start < f.end : sel.start >= f.start && sel.end <= f.end));
  const labels = useMemo(() => (dialogue ? linesOf(m.text, true).filter((l) => l.words > l.start).map((l) => [l.start, l.words] as [number, number]) : []), [m.text, dialogue]);

  // Where the bar or the chip goes: over the selection's first line, or over the caret.
  const [spot, setSpot] = useState<{ x: number; y: number; below: number } | null>(null);
  useLayoutEffect(() => {
    const host = box.current;
    const b = back.current;
    if (!host || !b) return setSpot(null);
    const rects = caret ? caretRects(b, m.text, sel.start) : rangeRects(b, sel.start, sel.end);
    if (!rects.length) return setSpot(null);
    const h = host.getBoundingClientRect();
    const first = rects[0]!;
    const last = rects[rects.length - 1]!;
    setSpot({ x: (caret ? first.left : first.left + Math.min(first.width, 260) / 2) - h.left, y: first.top - h.top, below: last.bottom - h.top });
  }, [sel.start, sel.end, source, caret, comp]);

  // The bar and the chip are kept inside the surface: centred over the words where they fit.
  const bar = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  const [nudge, setNudge] = useState({ bar: 0, chip: 0 });
  useLayoutEffect(() => {
    const host = box.current;
    if (!host || !spot) return;
    const fit = (el: HTMLDivElement | null) => {
      if (!el) return 0;
      const half = el.offsetWidth / 2;
      return Math.min(Math.max(spot.x, half + 6), host.clientWidth - half - 6) - spot.x;
    };
    const next = { bar: fit(bar.current), chip: fit(chip.current) };
    if (next.bar !== nudge.bar || next.chip !== nudge.chip) setNudge(next);
  });
  const showBar = focused && !dragging && !comp && (range || !!reading);
  const showChip = focused && !dragging && !comp && caret && (placed || !!pauseHere) && !reading;
  const valued = range && pieces.length === 1 ? (["slow", "fast", "long"] as DeliveryKind[]).find((k) => m.spans.some((s) => s.kind === k && s.start === pieces[0]![0] && s.end === pieces[0]![1])) : undefined;
  const valueOf = (k: DeliveryKind) => m.spans.find((s) => s.kind === k && s.start === pieces[0]![0] && s.end === pieces[0]![1])?.value ?? DELIVERY_VALUE[k]!.default;
  const finding = flagHere ? findings[flagHere.index] : undefined;

  return (
    <div className="mx-box" ref={box}>
      <div className="mx-surface">
        <div className="mx-text mx-back" ref={back} aria-hidden>
          {backdrop(m, { flags, soft, labels, composing: comp, held: reading })}
        </div>
        <textarea
          ref={ta}
          className="mx-text mx-input"
          value={m.text}
          spellCheck={false}
          autoFocus
          placeholder={t(dialogue ? "le.placeholderScript" : "le.placeholder")}
          onChange={(e) => {
            const el = e.currentTarget;
            const next = retext(sourceRef.current, el.value);
            if (compBase.current) {
              const { at, len } = compBase.current;
              setComp([at, at + Math.max(0, el.value.length - len)]);
            }
            onEdit({ source: next, start: el.selectionStart, end: el.selectionEnd }, "type");
            setPlaced(false);
          }}
          onSelect={read}
          onKeyDown={onKeyDown}
          onKeyUp={read}
          onMouseDown={() => {
            setDragging(true);
            setPlaced(true);
            setReadingOpen(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            // Moving into the bar (a reading being typed) keeps the bar.
            if (!box.current?.contains(e.relatedTarget as Node | null)) setFocused(false);
          }}
          onCompositionStart={(e) => {
            const el = e.currentTarget;
            compBase.current = { at: el.selectionStart, len: el.value.length - (el.selectionEnd - el.selectionStart) };
            onComposing(true);
          }}
          onCompositionEnd={() => {
            compBase.current = null;
            setComp(null);
            onComposing(false);
          }}
        />
        {spot && showBar && (
          <div ref={bar} className={`mx-bar ${spot.y < 64 ? "below" : ""}`} style={{ left: spot.x + nudge.bar, top: spot.y < 64 ? spot.below + 8 : spot.y - 8 }} onMouseDown={(e) => (e.target as HTMLElement).tagName !== "INPUT" && e.preventDefault()}>
            {reading ? (
              <ReadingBox
                words={m.text.slice(reading.start, reading.end)}
                current={m.readings.find((r) => r.start === reading.start && r.end === reading.end)?.read ?? ""}
                onDone={(read) => {
                  if (read !== null) mark(setReading(sourceRef.current, reading.start, reading.end, read || null));
                  setReadingOpen(null);
                  ta.current?.focus();
                }}
              />
            ) : (
              <>
                <div className="mx-row">
                  {KINDS.map(({ kind, key, cls }) => (
                    <button key={kind} className={`k-${cls} ${markedAll(m, pieces, kind) ? "on" : ""}`} title={`${t(`script.tip.${kind}`)} · ${keyHint(key)}`} onClick={() => toggle(kind)}>
                      {t(`script.k.${kind}`)}
                    </button>
                  ))}
                  <span className="sep" />
                  <button title={`${t("script.tip.reading")} · ${keyHint("p")}`} onClick={() => setReadingOpen({ start: sel.start, end: sel.end })}>
                    {t("script.k.reading")}
                  </button>
                  <button title={`${t("script.tip.clear")} · ${keyHint("0")}`} onClick={() => mark(clearMarks(sourceRef.current, sel.start, sel.end))}>
                    <Eraser size={13} />
                  </button>
                </div>
                {valued && (
                  <div className="mx-row values">
                    <span className="tl">{t(valued === "long" ? "script.hold" : "script.pace")}</span>
                    {VALUES[valued]!.map((v) => (
                      <button key={v} className={valueOf(valued) === v ? "on" : ""} onClick={() => toggle(valued, v)}>
                        ×{v}
                      </button>
                    ))}
                  </div>
                )}
                {finding && <Suggestions finding={finding} onPick={(write, readAs) => mark(readSuggestion(sourceRef.current, m.text, flagHere!, write, readAs))} />}
              </>
            )}
          </div>
        )}
        {spot && showChip && (
          <div ref={chip} className="mx-chip" style={{ left: spot.x + nudge.chip, top: spot.y - 6 }} onMouseDown={(e) => e.preventDefault()}>
            {pauseHere ? (
              <>
                <span className="tl">{t("script.pauseOf", { s: pauseHere.seconds })}</span>
                <button title={t("le.shorter")} disabled={shorterPause(pauseHere.seconds) === null} onClick={() => mark(setPause(sourceRef.current, sel.start, shorterPause(pauseHere.seconds)))}>
                  −
                </button>
                <button title={t("le.longer")} onClick={() => mark(setPause(sourceRef.current, sel.start, longerPause(pauseHere.seconds)))}>
                  +
                </button>
                <button title={`${t("script.removePause")} · ⌫`} onClick={() => mark(setPause(sourceRef.current, sel.start, null))}>
                  <X size={12} />
                </button>
              </>
            ) : (
              <button className="add" title={t("le.pauseTip")} onClick={() => pause(sel.start)}>
                <span className="pz-glyph">/</span>
                {t("le.addPause")}
                <kbd>/</kbd>
              </button>
            )}
            {finding && <Suggestions finding={finding} onPick={(write, readAs) => mark(readSuggestion(sourceRef.current, m.text, flagHere!, write, readAs))} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** A suggested reading put on the words it names, inside the flagged words at the caret. */
function readSuggestion(source: string, text: string, f: Flag, write: string, read: string): string {
  const off = text.slice(f.start, f.end).indexOf(write);
  const start = f.start + Math.max(0, off);
  return setReading(source, start, start + (off >= 0 ? write.length : f.end - f.start), read);
}

function Suggestions({ finding, onPick }: { finding: Finding; onPick: (write: string, read: string) => void }) {
  const options = finding.suggest.map(parseSuggest).filter((x): x is { write: string; read: string } => !!x && x.read !== "…");
  if (!options.length) return null;
  return (
    <div className="mx-row suggest">
      <span className="tl" title={l10n(finding.note)}>
        {t("le.mayMisread")}
      </span>
      {options.map((o) => (
        <button key={`${o.write}|${o.read}`} onClick={() => onPick(o.write, o.read)}>
          {o.write} · {readingLabel(o.read)}
        </button>
      ))}
    </div>
  );
}

function ReadingBox({ words, current, onDone }: { words: string; current: string; onDone: (read: string | null) => void }) {
  const [v, setV] = useState(current);
  const shown = v.trim() ? readingLabel(v.trim()) : "";
  return (
    <div className="mx-row reading">
      <span className="mc-words">{words}</span>
      <input
        className="input mono"
        autoFocus
        value={v}
        placeholder={t("script.readingPlaceholder")}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          // The key is spent here: the caret goes back to the line, which must not get the Enter as well.
          if (e.key === "Enter" || e.key === "Escape") e.preventDefault();
          if (e.key === "Enter") onDone(v.trim());
          if (e.key === "Escape") onDone(null);
        }}
      />
      {shown && <span className="shown">{shown}</span>}
      <button className="btn primary sm" onClick={() => onDone(v.trim())}>
        {t("script.apply")}
      </button>
      {current && (
        <button className="btn ghost sm" onClick={() => onDone("")}>
          {t("script.removeReading")}
        </button>
      )}
    </div>
  );
}

// ─── the marks, drawn under the words ──────────────────────────────────────────────────────────────────

/**
 * The words with their marks, laid out exactly as the text field above lays them out: nothing here takes room
 * (no weight, size or spacing changes); every mark is colour, a tint, or drawn outside the letters, above or
 * below them. Stressed characters carry a dot under them, light ones are grey, a held syllable has an arrow
 * under it, words run together sit on an arc, slower and faster stretches are tinted with their pace above,
 * pauses are slashes above the gap, readings sit above their words (a guide's fainter), words a voice may
 * misread have a wavy line.
 */
function backdrop(
  m: MarkedText,
  d: { flags: Flag[]; soft: Soft[]; labels: Array<[number, number]>; composing: [number, number] | null; held: { start: number; end: number } | null },
): ReactNode[] {
  const text = m.text;
  const n = text.length;
  const cuts = new Set<number>([0, n]);
  const holds = new Set<number>();
  for (const s of m.spans) {
    cuts.add(s.start);
    cuts.add(s.end);
    if (s.kind === "long") {
      // The held syllable: the span's last character (a whole surrogate pair).
      const last = s.end - 1 > s.start && /[\uDC00-\uDFFF]/.test(text[s.end - 1]!) ? s.end - 2 : s.end - 1;
      cuts.add(last);
      holds.add(last);
    }
  }
  const readings = [...m.readings.map((r) => ({ ...r, soft: false })), ...d.soft.filter((r) => !m.readings.some((x) => r.start < x.end && r.end > x.start)).map((r) => ({ ...r, soft: true }))];
  for (const r of readings) cuts.add(r.start), cuts.add(r.end);
  for (const p of m.pauses) cuts.add(p.at);
  for (const f of d.flags) cuts.add(f.start), cuts.add(f.end);
  for (const [a, b] of d.labels) cuts.add(a), cuts.add(b);
  if (d.composing) cuts.add(d.composing[0]), cuts.add(Math.min(n, d.composing[1]));
  if (d.held) cuts.add(d.held.start), cuts.add(d.held.end);
  const at = [...cuts].filter((x) => x >= 0 && x <= n).sort((a, b) => a - b);
  const pauses = new Map(m.pauses.map((p) => [p.at, p.seconds]));
  const tags = new Map(m.spans.filter((s) => s.kind === "slow" || s.kind === "fast").map((s) => [s.start, s]));

  const segment = (a: number, b: number): ReactNode => {
    const cls = ["mk"];
    for (const s of m.spans) {
      if (s.start > a || s.end < b || s.kind === "long") continue;
      const c = s.kind === "stress" ? "s" : s.kind === "light" ? "l" : s.kind === "together" ? "tg" : s.kind === "slow" ? "sl" : "fa";
      cls.push(c);
      if ((c === "tg" || c === "sl" || c === "fa") && s.start === a) cls.push(`${c}0`);
      if ((c === "tg" || c === "sl" || c === "fa") && s.end === b) cls.push(`${c}1`);
    }
    if (holds.has(a)) cls.push("hd");
    if (d.flags.some((f) => f.start <= a && b <= f.end)) cls.push("flag");
    if (d.labels.some(([x, y]) => x <= a && b <= y)) cls.push("who");
    if (d.composing && d.composing[0] <= a && b <= d.composing[1]) cls.push("ime");
    if (d.held && d.held.start <= a && b <= d.held.end) cls.push("held");
    const words = text.slice(a, b);
    // A dot under each stressed character: one box per character, so each dot sits under its own.
    const body = cls.includes("s") ? Array.from(words).map((ch, i) => (ch === "\n" || /\s/.test(ch) ? ch : <i key={i}>{ch}</i>)) : words;
    return (
      <span key={`s${a}`} className={cls.join(" ")}>
        {body}
      </span>
    );
  };
  const markers = (x: number): ReactNode[] => {
    const out: ReactNode[] = [];
    const p = pauses.get(x);
    if (p !== undefined) out.push(<span key={`p${x}`} className={`pz ${p >= 1.5 ? "p3" : p >= 0.8 ? "p2" : ""}`} data-s={`${p}s`} />);
    const tag = tags.get(x);
    if (tag) {
      const v = tag.value ?? DELIVERY_VALUE[tag.kind]!.default;
      out.push(<span key={`t${x}`} className={`pt ${tag.kind === "slow" ? "sl" : "fa"}`} data-t={`${t(tag.kind === "slow" ? "script.tagSlow" : "script.tagFast")} ×${v}`} />);
    }
    return out;
  };

  const out: ReactNode[] = [];
  let i = 0;
  while (i < at.length - 1) {
    const a = at[i]!;
    out.push(...markers(a));
    const r = readings.find((x) => x.start === a);
    if (r) {
      const kids: ReactNode[] = [];
      let j = i;
      while (j < at.length - 1 && at[j]! < r.end) {
        if (j > i) kids.push(...markers(at[j]!));
        kids.push(segment(at[j]!, at[j + 1]!));
        j++;
      }
      out.push(
        <span key={`r${a}`} className={`rd ${r.soft ? "soft" : ""}`} data-r={readingLabel(r.read)}>
          {kids}
        </span>,
      );
      i = j;
      continue;
    }
    out.push(segment(a, at[i + 1]!));
    i++;
  }
  out.push(...markers(n));
  // A last empty line still takes its height, as it does in the field.
  if (!n || text.endsWith("\n")) out.push(<span key="pad" className="pad">{"​"}</span>);
  return out;
}

/** The text node and offset in the drawn words for a written offset (a boundary goes to the next node). */
function locate(root: HTMLElement, x: number): { node: Text; offset: number } | null {
  const nodes: Text[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) if (!node.parentElement?.classList.contains("pad")) nodes.push(node as Text);
  let left = x;
  for (let i = 0; i < nodes.length; i++) {
    const len = nodes[i]!.data.length;
    if (left < len || (left === len && i === nodes.length - 1)) return { node: nodes[i]!, offset: left };
    left -= len;
  }
  return null;
}

function rangeRects(root: HTMLElement, a: number, b: number): DOMRect[] {
  const s = locate(root, a);
  const e = locate(root, b);
  if (!s || !e) return [];
  const r = document.createRange();
  r.setStart(s.node, s.offset);
  r.setEnd(e.node, e.offset);
  return [...r.getClientRects()].filter((x) => x.width > 0.5);
}

/** The caret's place: the right edge of the character before it, or the left edge of the one after. */
function caretRects(root: HTMLElement, text: string, at: number): DOMRect[] {
  const before = at > 0 && text[at - 1] !== "\n" ? rangeRects(root, at - 1, at).at(-1) : undefined;
  if (before) return [new DOMRect(before.right, before.top, 0, before.height)];
  const after = at < text.length && text[at] !== "\n" ? rangeRects(root, at, at + 1)[0] : undefined;
  return after ? [new DOMRect(after.left, after.top, 0, after.height)] : [];
}

// ─── around the surface ────────────────────────────────────────────────────────────────────────────────

function LineList({ view, current, onPick }: { view: CanvasView; current: string; onPick: (id: string) => void }) {
  const lines = allLines(view, current);
  return (
    <nav className="le-list">
      <span className="label">{t("le.lines")}</span>
      {lines.map((x) => {
        const param = wordsParam(x.type)!;
        const m = parseMarked(String(x.params[param] ?? ""));
        const marks = m.spans.length + m.pauses.length + m.readings.length;
        return (
          <button key={x.id} className={`le-item ${x.id === current ? "on" : ""}`} onClick={() => x.id !== current && onPick(x.id)}>
            <span className="ic">{x.type === "ref.line" ? <TextQuote /> : x.type === "gen.dialogue" ? <MessagesSquare /> : <Mic />}</span>
            <span className="col grow" style={{ minWidth: 0 }}>
              <span className="nm">{nodeTitle(x)}</span>
              <span className="pv">{m.text.replace(/\s+/g, " ").trim().slice(0, 40) || t("script.empty")}</span>
            </span>
            {marks > 0 && <span className="ct">{marks}</span>}
          </button>
        );
      })}
      <button
        className="btn ghost sm le-new"
        onClick={() =>
          void (async () => {
            const last = view.nodes.filter((x) => x.type === "ref.line").sort((a, b) => b.position.y - a.position.y)[0];
            const id = await addNode("ref.line", last ? { x: last.position.x, y: last.position.y + 190 } : { x: 80, y: 80 });
            if (id) onPick(id);
          })()
        }
      >
        <Plus />
        {t("le.newLine")}
      </button>
    </nav>
  );
}

/** Words spoken with these: the Line nodes and Text wired into a voice-over or dialogue, said before its own. */
function WiredWords({ n, view, param }: { n: NodeView; view: CanvasView; param: string }) {
  if (n.type === "ref.line") return null;
  const wired = view.edges.filter((e) => e.target === n.id && e.targetPort === param).map((e) => view.nodes.find((x) => x.id === e.source)).filter((x): x is NodeView => !!x);
  if (!wired.length) return null;
  return (
    <div className="le-wired">
      <span className="label">{t("le.saidFirst")}</span>
      {wired.map((w) =>
        w.type === "ref.line" ? (
          <button key={w.id} className="le-ref" onClick={() => openLineEditor(w.id)}>
            <TextQuote size={13} />
            {nodeTitle(w)}
            <ArrowRight size={12} />
          </button>
        ) : (
          <span key={w.id} className="le-ref plain">
            {nodeTitle(w)} · {t("le.plainText")}
            {w.type === "asset.text" && (
              <button className="btn ghost sm" onClick={() => void textToLine(w.id).then((id) => id && openLineEditor(id))}>
                {t("le.makeLine")}
              </button>
            )}
          </span>
        ),
      )}
    </div>
  );
}

const KIND_ORDER: DeliveryKind[] = ["stress", "light", "long", "together", "slow", "fast"];

/** Every mark on the line, in the order it comes: click one to select its words; change or take it off here. */
function MarksList({ m, source, onEdit, onPick }: { m: MarkedText; source: string; onEdit: (next: string) => void; onPick: (a: number, b: number) => void }) {
  type Row = { at: number; key: string; node: ReactNode };
  const rows: Row[] = [];
  const quote = (a: number, b: number) => `“${m.text.slice(a, b).replace(/\n/g, " ")}”`;
  for (const s of [...m.spans].sort((a, b) => a.start - b.start || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))) {
    const range = DELIVERY_VALUE[s.kind];
    const v = s.value ?? range?.default;
    rows.push({
      at: s.start,
      key: `${s.kind}${s.start}`,
      node: (
        <>
          <span className={`mk-kind k-${KINDS.find((k) => k.kind === s.kind)!.cls}`}>{t(`script.k.${s.kind}`)}</span>
          <button className="mk-words" onClick={() => onPick(s.start, s.end)}>
            {quote(s.start, s.end)}
          </button>
          {range && v !== undefined && <span className="mk-val">×{v}</span>}
          <button className="x" title={t("le.remove")} onClick={() => onEdit(markSpanOff(source, s))}>
            <X size={11} />
          </button>
        </>
      ),
    });
  }
  for (const p of m.pauses)
    rows.push({
      at: p.at,
      key: `p${p.at}`,
      node: (
        <>
          <span className="mk-kind k-pz">{t("script.pause")}</span>
          <button className="mk-words" onClick={() => onPick(p.at, p.at)}>
            {p.at > 0 ? t("le.after", { words: (p.at > 6 ? "…" : "") + m.text.slice(Math.max(0, p.at - 6), p.at).replace(/\n/g, " ") }) : t("le.atStart")}
          </button>
          <span className="mk-val">{p.seconds}s</span>
          <span className="mk-steps">
            <button disabled={shorterPause(p.seconds) === null} onClick={() => onEdit(setPause(source, p.at, shorterPause(p.seconds)))}>
              −
            </button>
            <button onClick={() => onEdit(setPause(source, p.at, longerPause(p.seconds)))}>+</button>
          </span>
          <button className="x" title={t("le.remove")} onClick={() => onEdit(setPause(source, p.at, null))}>
            <X size={11} />
          </button>
        </>
      ),
    });
  for (const r of m.readings)
    rows.push({
      at: r.start,
      key: `r${r.start}`,
      node: (
        <>
          <span className="mk-kind k-rd">{t("script.k.reading")}</span>
          <button className="mk-words" onClick={() => onPick(r.start, r.end)}>
            {quote(r.start, r.end)}
          </button>
          <span className="mk-val rd">{readingLabel(r.read)}</span>
          <button className="x" title={t("le.remove")} onClick={() => onEdit(setReading(source, r.start, r.end, null))}>
            <X size={11} />
          </button>
        </>
      ),
    });
  rows.sort((a, b) => a.at - b.at);
  return (
    <section className="le-marks">
      <span className="label">
        {t("le.marks")} · {rows.length}
      </span>
      {rows.length ? (
        rows.map((r) => (
          <div key={r.key} className="le-mark">
            {r.node}
          </div>
        ))
      ) : (
        <span className="help">{t("le.noMarks")}</span>
      )}
      <Legend />
    </section>
  );
}

/** Takes one span off exactly (its words keep any other mark). */
function markSpanOff(source: string, s: { kind: DeliveryKind; start: number; end: number }): string {
  const m = parseMarked(source);
  return serializeMarked({ ...m, spans: m.spans.filter((x) => !(x.kind === s.kind && x.start === s.start && x.end === s.end)) });
}

function Legend() {
  return (
    <div className="le-legend">
      <span>
        <b className="mk s">
          <i>重</i>
        </b>
        {t("script.k.stress")}
      </span>
      <span>
        <b className="mk l">轻</b>
        {t("script.k.light")}
      </span>
      <span>
        <b className="mk hd">拖</b>
        {t("script.k.long")}
      </span>
      <span>
        <b className="mk tg tg0 tg1">连读</b>
        {t("script.k.together")}
      </span>
      <span>
        <b className="mk sl sl0 sl1">慢</b>
        {t("script.k.slow")}
      </span>
      <span>
        <b className="mk fa fa0 fa1">快</b>
        {t("script.k.fast")}
      </span>
      <span>
        <b className="mk">
          停<span className="pz" data-s="" />顿
        </b>
        {t("script.pause")}
      </span>
    </div>
  );
}

/** The voice-overs and dialogues that speak these words: listen to their take, voice them again. */
function SpokenBy({ n, fed, view, onMove }: { n: NodeView; fed: NodeView[]; view: CanvasView; onMove: (id: string) => void }) {
  const param = wordsParam(n.type)!;
  const portFree = n.type !== "ref.line" && !view.edges.some((e) => e.target === n.id && e.targetPort === param);
  return (
    <section className="le-spoken">
      <span className="label">{t("le.spokenBy")}</span>
      {!fed.length && (
        <>
          <span className="help">{t("le.notWired")}</span>
          <button className="btn secondary sm" onClick={() => void addVoiceOverFor(n.id)}>
            <Plus />
            {t("le.addVoiceOver")}
          </button>
        </>
      )}
      {fed.map((x) => {
        const take = x.takes.find((tk) => tk.assetHash === x.output?.assetHash);
        const a = x.output ? view.assets[x.output.assetHash] : null;
        const busy = x.status === "running" || x.status === "queued";
        return (
          <div key={x.id} className="le-voice">
            <div className="row" style={{ gap: 6 }}>
              <span className="nm grow">{nodeTitle(x)}</span>
              <span className={`chip ${x.status === "ready" ? "ok" : busy ? "agent" : x.status === "failed" ? "warn" : "idle"}`}>{t(`state.${x.status}`) || x.status}</span>
            </div>
            {x.output && <AudioRow url={assetUrl(x.output.assetHash)} durationUs={a?.durationUs ?? null} />}
            {take?.note && <span className="meta take-note">{l10n(take.note)}</span>}
            <div className="row" style={{ gap: 6 }}>
              <button className="btn primary sm" disabled={busy || x.status === "blocked"} onClick={() => void runNode(x.id, x.status === "ready")}>
                <Play />
                {x.status === "ready" ? t("node.newTake") : t("node.run")}
              </button>
              {x.price && !busy && <span className="meta">{yuan(x.price.estimate)}</span>}
            </div>
          </div>
        );
      })}
      {portFree && String(n.params[param] ?? "").trim() && (
        <button className="btn ghost sm" title={t("le.moveTip")} onClick={() => void extractToNode(n.id, "words").then((id) => id && onMove(id))}>
          <TextQuote />
          {t("le.move")}
        </button>
      )}
    </section>
  );
}

// ─── in the inspector ──────────────────────────────────────────────────────────────────────────────────

/**
 * A node's words in the inspector: drawn with their marks, opened in the line editor with a click (at the
 * character clicked). Wired lines are listed first, as they are said first; a voice-over's own words can move
 * into a Line node, to be shared and marked on their own.
 */
export function LineField({ n, view, label, help }: { n: NodeView; view: CanvasView; label: string; help?: string }) {
  const param = wordsParam(n.type)!;
  const own = String(n.params[param] ?? "");
  const wired = n.type === "ref.line" ? [] : view.edges.filter((e) => e.target === n.id && e.targetPort === param).map((e) => view.nodes.find((x) => x.id === e.source)).filter((x): x is NodeView => !!x);
  const fed = n.type === "ref.line" ? spokenBy(n, view) : [];
  const portFree = n.type !== "ref.line" && !wired.length;
  const at = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    openLineEditor(n.id, el ? Number(el.dataset["i"]) : undefined);
  };
  return (
    <div className="field line-field" data-param={param}>
      <div className="fh">
        <span className="fn">{label}</span>
        <Hint text={help} />
        <button className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={() => openLineEditor(n.id)}>
          <TextQuote />
          {t("le.open")}
        </button>
      </div>
      {wired.map((w) => (
        <div key={w.id} className="wired-line">
          <span className="label">{w.type === "ref.line" ? nodeTitle(w) : `${nodeTitle(w)} · ${t("le.plainText")}`}</span>
          {w.type === "ref.line" ? (
            <button className="line-box" onClick={() => openLineEditor(w.id)}>
              <MarkedLine source={String(w.params["text"] ?? "")} />
            </button>
          ) : (
            <div className="line-box plain">
              {String(w.params["text"] ?? "").slice(0, 300)}
              {w.type === "asset.text" && (
                <button className="btn ghost sm" onClick={() => void textToLine(w.id)}>
                  {t("le.makeLine")}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {(own.trim() || !wired.length) && (
        <button className="line-box" onClick={at} data-testid="open-line-editor">
          {own.trim() ? <MarkedLine source={own} /> : <span className="muted">{t(n.type === "gen.dialogue" ? "le.placeholderScript" : "le.placeholder")}</span>}
        </button>
      )}
      {fed.length > 0 && <span className="help">{t("le.spokenIn", { list: fed.map((x) => nodeTitle(x)).join("、") })}</span>}
      {portFree && own.trim() && (
        <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} title={t("le.moveTip")} onClick={() => void extractToNode(n.id, "words")}>
          <TextQuote />
          {t("le.move")}
        </button>
      )}
    </div>
  );
}
