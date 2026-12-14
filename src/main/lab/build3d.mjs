// Build the first segment of a replicated case on the 3D stage with the stage's own tools and no
// model call: import the prepared white-model clip, analyse it locally, turn the analysis into a
// plan the way the stage's reference desk does, append it as a new scene, and hand it back so the
// Lab can switch the stage to it. The Director then refines that scene (collisions, blocking).
import { randomUUID } from 'node:crypto';
import { toolData } from './check3d.mjs';

const MAX_SHOTS = 24;
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
const pad = (n) => String(n).padStart(2, '0');
const cameraKey = (k) => ({
  timeUs: Math.max(0, Math.round(k.timeUs)), position: k.position, target: k.target,
  ...(Number.isFinite(k.fov) ? { fov: Math.max(5, Math.min(150, k.fov)) } : {}),
  ...(['linear', 'smooth', 'hold'].includes(k.ease) ? { ease: k.ease } : {}),
});
const goodKey = (k) => k && Number.isFinite(k.timeUs) && [k.position, k.target].every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite));

/** A reconstruction plan from a local reference analysis (as the stage's reference desk drafts it).
 *  cast[i] (from castFromFrames) replaces shot i's detected people: white models have no faces. */
export function planFromAnalysis(analysis, { assetHash, name, title, untilUs = Infinity, cast = null }) {
  const { width, height, fps, durationUs } = analysis || {};
  if (!(width > 0 && height > 0 && fps > 0 && durationUs > 0)) throw new Error('参考片分析结果不完整。');
  const shots = (analysis.shots || []).filter((s) => s.startUs < untilUs && s.endUs > s.startUs).slice(0, MAX_SHOTS);
  if (!shots.length) throw new Error('参考片里没有切出镜头。');
  const plan = {
    name: String(title || name).slice(0, 120),
    source: { assetHash, name: String(name).slice(0, 256), width: Math.round(width), height: Math.round(height), fps, durationUs: Math.round(durationUs) },
    shots: shots.map((shot, index) => {
      const keys = (shot.cameraKeys || []).filter(goodKey).map(cameraKey);
      return {
        startUs: Math.round(shot.startUs),
        endUs: Math.round(Math.min(shot.endUs, durationUs)),
        name: `镜头 ${pad(index + 1)}`,
        framing: ['wide', 'medium', 'close'].includes(shot.framing) ? shot.framing : 'wide',
        setting: ['interior', 'exterior'].includes(shot.setting) ? shot.setting : 'unspecified',
        movement: shot.motion === 'push' ? 'push' : shot.motion === 'pan' ? 'panRight' : 'fixed',
        ...(keys.length ? { cameraKeys: keys.slice(0, 2048) } : {}),
        actors: (cast?.[index] ?? shot.people ?? []).slice(0, 32).map((actor, i) => ({
          name: String(cast?.[index] ? actor.name : shot.peopleSource === 'faces' || !actor.label ? `镜头 ${index + 1} · 角色 ${i + 1}` : actor.label).slice(0, 256),
          x: clamp01(actor.x),
          ...(Number.isFinite(actor.y) ? { y: clamp01(actor.y) } : {}),
          ...(actor.height > 0 ? { height: Math.min(10, actor.height) } : {}),
          ...(['standing', 'seated'].includes(actor.posture) ? { posture: actor.posture } : {}),
        })),
        ...(shot.description ? { notes: String(shot.description).slice(0, 2000) } : {}),
      };
    }),
  };
  const lastUs = plan.shots.at(-1).endUs;
  const cues = (analysis.dialogue?.lines || [])
    .filter((l) => String(l.text || '').trim() && l.startUs >= 0 && l.endUs > l.startUs && l.endUs <= lastUs)
    .slice(0, 2048).map((l) => ({ startUs: Math.round(l.startUs), endUs: Math.round(l.endUs), text: String(l.text).trim().slice(0, 2000) }));
  if (cues.length) plan.cues = cues;
  const audio = analysis.audio;
  if (audio?.hash && audio.durationUs > 0) plan.audio = { hash: audio.hash, durationUs: Math.round(audio.durationUs), peaks: (audio.peaks || []).slice(0, 256).map(clamp01) };
  return plan;
}

const CAST_SYSTEM = '你在帮导演把一段白模参考片在 3D 里摆出来。画面里是灰白的关节人偶（白模）和简单布景，人偶就是片中的演员。只写看得见的，用中文。';

/**
 * Who stands where in each shot, read from one representative frame per shot by a vision model:
 * ask({system, user, images}) → parsed JSON. Names stay the same for the same person across shots.
 * Returns one actor list per shot ([] where nobody is visible), or null when the answer is unusable.
 */
export async function castFromFrames(ask, frames, { subjects = [] } = {}) {
  if (!frames.length) return null;
  const who = subjects.length ? `\n原片里的人物（白模的颜色只是区分用的，不是名字；认得出是谁就用 2–6 个字的称呼，如「光头老人」）：\n${subjects.map((x, i) => `${i + 1}. ${x.appearance || ''}${x.anchor ? `（${x.anchor}）` : ''}`).join('\n')}` : '';
  const user = `下面 ${frames.length} 张图依次是同一段片子里镜头 1 到镜头 ${frames.length} 的代表帧。逐镜标出画面里每一个人偶（演员）：
- name：2–6 个字，按外形或位置起名（如「光头老人」「左侧女子」）；同一个人在不同镜头里用同一个名字
- x、y：这个人全身框的中心点，x 从左 0 到右 1，y 从上 0 到下 1
- height：从头顶到脚底占画面高度的比例（只露半身的特写按全身估算，可以大于 1）
- posture：standing 或 seated
看不到人的镜头给空数组，最多 8 人一镜。${who}
只回 JSON：{"shots":[{"shot":1,"actors":[{"name":"","x":0.5,"y":0.6,"height":0.8,"posture":"standing"}]}]}`;
  const json = await ask({ system: CAST_SYSTEM, user, images: frames });
  const byShot = new Map((Array.isArray(json?.shots) ? json.shots : []).map((x) => [Math.trunc(Number(x?.shot)), x?.actors]));
  if (!byShot.size) return null;
  return frames.map((_, i) => (Array.isArray(byShot.get(i + 1)) ? byShot.get(i + 1) : [])
    .filter((a) => a && String(a.name || '').trim() && Number.isFinite(Number(a.x)))
    .slice(0, 8)
    .map((a) => ({
      name: String(a.name).trim().slice(0, 40), x: clamp01(a.x),
      ...(Number.isFinite(Number(a.y)) ? { y: clamp01(a.y) } : {}),
      ...(Number(a.height) > 0 ? { height: Math.min(10, Number(a.height)) } : {}),
      posture: a.posture === 'seated' ? 'seated' : 'standing',
    })));
}

const failure = (data, fallback) => {
  const d = typeof data === 'string' ? data : data?.error?.details?.reason || data?.error?.code || data?.reason || data?.message || data?.error;
  return new Error(`${fallback}${d ? `（${String(typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 160)}）` : ''}`);
};

/**
 * Import → analyse → reconstruct. `call(name, args)` is a stage tool call; `onStep(step, extra)`
 * reports 'import' | 'analyze' | 'build'; `show()` brings the stage forward before the scene is
 * added, so the person sees it built. Returns the new scene; switching to it is the caller's.
 */
export async function buildFirstSegment(call, { title, untilUs = Infinity, onStep = () => {}, show = async () => {}, cast = null, signal, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), timeoutMs = 15 * 60_000 } = {}) {
  const data = async (name, args, fallback) => {
    signal?.throwIfAborted();
    const r = await call(name, args);
    const d = toolData(r);
    if (r?.isError) throw failure(d, fallback);
    return d;
  };
  onStep('import');
  const read = await data('previs_read', {}, '读不到 3D 场景');
  const at = { projectId: read.projectId, branchId: read.branchId, nodeId: read.nodeId, sceneId: read.scene.sceneId };
  const media = await data('previs_media_pick', { ...at, kind: 'video' }, '参考片导不进来');
  if (media?.cancelled || !media?.assetHash) throw new Error('参考片导不进来。');

  onStep('analyze', { seconds: Math.round((media.durationUs || 0) / 1e5) / 10 });
  const jobId = randomUUID();
  await data('previs_reference_analyze', { ...at, jobId, assetHash: media.assetHash, name: media.name, vision: false }, '参考片分析没启动');
  const deadline = Date.now() + timeoutMs;
  let analysis;
  for (;;) {
    await sleep(1500);
    analysis = await data('previs_reference_status', { ...at, jobId }, '读不到分析进度');
    if (analysis?.state === 'succeeded') break;
    if (['failed', 'cancelled'].includes(analysis?.state)) throw failure(analysis, '参考片分析失败');
    if (Date.now() > deadline) throw new Error('参考片分析超时。');
    if (Number.isFinite(analysis?.progress)) onStep('analyze', { progress: analysis.progress });
  }
  // Who is where: white models have no faces for the local analysis to find. Optional; a build
  // without it still has every shot, camera and cut.
  let people = null;
  if (cast) {
    onStep('cast');
    const shots = (analysis.shots || []).filter((s) => s.startUs < untilUs).slice(0, MAX_SHOTS);
    try {
      people = await cast(shots);
      if (!people) onStep('cast', { missed: true });
    } catch (e) {
      signal?.throwIfAborted();
      people = null;
      const why = String(e?.message || e);
      onStep('cast', { error: /402|insufficient_quota|balance/i.test(why) ? '生成 Key 余额不够' : /abort|timeout|timed out/i.test(why) ? '看图模型太慢' : /Key|key/.test(why) ? '还没设置生成 Key' : why.replace(/\s+/g, ' ').slice(0, 60) });
    }
  }
  const plan = planFromAnalysis(analysis, { assetHash: media.assetHash, name: media.name, title, untilUs, cast: people });

  onStep('build', { shots: plan.shots.length });
  await show();
  const now = await data('previs_read', {}, '读不到 3D 场景');
  const before = new Set((await data('previs_list', {}, '读不到场次')).nodes.flatMap((n) => n.scenes.map((s) => s.sceneId)));
  await data('previs_reference_reconstruct', {
    projectId: now.projectId, branchId: now.branchId, nodeId: now.nodeId, sceneId: now.scene.sceneId,
    expectedHead: now.head, expectedSceneRevision: now.scene.revision, commandId: randomUUID(), plan,
  }, '白模场次没建起来');
  const created = (await data('previs_list', {}, '读不到场次')).nodes.flatMap((n) => n.scenes).find((s) => !before.has(s.sceneId));
  if (!created) throw new Error('白模场次没建起来。');
  const seconds = Math.round(plan.shots.reduce((t, s) => t + (s.endUs - s.startUs), 0) / 1e5) / 10;
  return { sceneId: created.sceneId, name: created.name, shots: plan.shots.length, seconds, actors: new Set(plan.shots.flatMap((s) => s.actors.map((a) => a.name))).size, cast: !!people };
}
