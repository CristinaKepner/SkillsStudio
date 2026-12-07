import type { CharacterActionEvent } from "@dx/previs";

export const ACTION_TIME_LIMIT_US = 86_400_000_000;
export type EventDragPart = "move" | "start" | "end";
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const frameTime = (value: number, fps: number) => Math.round(Math.round(value * fps / 1e6) * 1e6 / fps);

/** Move/trim an event without modifying authored movement or pose curves. */
export function actionEventDragRange(
  event: Pick<CharacterActionEvent, "startUs" | "endUs">, part: EventDragPart, deltaUs: number,
  fps: number, targets: readonly number[] = [], toleranceUs = 0,
): Pick<CharacterActionEvent, "startUs" | "endUs"> {
  const minDuration = Math.max(1, Math.round(1e6 / fps));
  const length = event.endUs - event.startUs;
  let startUs = event.startUs, endUs = event.endUs;
  if (part === "move") {
    startUs = clamp(frameTime(event.startUs + deltaUs, fps), 0, ACTION_TIME_LIMIT_US - length);
    endUs = startUs + length;
  } else if (part === "start") startUs = clamp(frameTime(event.startUs + deltaUs, fps), 0, Math.max(0, endUs - minDuration));
  else endUs = clamp(frameTime(event.endUs + deltaUs, fps), Math.min(ACTION_TIME_LIMIT_US, startUs + minDuration), ACTION_TIME_LIMIT_US);

  let shift = 0, distance = Math.max(0, toleranceUs) + 1;
  for (const target of targets) {
    for (const edge of part === "move" ? [startUs, endUs] : [part === "start" ? startUs : endUs]) {
      const candidate = target - edge;
      const movedStart = part === "end" ? startUs : startUs + candidate;
      const movedEnd = part === "start" ? endUs : endUs + candidate;
      const minimum = part === "move" ? length : minDuration;
      if (Math.abs(candidate) <= toleranceUs && Math.abs(candidate) < distance && movedStart >= 0 &&
        movedEnd <= ACTION_TIME_LIMIT_US && movedEnd - movedStart >= minimum) {
        shift = candidate; distance = Math.abs(candidate);
      }
    }
  }
  if (part !== "end") startUs += shift;
  if (part !== "start") endUs += shift;
  return { startUs: Math.round(startUs), endUs: Math.round(endUs) };
}

/** Overlapping events get separate compact subrows; adjacent events share a row. */
export function actionEventLanes(events: readonly CharacterActionEvent[]) {
  const ends: number[] = [];
  return [...events].sort((a, b) => a.startUs - b.startUs || a.endUs - b.endUs || a.id.localeCompare(b.id)).map(event => {
    let lane = ends.findIndex(end => end <= event.startUs);
    if (lane < 0) lane = ends.length;
    ends[lane] = event.endUs;
    return { event, lane };
  });
}
