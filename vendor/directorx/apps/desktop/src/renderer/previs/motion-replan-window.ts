import type { CharacterActionEvent, StageObject } from "@dx/previs";

/** Include the selected clip's joins and never cut an already compiled transition. */
export function motionReplanWindow(event: CharacterActionEvent, object: StageObject, blendUs: number) {
  let startUs = Math.max(0, event.startUs - blendUs);
  let endUs = Math.min(86_400_000_000, event.endUs + blendUs);
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of object.motionTransitions ?? []) {
      if (t.endUs <= startUs || t.startUs >= endUs) continue;
      const from = Math.min(startUs, t.startUs), to = Math.max(endUs, t.endUs);
      if (from !== startUs || to !== endUs) { startUs = from; endUs = to; changed = true; }
    }
  }
  return { startUs, endUs };
}
