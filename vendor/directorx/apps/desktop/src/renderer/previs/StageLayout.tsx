import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import {
  fitStageLayout, parseStageLayout, resizeStagePanel, stagePanelRange,
  STAGE_LAYOUT_DEFAULT, STAGE_LAYOUT_KEY,
  type StageLayoutSizes, type StagePanel,
} from "./stage-layout";

function loadSizes() {
  try { return parseStageLayout(localStorage.getItem(STAGE_LAYOUT_KEY)); }
  catch { return { ...STAGE_LAYOUT_DEFAULT }; }
}
function saveSizes(sizes: StageLayoutSizes) {
  try { localStorage.setItem(STAGE_LAYOUT_KEY, JSON.stringify(sizes)); }
  catch { /* Layout remains usable when storage is unavailable. */ }
}

export function useStageLayout() {
  const [editor, setEditor] = useState<HTMLElement | null>(null);
  const [workspace, setWorkspace] = useState<HTMLDivElement | null>(null);
  const editorRef = useCallback((node: HTMLElement | null) => { setEditor(node); }, []);
  const workspaceRef = useCallback((node: HTMLDivElement | null) => { setWorkspace(node); }, []);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [preferred, setPreferred] = useState(loadSizes);
  const [available, setAvailable] = useState({ width: 1000, height: 600 });
  const [resizing, setResizing] = useState<StagePanel | null>(null);
  const sizes = fitStageLayout(preferred, available.width, available.height);
  useEffect(() => {
    if (!editor || !workspace) return;
    const measure = () => {
      // Floating panels overlay this entire surface; none of their dimensions shrink it.
      const width = workspace.clientWidth;
      const height = workspace.clientHeight;
      setAvailable((old) => old.width === width && old.height === height ? old : { width, height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(editor);
    observer.observe(workspace);
    measure();
    return () => observer.disconnect();
  }, [editor, workspace]);
  const change = (panel: StagePanel, value: number, persist: boolean) => {
    const range = stagePanelRange(panel, sizes, available.width, available.height);
    // Resizing one overlay must not persist responsive clamps from unrelated overlays.
    const next = { ...preferred, [panel]: Math.min(range.max, Math.max(range.min, value)) };
    setPreferred(next);
    if (persist) saveSizes(next);
  };
  const reset = (panel?: StagePanel) => {
    const next = panel ? { ...preferred, [panel]: STAGE_LAYOUT_DEFAULT[panel] } : { ...STAGE_LAYOUT_DEFAULT };
    setPreferred(next);
    saveSizes(next);
  };
  return {
    editorRef, workspaceRef, timelineRef, sizes, preferred, resizing, setResizing, reset,
    restore: setPreferred,
    range: (panel: StagePanel) => stagePanelRange(panel, sizes, available.width, available.height),
    change,
    style: {
      "--stage-browser-width": `${sizes.browser}px`,
      "--stage-properties-width": `${sizes.properties}px`,
      "--stage-timeline-height": `${sizes.timeline}px`,
      "--stage-timeline-width": `${sizes.timelineWidth}px`,
      ...(resizing ? { cursor: resizing === "timeline" ? "row-resize" : "col-resize", userSelect: "none" } : {}),
    } as CSSProperties,
  };
}

type Layout = ReturnType<typeof useStageLayout>;
type Drag = {
  pointerId: number; position: number; size: number; saved: StageLayoutSizes; element: HTMLDivElement;
};

/** Pointer preview is local; release stores the preference, while cancellation restores it. */
export function StageResizeGrip({ layout, panel, label, edge = "right" }: {
  layout: Layout; panel: StagePanel; label: string; edge?: "left" | "right";
}) {
  const drag = useRef<Drag | null>(null);
  const latest = useRef(layout);
  latest.current = layout;
  const horizontal = panel === "timeline";
  const release = (active: Drag) => {
    if (active.element.hasPointerCapture(active.pointerId)) active.element.releasePointerCapture(active.pointerId);
  };
  const cancel = () => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    latest.current.restore(active.saved);
    latest.current.setResizing(null);
    release(active);
  };
  useEffect(() => {
    const blur = () => cancel();
    const visibility = () => { if (document.hidden) cancel(); };
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", visibility);
      const active = drag.current;
      drag.current = null;
      if (active) {
        latest.current.restore(active.saved);
        latest.current.setResizing(null);
        release(active);
      }
    };
  }, []);
  const at = (event: PointerEvent<HTMLDivElement>, active: Drag) => resizeStagePanel(
    panel, active.size, (horizontal ? event.clientY : event.clientX) - active.position, latest.current.range(panel), edge,
  );
  const range = layout.range(panel);
  return <div
    className={`stage-resize-grip ${horizontal ? "horizontal" : "vertical"} ${layout.resizing === panel ? "dragging" : ""}`}
    data-edge={edge}
    data-testid={`stage-resize-${panel}${panel === "timelineWidth" ? `-${edge}` : ""}`}
    role="separator"
    aria-label={label}
    aria-orientation={horizontal ? "horizontal" : "vertical"}
    aria-valuemin={Math.round(range.min)}
    aria-valuemax={Math.round(range.max)}
    aria-valuenow={Math.round(layout.sizes[panel])}
    aria-valuetext={`${Math.round(layout.sizes[panel])} px`}
    tabIndex={0}
    title={label}
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary || latest.current.resizing) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {
        pointerId: event.pointerId, position: horizontal ? event.clientY : event.clientX,
        size: layout.sizes[panel], saved: { ...layout.preferred }, element: event.currentTarget,
      };
      layout.setResizing(panel);
    }}
    onPointerMove={(event) => {
      const active = drag.current;
      if (active && active.pointerId === event.pointerId) latest.current.change(panel, at(event, active), false);
    }}
    onPointerUp={(event) => {
      const active = drag.current;
      if (!active || active.pointerId !== event.pointerId) return;
      drag.current = null;
      latest.current.change(panel, at(event, active), true);
      latest.current.setResizing(null);
      release(active);
    }}
    onPointerCancel={cancel}
    onLostPointerCapture={cancel}
    onDoubleClick={() => { cancel(); latest.current.reset(panel); }}
    onKeyDown={(event) => {
      if (event.key === "Escape" && drag.current) {
        event.preventDefault(); event.stopPropagation(); cancel(); return;
      }
      if (drag.current || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === "Home") {
        event.preventDefault(); event.stopPropagation(); latest.current.reset(panel); return;
      }
      const backward = horizontal ? "ArrowUp" : "ArrowLeft";
      const forward = horizontal ? "ArrowDown" : "ArrowRight";
      if (event.key !== backward && event.key !== forward) return;
      event.preventDefault(); event.stopPropagation();
      const delta = (event.key === forward ? 1 : -1) * (event.shiftKey ? 32 : 8);
      latest.current.change(panel, resizeStagePanel(panel, latest.current.sizes[panel], delta, latest.current.range(panel), edge), true);
    }}
  />;
}
