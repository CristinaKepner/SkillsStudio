import { newPrevisId } from "./defaults";
import { remapReferenceVideo } from "./reference-video";
import { evaluateScene, whiteModelShotAt } from "./evaluate";
import { clipWhiteModelPrompts } from "./white-model";
import type { MulticamEdition, SceneDocument, Shot, ShotWhiteModel, ShotWhiteModelActor } from "./types";

/** A recut may span several source shots. Keep their prompt beats and one tier per actor in the new shot. */
function recutWhiteModels(source: SceneDocument, shots: Shot[]): ShotWhiteModel[] {
  const boundaries = [...new Set(source.shots.flatMap(s => [s.inUs, s.outUs]))].sort((a, b) => a - b);
  const plans = new Map(source.whiteModelShots?.map(plan => [plan.shotId, plan]));
  return shots.map(shot => {
    const cuts = [shot.inUs, ...boundaries.filter(t => shot.inUs < t && t < shot.outUs), shot.outUs];
    const actors = new Map<string, ShotWhiteModelActor>();
    const prompts: ShotWhiteModel["prompts"] = [];
    for (let i = 1; i < cuts.length; i++) {
      const inUs = cuts[i - 1]!, outUs = cuts[i]!;
      const time = Math.floor((inUs + outUs) / 2);
      const old = whiteModelShotAt(source, time, { cameraId: shot.cameraId });
      if (!old || time < old.inUs || time >= old.outUs) continue;
      const plan = plans.get(old.id);
      for (const object of evaluateScene(source, time, { shotId: old.id }).objects) {
        if (object.kind !== "character" || !object.visible) continue;
        const actor = plan?.actors.find(item => item.objectId === object.id) ?? { objectId: object.id, tier: "L2" };
        const prior = actors.get(object.id);
        if (!prior || prior.tier < actor.tier) actors.set(object.id, { ...actor });
      }
      for (const prompt of clipWhiteModelPrompts(plan?.prompts ?? [], { inUs, outUs })) {
        const previous = prompts.at(-1);
        if (previous?.text === prompt.text && previous.endUs === prompt.startUs) previous.endUs = prompt.endUs;
        else prompts.push(prompt);
      }
    }
    return { shotId: shot.id, actors: [...actors.values()], prompts };
  });
}


export function sceneFromEdition(source: SceneDocument, edition: MulticamEdition): SceneDocument {
  const copy = structuredClone(source), ids = new Set(copy.cameras.map(c => c.id));
  if (!edition.segments.length || edition.segments.some(s => !ids.has(s.cameraId))) throw new Error("请先补齐缺失机位 / Restore missing camera assignments first");
  copy.sceneId = newPrevisId(); copy.revision = 1; copy.name = (source.name + " · " + edition.name).slice(0, 128);
  copy.timelineMode = "scene"; copy.exports = []; copy.receipts = []; delete copy.multicamEditions;
  copy.shots = edition.segments.map((s, i) => {
    const camera = copy.cameras.find(c => c.id === s.cameraId)!;
    // Scene names use UTF-16 length limits. Keep the numbered prefix and whole code points.
    const name = `${i + 1} · ${camera.name}`.slice(0, 256).replace(/[\uD800-\uDBFF]$/u, "");
    return { id: newPrevisId(), name, cameraId: s.cameraId, inUs: s.startUs, outUs: s.endUs, speed: 1 };
  });
  if (source.whiteModelShots?.length) copy.whiteModelShots = recutWhiteModels(source, copy.shots);
  if (source.referenceVideo) copy.referenceVideo = remapReferenceVideo(source, copy.shots);
  const remap = (id: string) => {
    const old = source.shots.find(s => s.id === id);
    return old ? copy.shots.filter(s => old.inUs < s.outUs && old.outUs > s.inUs).map(s => s.id) : [];
  };
  for (const t of copy.tasks) t.shotIds = [...new Set(t.shotIds.flatMap(remap))];
  for (const card of copy.planning.cards ?? []) if (card.shotId) {
    const next = remap(card.shotId)[0]; if (next) card.shotId = next; else delete card.shotId;
  }
  copy.initialization = { sceneId: source.sceneId, revision: source.revision, timeUs: 0 };
  return copy;
}
