import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DialogueClip } from "@dx/previs";
import { useAutoSaveFields } from "./use-auto-save-fields";
import "./dialogue-text-popover.css";

export type DialogueTextDraft = {
  sessionId: string; clip: DialogueClip; creating: boolean; anchor: HTMLElement; x: number; y: number;
};

/** A timeline-local editor, portalled to the timeline's own document (including detached windows). */
export function DialogueTextPopover(props: {
  draft: DialogueTextDraft; currentClip?: DialogueClip; language: string;
  onSave(text: string): Promise<boolean>; onClose(): void;
}) {
  const { draft } = props;
  const tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const [error, setError] = useState("");
  const panel = useRef<HTMLFormElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true), composing = useRef(false);
  const fields = useAutoSaveFields(draft.clip.id, props.currentClip?.text ?? draft.clip.text, false, async text => {
    if (!text.trim() && !(props.currentClip ?? draft.clip).audio) {
      if (mounted.current) setError(tr("请填写对白文本。", "Enter dialogue text.")); return false;
    }
    try {
      const saved = await props.onSave(text);
      if (mounted.current) setError(saved ? "" : tr("未保存，请重试。", "Not saved. Please retry."));
      return saved;
    } catch (cause) { if (mounted.current) setError(String(cause)); return false; }
  });
  const close = async () => {
    if (fields.busy) return;
    if ((draft.creating && !fields.value.trim() && !draft.clip.audio) || await fields.flush()) props.onClose();
  };
  const closeRef = useRef(close); closeRef.current = close;
  const owner = draft.anchor.ownerDocument, view = owner.defaultView;
  const [position, setPosition] = useState({ left: draft.x, top: draft.y });
  useLayoutEffect(() => {
    const initial = draft.anchor.getBoundingClientRect();
    const position = () => {
      const bounds = panel.current?.getBoundingClientRect(), anchor = draft.anchor.getBoundingClientRect();
      setPosition({
        left: Math.max(8, Math.min(draft.x + anchor.left - initial.left - 140, (view?.innerWidth ?? 1440) - (bounds?.width ?? 300) - 8)),
        top: Math.max(8, Math.min(draft.y + anchor.top - initial.top - (bounds?.height ?? 220) - 8, (view?.innerHeight ?? 900) - (bounds?.height ?? 220) - 8)),
      });
    };
    position();
    owner.addEventListener("scroll", position, true); view?.addEventListener("resize", position);
    input.current?.focus();
    return () => { owner.removeEventListener("scroll", position, true); view?.removeEventListener("resize", position); };
  }, [draft.sessionId]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (panel.current && !event.composedPath().includes(panel.current)) void closeRef.current(); };
    const leaving = () => { void closeRef.current(); };
    owner.addEventListener("pointerdown", outside, true);
    view?.addEventListener("beforeunload", leaving);
    return () => { owner.removeEventListener("pointerdown", outside, true); view?.removeEventListener("beforeunload", leaving); };
  }, [owner]);
  return createPortal(<form ref={panel} className="stage-dialogue-text-popover" role="dialog"
    aria-label={tr(draft.creating ? "新建对白" : "编辑对白文本", draft.creating ? "New dialogue" : "Edit dialogue text")}
    style={position} onSubmit={event => { event.preventDefault(); void fields.flush(); }}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => {
      event.stopPropagation();
      if (event.key === "Escape" && !fields.busy) { event.preventDefault(); void close(); }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void fields.flush(); }
    }}>
    <header><strong>{tr(draft.creating ? "新建对白" : "编辑对白", draft.creating ? "New dialogue" : "Edit dialogue")}</strong>
      <span>{(draft.clip.startUs / 1e6).toFixed(2)} s · {(draft.clip.durationUs / 1e6).toFixed(2)} s</span></header>
    <textarea ref={input} aria-label={tr("对白文字", "Dialogue text")} rows={3} maxLength={8000} value={fields.value} aria-busy={fields.busy}
      placeholder={tr("输入对白…", "Enter dialogue…")} onChange={event => { fields.change(event.target.value); if (composing.current) fields.pause(); setError(""); }}
      onCompositionStart={() => { composing.current = true; fields.pause(); }} onCompositionEnd={event => { composing.current = false; fields.change(event.currentTarget.value); }}
      onBlur={() => { if (!composing.current) void fields.flush(); }} />
    {error && <p role="alert">{error}</p>}
    <footer><small role="status">{tr(fields.busy ? "保存中…" : "自动保存 · 可撤销", fields.busy ? "Saving…" : "Saves automatically · undo available")}</small>
      <button type="button" disabled={fields.busy} onClick={() => void close()}>{tr("关闭", "Close")}</button></footer>
  </form>, owner.body);
}
