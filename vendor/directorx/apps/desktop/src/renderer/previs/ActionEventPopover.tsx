import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/** Lives in the timeline's own document, including when it is detached into a second window. */
export function ActionEventPopover({ scrollRef, objectId, eventId, label, onClose, children }: {
  scrollRef: RefObject<HTMLDivElement | null>; objectId: string; eventId: string;
  label: string; onClose: () => void; children: ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  const [position, setPosition] = useState({ left: 8, top: 8, ready: false });
  const owner = scrollRef.current?.ownerDocument;
  useLayoutEffect(() => {
    const element = popup.current, host = scrollRef.current, view = owner?.defaultView;
    if (!element || !host || !owner || !view) return;
    const anchor = [...host.querySelectorAll<HTMLElement>("[data-action-event-id]")].find(item => {
      const group = item.closest<HTMLElement>("[data-object-group], [data-camera-group]");
      return item.dataset.actionEventId === eventId && (group?.dataset.objectGroup === objectId || group?.dataset.cameraGroup === objectId);
    });
    const previousFocus = owner.activeElement as HTMLElement | null;
    const requestClose = () => {
      // Outside pointerdown precedes blur; flush automatic field saves before removing the editor.
      if (element.contains(owner.activeElement)) (owner.activeElement as HTMLElement | null)?.blur();
      close.current();
    };
    const heading = element.querySelector<HTMLElement>(".stage-action-editor-heading");
    type Placement = { left: number; top: number };
    let manual: Placement | null = null;
    let drag: { pointerId: number; x: number; y: number; left: number; top: number;
      original: Placement | null; moved: boolean } | null = null;
    const clamp = (left: number, top: number) => {
      const size = element.getBoundingClientRect();
      return { left: Math.max(8, Math.min(left, view.innerWidth - size.width - 8)),
        top: Math.max(8, Math.min(top, view.innerHeight - size.height - 8)) };
    };
    const place = () => {
      const bounds = (anchor ?? host).getBoundingClientRect(), size = element.getBoundingClientRect();
      const above = bounds.top - size.height - 10;
      const preferredTop = above >= 8 ? above : bounds.bottom + 10;
      const { left, top } = manual ? (manual = clamp(manual.left, manual.top)) : clamp(bounds.left, preferredTop);
      setPosition(old => old.ready && old.left === left && old.top === top ? old : { left, top, ready: true });
    };
    const release = () => {
      const active = drag; drag = null;
      element.classList.remove("dragging");
      if (active && heading?.hasPointerCapture(active.pointerId)) heading.releasePointerCapture(active.pointerId);
      return active;
    };
    const cancel = () => {
      const active = release();
      if (!active) return false;
      manual = active.original; place();
      return true;
    };
    const start = (event: globalThis.PointerEvent) => {
      const target = event.target as Element | null;
      if (!heading || event.button !== 0 || !event.isPrimary || drag ||
        target?.closest("button, input, textarea, select, a, [contenteditable='true']")) return;
      event.preventDefault(); event.stopPropagation();
      const bounds = element.getBoundingClientRect();
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY,
        left: bounds.left, top: bounds.top, original: manual ? { ...manual } : null, moved: false };
      heading.focus({ preventScroll: true }); heading.setPointerCapture(event.pointerId);
      element.classList.add("dragging");
    };
    const move = (event: globalThis.PointerEvent) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 2) return;
      drag.moved = true;
      manual = clamp(drag.left + dx, drag.top + dy); place();
    };
    const finish = (event: globalThis.PointerEvent) => {
      if (drag?.pointerId === event.pointerId) release();
    };
    const keyboardMove = (event: KeyboardEvent) => {
      if (event.target !== heading || drag) return;
      if (event.key === "Home") {
        event.preventDefault(); event.stopPropagation(); manual = null; place(); return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const bounds = element.getBoundingClientRect(), amount = event.shiftKey ? 40 : 8;
      manual = clamp(bounds.left + (event.key === "ArrowLeft" ? -amount : event.key === "ArrowRight" ? amount : 0),
        bounds.top + (event.key === "ArrowUp" ? -amount : event.key === "ArrowDown" ? amount : 0));
      place();
    };
    const hidden = () => { if (owner.hidden) cancel(); };
    const hint = owner.documentElement.lang.startsWith("zh")
      ? "拖动标题移动窗口；方向键微调，Shift 加速，Home 恢复位置"
      : "Drag to move; arrow keys adjust, Shift moves farther, Home restores the position";
    if (heading) {
      heading.tabIndex = 0; heading.title = hint;
      heading.setAttribute("role", "group"); heading.setAttribute("aria-label", hint);
      heading.dataset.testid = "stage-action-popover-drag-handle";
      heading.addEventListener("pointerdown", start); heading.addEventListener("pointermove", move);
      heading.addEventListener("pointerup", finish); heading.addEventListener("pointercancel", cancel);
      heading.addEventListener("lostpointercapture", cancel); heading.addEventListener("keydown", keyboardMove);
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element); observer.observe(host);
    owner.addEventListener("scroll", place, true); view.addEventListener("resize", place);
    const outside = (event: globalThis.PointerEvent) => {
      if (drag) return;
      const path = event.composedPath();
      if (!path.includes(element) && (!anchor || !path.includes(anchor))) requestClose();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!cancel()) requestClose(); }
    };
    owner.addEventListener("pointerdown", outside, true);
    owner.addEventListener("keydown", keyboard, true);
    owner.addEventListener("visibilitychange", hidden); view.addEventListener("blur", cancel);
    return () => {
      release();
      observer.disconnect(); owner.removeEventListener("scroll", place, true); view.removeEventListener("resize", place);
      owner.removeEventListener("pointerdown", outside, true); owner.removeEventListener("keydown", keyboard, true);
      owner.removeEventListener("visibilitychange", hidden); view.removeEventListener("blur", cancel);
      if (heading) {
        heading.removeEventListener("pointerdown", start); heading.removeEventListener("pointermove", move);
        heading.removeEventListener("pointerup", finish); heading.removeEventListener("pointercancel", cancel);
        heading.removeEventListener("lostpointercapture", cancel); heading.removeEventListener("keydown", keyboardMove);
      }
      if (element.contains(owner.activeElement) && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [owner, objectId, eventId, scrollRef]);
  useLayoutEffect(() => {
    const element = popup.current;
    if (position.ready && element)
      (element.querySelector<HTMLElement>("textarea") ?? element.querySelector<HTMLElement>("input, button"))?.focus({ preventScroll: true });
  }, [position.ready, owner, objectId, eventId]);
  if (!owner) return null;
  return createPortal(<div ref={popup} className="stage-action-popover" role="dialog" aria-label={label}
    style={{ left: position.left, top: position.top, visibility: position.ready ? "visible" : "hidden" }}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    {children}
  </div>, owner.body);
}
