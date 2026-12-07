import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { StageObject } from "@dx/previs";
import { positionKeyTimeBounds } from "./path-key-time";
import { snapTimelineTime } from "./timeline-model";
import "./path-key-popover.css";

const seconds = (timeUs: number) => (timeUs / 1e6).toFixed(6).replace(/\.?0+$/, "") || "0";

/** Transient editor state stays outside the scene; only an explicit Save writes a key. */
export function PathKeyPopover({ hostRef, object, fromUs, fps, language, anchor, onSave, onClose }: {
  hostRef: RefObject<HTMLDivElement | null>; object: StageObject; fromUs: number; fps: number; language: string;
  anchor(): { x: number; y: number } | null;
  onSave(toUs: number): Promise<boolean>; onClose(): void;
}) {
  const popup = useRef<HTMLFormElement>(null), input = useRef<HTMLInputElement>(null);
  const callbacks = useRef({ anchor, onSave, onClose }); callbacks.current = { anchor, onSave, onClose };
  const mounted = useRef(false), saving = useRef(false);
  const [value, setValue] = useState(() => seconds(fromUs));
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const bounds = positionKeyTimeBounds(object, fromUs, fps), zh = language.startsWith("zh");
  useLayoutEffect(() => {
    const element = popup.current, host = hostRef.current;
    if (!element || !host) return;
    const owner = host.ownerDocument, view = owner.defaultView;
    if (!view) return;
    mounted.current = true;
    const previousFocus = owner.activeElement as HTMLElement | null;
    let raf = 0, focused = false;
    const place = () => {
      const point = callbacks.current.anchor();
      if (!point) { callbacks.current.onClose(); return; }
      const size = element.getBoundingClientRect();
      const left = Math.max(8, Math.min(point.x + 16, host.clientWidth - size.width - 8));
      const top = Math.max(8, Math.min(point.y - size.height - 16, host.clientHeight - size.height - 8));
      element.style.left = `${left}px`; element.style.top = `${top}px`; element.style.visibility = "visible";
      if (!focused) { focused = true; input.current?.focus({ preventScroll: true }); input.current?.select(); }
      raf = view.requestAnimationFrame(place);
    };
    const outside = (event: PointerEvent) => {
      // Right-button camera navigation remains available while inspecting a point.
      if (event.button === 0 && !event.composedPath().includes(element)) callbacks.current.onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); callbacks.current.onClose();
    };
    place(); owner.addEventListener("pointerdown", outside, true); owner.addEventListener("keydown", key, true);
    return () => {
      mounted.current = false; view.cancelAnimationFrame(raf);
      owner.removeEventListener("pointerdown", outside, true); owner.removeEventListener("keydown", key, true);
      if (element.contains(owner.activeElement) && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [hostRef, object.id, fromUs]);
  if (!bounds) return null;
  const range = `${seconds(bounds.minUs)} – ${seconds(bounds.maxUs)} s`;
  const save = async () => {
    if (saving.current) return;
    const number = Number(value), requestedUs = Math.round(number * 1e6);
    // Displayed six-decimal seconds represent integer microseconds. Compare after rounding,
    // so binary float noise cannot reject an exact boundary such as 1.033333 seconds.
    const toUs = snapTimelineTime(requestedUs, fps);
    if (!value.trim() || !Number.isFinite(number) || !Number.isSafeInteger(requestedUs)
      || requestedUs < bounds.minUs || requestedUs > bounds.maxUs || toUs < bounds.minUs || toUs > bounds.maxUs) {
      setError(zh ? `请输入 ${range} 范围内的时间` : `Enter a time within ${range}`); return;
    }
    saving.current = true; setPending(true); setError("");
    try {
      const saved = await callbacks.current.onSave(toUs);
      if (!mounted.current) return;
      if (saved) callbacks.current.onClose();
      else setError(zh ? "未能保存，请重新选择定位点后重试" : "Could not save. Select the point again and retry.");
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      saving.current = false; if (mounted.current) setPending(false);
    }
  };
  return <form ref={popup} className="stage-path-key-popover" data-testid="stage-path-key-popover" role="dialog"
    aria-label={zh ? "定位点时间" : "Keypoint time"} noValidate style={{ visibility: "hidden" }}
    onSubmit={event => { event.preventDefault(); void save(); }}
    onPointerDown={event => { if (event.button === 0) event.stopPropagation(); }} onKeyDown={event => event.stopPropagation()}>
    <header><strong>{zh ? "定位点时间" : "Keypoint time"}</strong><button type="button" data-testid="stage-path-key-close"
      aria-label={zh ? "关闭" : "Close"} onClick={() => callbacks.current.onClose()}>×</button></header>
    <label><span>{zh ? "时间" : "Time"}</span><input ref={input} type="number" data-testid="stage-path-key-time"
      min={bounds.minUs / 1e6} max={bounds.maxUs / 1e6} step={Number((1 / fps).toFixed(6))} value={value}
      disabled={pending} aria-invalid={!!error} onChange={event => { setValue(event.target.value); setError(""); }} /><span>s</span></label>
    <small>{range}</small>
    {error && <p role="alert">{error}</p>}
    <button type="submit" data-testid="stage-path-key-save" disabled={pending}>{pending ? (zh ? "保存中…" : "Saving…") : (zh ? "保存" : "Save")}</button>
  </form>;
}
