import { frameCount, programFrameTiming } from "./evaluate";
import { resolveProgramRange } from "./export-range";
import { shotWhiteModelPromptAt } from "./white-model";
import type { ProgramFrameRange, SceneDocument } from "./types";

interface PromptSegment {
  shotId: string | null;
  shotName: string | null;
  text: string | null;
  status: "available" | "missing";
  startFrame: number;
  endFrame: number;
  startUs: number;
  endUs: number;
  firstSceneTimeUs: number;
  lastSceneTimeUs: number;
  authoredStartUs: number | null;
  authoredEndUs: number | null;
}

/** Follow the identical frame -> shot/source clock as the renderer, including repeated
 * or retimed legacy shots. Bundle time starts at the first exported frame. */
export function buildReconstructionPrompts(scene: SceneDocument, range: ProgramFrameRange | undefined, fps: number) {
  const { startFrame, endFrame } = resolveProgramRange(scene, range, fps);
  const programFrames = frameCount(scene, fps);
  const segments: PromptSegment[] = [];
  const us = (localFrame: number) => Math.round((localFrame * 1e6) / fps);
  for (let frame = startFrame; frame < endFrame; frame++) {
    const { timeUs, shot } = programFrameTiming(scene, frame, fps, programFrames);
    const prompt = shotWhiteModelPromptAt(scene, shot?.id, timeUs);
    const text = prompt?.text.trim() || null;
    const authoredStartUs = prompt?.startUs ?? null,
      authoredEndUs = prompt?.endUs ?? null;
    const previous = segments.at(-1),
      shotId = shot?.id ?? null,
      local = frame - startFrame;
    if (
      previous &&
      previous.shotId === shotId &&
      previous.text === text &&
      previous.authoredStartUs === authoredStartUs &&
      previous.authoredEndUs === authoredEndUs
    ) {
      previous.endFrame = local + 1;
      previous.endUs = us(local + 1);
      previous.lastSceneTimeUs = timeUs;
    } else {
      segments.push({
        shotId,
        shotName: shot?.name ?? null,
        status: text ? "available" : "missing",
        text,
        startFrame: local,
        endFrame: local + 1,
        startUs: us(local),
        endUs: us(local + 1),
        firstSceneTimeUs: timeUs,
        lastSceneTimeUs: timeUs,
        authoredStartUs,
        authoredEndUs,
      });
    }
  }
  const covered = segments.filter((s) => s.status === "available");
  const timecode = (microseconds: number) => {
    const ms = Math.round(microseconds / 1000),
      pad = (n: number, width = 2) => String(n).padStart(width, "0");
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  const srt = covered
    .map((s, i) => `${i + 1}\n${timecode(s.startUs)} --> ${timecode(s.endUs)}\n${s.text!.replace(/\r\n?/g, "\n")}\n`)
    .join("\n");
  return {
    document: {
      schema: "moss.reconstruction-prompts/1",
      sceneId: scene.sceneId,
      sceneName: scene.name,
      revision: scene.revision,
      fps,
      frameCount: endFrame - startFrame,
      durationUs: us(endFrame - startFrame),
      programRange: { startFrame, endFrame },
      clock: "clip-relative; zero-based frames and microseconds; end exclusive",
      status: covered.length === 0 ? "missing" : covered.length < segments.length ? "partial" : "available",
      segments,
    },
    srt,
  };
}
