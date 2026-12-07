import { frameCount } from "./evaluate";
import type { ProgramFrameRange, SceneDocument } from "./types";
import { ensure } from "./validate";

/** Resolve once against the frozen scene/settings, never against scene-source time. */
export function resolveProgramRange(
  scene: SceneDocument,
  range?: ProgramFrameRange,
  fps = scene.exportSettings.fps,
): ProgramFrameRange {
  const frames = frameCount(scene, fps);
  const resolved = range ?? { startFrame: 0, endFrame: frames };
  ensure(
    Number.isSafeInteger(fps) && fps >= 1 && fps <= 60 &&
      Number.isSafeInteger(resolved.startFrame) &&
      Number.isSafeInteger(resolved.endFrame) &&
      resolved.startFrame >= 0 && resolved.endFrame > resolved.startFrame &&
      resolved.endFrame <= frames,
    "previs-export-range",
    { ...resolved, frames, fps },
  );
  return { startFrame: resolved.startFrame, endFrame: resolved.endFrame };
}

export function programRangeMetadata(range: ProgramFrameRange, fps: number) {
  const count = range.endFrame - range.startFrame;
  return { range: { ...range }, fps, frameCount: count, durationUs: Math.round(count * 1_000_000 / fps) };
}
