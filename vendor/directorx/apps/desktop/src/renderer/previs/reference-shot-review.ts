import { trimReferenceSet, mergeReferenceSets, createReferenceShotCamera, evaluateCamera, clipWhiteModelPrompts, type CameraKeyframe, type ReferenceActorMark, type ReferenceMotionSample, type ReferenceShotPlan } from "@dx/previs";

export interface ReviewedShot extends ReferenceShotPlan {
  included: boolean;
  thumbnail?: string;
}

function reviewCameraKeys(shot: ReviewedShot, startUs: number, endUs: number): CameraKeyframe[] {
  const camera = createReferenceShotCamera(shot, shot.startUs, shot.endUs);
  const keys = camera.motion.keyframes ?? [];
  const at = (timeUs: number): CameraKeyframe => {
    const { position, target, fov } = evaluateCamera(camera, timeUs);
    const ease = keys.find(k => k.timeUs >= timeUs)?.ease;
    return { timeUs, position, target, fov, ...(ease ? { ease } : {}) };
  };
  return [at(startUs), ...keys.filter(k => k.timeUs > startUs && k.timeUs < endUs), at(endUs)];
}

function trimActorSamples(samples: ReferenceMotionSample[] | undefined, startUs: number, endUs: number) {
  if (!samples) return;
  const kept = samples.filter(s => s.timeUs >= startUs && s.timeUs < endUs);
  const visible = samples.findLast(s => s.timeUs <= startUs && s.visible !== undefined)?.visible;
  const before = samples.findLast(s => s.timeUs <= startUs && s.facingDeg !== undefined);
  const after = samples.find(s => s.timeUs > startUs && s.facingDeg !== undefined);
  let facingDeg = before?.facingDeg;
  if (before && after && facingDeg !== undefined) {
    const a = facingDeg * Math.PI / 180, b = after.facingDeg! * Math.PI / 180;
    const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a)) * 180 / Math.PI;
    facingDeg += turn * (startUs - before.timeUs) / (after.timeUs - before.timeUs);
  }
  if (visible === undefined && facingDeg === undefined) return kept;
  const state = { timeUs: startUs, ...(visible !== undefined ? { visible } : {}), ...(facingDeg !== undefined ? { facingDeg } : {}) };
  return kept[0]?.timeUs === startUs ? [{ ...state, ...kept[0] }, ...kept.slice(1)] : [state, ...kept];
}

export function trimReviewedShot(shot: ReviewedShot, startUs: number, endUs: number): ReviewedShot {
  return {
    ...shot, startUs, endUs,
    ...(shot.setObjects ? { setObjects: trimReferenceSet(shot.setObjects, shot.startUs, startUs, endUs) } : {}),
    ...(shot.cameraKeys?.length ? { cameraKeys: reviewCameraKeys(shot, startUs, endUs) } : {}),
    prompts: clipWhiteModelPrompts(shot.prompts ?? [], { inUs: startUs, outUs: endUs }),
    actors: shot.actors.map(actor => ({
      ...actor,
      posture: actor.postureKeys?.findLast(key => key.timeUs <= startUs)?.posture ?? actor.posture,
      postureKeys: actor.postureKeys?.filter(key => key.timeUs >= startUs && key.timeUs < endUs),
      whiteModel: actor.whiteModel && { ...actor.whiteModel,
        samples: trimActorSamples(actor.whiteModel.samples, startUs, endUs),
      },
    })),
  };
}

function postureKeys(actor: ReferenceActorMark, startUs: number) {
  return [...(actor.posture ? [{ timeUs: startUs, posture: actor.posture }] : []), ...(actor.postureKeys ?? [])];
}

export function mergeReviewedShots(first: ReviewedShot, next: ReviewedShot): ReviewedShot {
  const actors = new Map(first.actors.map(actor => [actor.name, actor]));
  for (const later of next.actors) {
    const earlier = actors.get(later.name);
    if (!earlier) { actors.set(later.name, later); continue; }
    const a = earlier.whiteModel, b = later.whiteModel;
    const mostDetailed = a && (!b || a.tier >= b.tier) ? a : b;
    const postures = [...postureKeys(earlier, first.startUs), ...postureKeys(later, next.startUs)];
    const keys = postures.filter((key, i) => i === 0 || key.posture !== postures[i - 1]?.posture);
    actors.set(later.name, {
      ...earlier,
      postureKeys: keys,
      whiteModel: mostDetailed && {
        ...mostDetailed,
        locomotion: a?.locomotion ?? b?.locomotion,
        prompt: [...new Set([a?.prompt, b?.prompt].filter(Boolean))].join(" ").slice(0, 400),
        samples: [...(a?.samples ?? []), ...(b?.samples ?? [])],
      },
    });
  }
  let cameraKeys: CameraKeyframe[] | undefined;
  if (first.cameraKeys?.length || next.cameraKeys?.length) {
    const a = reviewCameraKeys(first, first.startUs, first.endUs);
    const b = reviewCameraKeys(next, next.startUs, next.endUs);
    const last = a.at(-1)!, initial = b[0]!;
    if (last.timeUs === initial.timeUs) {
      a.pop();
      const sameView = last.fov === initial.fov && last.position.every((v, i) => v === initial.position[i])
        && last.target.every((v, i) => v === initial.target[i]);
      if (!sameView && a.at(-1)!.timeUs < last.timeUs - 1) {
        // Keep a discontinuity at a genuine cut, including the camera motion leading into it.
        a.push({ ...last, timeUs: last.timeUs - 1 });
      }
    }
    cameraKeys = [...a, ...b];
  }
  return { ...first, setObjects: mergeReferenceSets(first, next), cameraKeys, endUs: next.endUs, actors: [...actors.values()], prompts: [...(first.prompts ?? []), ...(next.prompts ?? [])] };
}
