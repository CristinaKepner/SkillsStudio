import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { t } from "../i18n";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Opening a panel changes layout once; resizing follows the pointer, with no animated canvas reflow. */
export function Drawer({ open, side, width, resizing = false, grip, children }: { open: boolean; side: "left" | "right"; width: number; resizing?: boolean; grip?: ReactNode; children: ReactNode }) {
  return (
    <div className={`drawer ${side} ${open ? "open" : ""} ${resizing ? "resizing" : ""}`} data-drawer={side} style={{ width: open ? width : 0 }} inert={!open}>
      <div className="drawer-in" style={{ width }}>
        {open ? children : null}
      </div>
      {open && grip}
    </div>
  );
}

/**
 * The right sidebar's inner edge: drag it to make the panel wider or narrower, or step it with ← → once focused;
 * a double-click gives the panel its own width back. `onMove` follows the pointer; `onEnd` says whether it changed.
 */
export function SideGrip({ width, min, max, onMove, onEnd, onReset }: { width: number; min: number; max: number; onMove: (w: number) => void; onEnd: (w: number, changed: boolean) => void; onReset: () => void }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // The panel is on the right: moving the edge left widens it.
  const at = (clientX: number, s: { x: number; w: number }) => clamp(Math.round(s.w + s.x - clientX), min, max);
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s) return;
    start.current = null;
    setDragging(false);
    document.documentElement.classList.remove("col-resizing");
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const w = at(e.clientX, s);
    onEnd(w, w !== s.w);
  };
  return (
    <div
      className={`side-grip ${dragging ? "drag" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={t("panel.resize")}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={t("panel.resize")}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: width };
        setDragging(true);
        // The cursor stays a resize cursor wherever the pointer goes, and nothing gets selected on the way.
        document.documentElement.classList.add("col-resizing");
        onMove(width);
      }}
      onPointerMove={(e) => start.current && onMove(at(e.clientX, start.current))}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const step = e.shiftKey ? 64 : 16;
        const w = clamp(width + (e.key === "ArrowLeft" ? step : -step), min, max);
        onEnd(w, w !== width);
      }}
    />
  );
}
