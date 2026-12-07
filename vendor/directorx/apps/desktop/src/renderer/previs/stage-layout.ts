export type StagePanel = "browser" | "properties" | "timeline" | "timelineWidth";
export type StageLayoutSizes = Record<StagePanel, number>;
export const STAGE_LAYOUT_KEY = "directorx.stage-layout.v1";
export const STAGE_LAYOUT_DEFAULT: StageLayoutSizes = { browser: 260, properties: 280, timeline: 180, timelineWidth: 960 };
export const STAGE_GRIP_SIZE = 6;
const MAX = { browser: 360, properties: 480, timeline: 400, timelineWidth: 10000 };
const PANELS = ["browser", "properties", "timeline", "timelineWidth"] as const;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function parseStageLayout(raw: string | null): StageLayoutSizes {
  let saved: unknown;
  try { saved = raw ? JSON.parse(raw) : null; } catch { saved = null; }
  const sizes = { ...STAGE_LAYOUT_DEFAULT };
  if (!saved || typeof saved !== "object") return sizes;
  for (const panel of PANELS) {
    const value = (saved as Record<string, unknown>)[panel];
    if (typeof value === "number" && Number.isFinite(value)) sizes[panel] = clamp(value, 0, MAX[panel]);
  }
  return sizes;
}

/** Floating panels fit independently: their size never subtracts from the rendered viewport. */
export function fitStageLayout(preferred: StageLayoutSizes, width: number, height: number): StageLayoutSizes {
  const result = { ...preferred };
  for (const panel of PANELS) {
    const range = stagePanelRange(panel, preferred, width, height);
    result[panel] = clamp(preferred[panel], range.min, range.max);
  }
  return result;
}

export function stagePanelRange(panel: StagePanel, _fitted: StageLayoutSizes, width: number, height: number) {
  if (panel === "timelineWidth") {
    const max = Math.max(0, width - 24);
    return { min: Math.min(480, max), max };
  }
  if (panel === "timeline") {
    const max = Math.min(MAX.timeline, Math.max(0, height - 24) * 0.6);
    return { min: Math.min(100, max), max };
  }
  // The browser opens beside the 52 px tool rail, leaving the far edge reachable.
  const max = Math.min(MAX[panel], Math.max(0, width - (panel === "browser" ? 88 : 24)));
  return { min: Math.min(panel === "browser" ? 140 : 180, max), max };
}

export function resizeStagePanel(
  panel: StagePanel, start: number, delta: number, range: { min: number; max: number }, edge: "left" | "right" = "right",
) {
  // The floating timeline stays centered, so both edges move as either grip is dragged.
  const change = panel === "timelineWidth" ? delta * (edge === "left" ? -2 : 2) : panel === "browser" ? delta : -delta;
  return clamp(Math.round(start + change), range.min, range.max);
}
