import type { SceneDocument, Shot, ShotWhiteModelPrompt, WhiteModelTier } from "./types";

export const WHITE_MODEL_TIERS = ["L0", "L1", "L2"] as const;

export function isWhiteModelTier(value: unknown): value is WhiteModelTier {
  return WHITE_MODEL_TIERS.some(tier => tier === value);
}

export function shotWhiteModelTier(scene: SceneDocument, shotId: string | undefined | null, objectId: string): WhiteModelTier {
  return scene.whiteModelShots?.find(shot => shot.shotId === shotId)?.actors.find(actor => actor.objectId === objectId)?.tier ?? "L2";
}

export function shotWhiteModelPromptAt(scene: SceneDocument, shotId: string | undefined | null, timeUs: number): ShotWhiteModelPrompt | undefined {
  const authored = scene.whiteModelShots?.find(shot => shot.shotId === shotId)?.prompts;
  if (authored?.length) return authored.find(prompt => prompt.startUs <= timeUs && timeUs < prompt.endUs);
  // Earlier reference reconstructions kept the film description as a timed planning beat.
  if (!scene.referenceVideo?.segments.some(segment => segment.shotId === shotId)) return;
  const shot = scene.shots.find(candidate => candidate.id === shotId);
  if (!shot || timeUs < shot.inUs || timeUs >= shot.outUs) return;
  const beats = scene.planning.beats.filter(beat =>
    beat.timeUs >= shot.inUs && beat.timeUs < shot.outUs && beat.text.trim()).sort((a, b) => a.timeUs - b.timeUs);
  const index = beats.findLastIndex(beat => beat.timeUs <= timeUs);
  const beat = beats[index];
  if (beat) return { startUs: beat.timeUs, endUs: beats[index + 1]?.timeUs ?? shot.outUs, text: beat.text };
}

/** Shot ranges are edited independently. Keep descriptions attached only to their surviving scene-time intervals. */
export function clipWhiteModelPrompts(prompts: readonly ShotWhiteModelPrompt[], shot: Pick<Shot, "inUs" | "outUs">): ShotWhiteModelPrompt[] {
  return prompts.filter(prompt => prompt.startUs < shot.outUs && prompt.endUs > shot.inUs).map(prompt => ({
    ...prompt, startUs: Math.max(prompt.startUs, shot.inUs), endUs: Math.min(prompt.endUs, shot.outUs),
  }));
}
