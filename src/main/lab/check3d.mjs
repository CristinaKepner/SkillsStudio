// 预演检查: check a 3D experiment's stage before paying for generation. It reads the stage
// through its own tools (previs_*), with no model call:
//   overlap   characters passing through each other or through props (previs_collision_check)
//   frame     a character who is in the shot leaves the frame during it (previs_rig_inspect)
//   camera    camera moves faster than a video model can follow
//   length    shots too short to generate, or longer than one generation
//   empty     a scene with no shot to film
// Blocking issues ("block") stop generation until fixed or accepted; warnings ("warn") do not.
import { randomUUID } from 'node:crypto';

export const CHECK_KINDS = ['overlap', 'frame', 'camera', 'length', 'empty', 'unchecked'];
const US = 1e6;
const MAX_CAMERA_MS = 4; // metres per second
const MAX_CAMERA_DEG = 90; // degrees per second
const MIN_SHOT_S = 0.5;
const MAX_SHOT_S = 15;
const MAX_ACTORS = 8;

/** The data of an MCP tool result: structured content, else the first JSON text block. */
export function toolData(result) {
  if (result?.structuredContent) return result.structuredContent.data ?? result.structuredContent;
  for (const c of result?.content || []) {
    if (c.type !== 'text') continue;
    try { return JSON.parse(c.text); } catch { return c.text; }
  }
  return null;
}
const s1 = (us) => Math.round(us / US * 10) / 10;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
function angle(a, b) {
  const la = len(a), lb = len(b);
  if (!la || !lb) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)))) * 180 / Math.PI;
}

/** Fastest travel (m/s) and turn (deg/s) of a camera's authored motion. */
export function cameraSpeed(camera) {
  const m = camera?.motion;
  if (!m || m.type === 'fixed' || camera.followObjectId) return { move: 0, turn: 0 };
  const secs = Math.max(1e-3, (m.endUs - m.startUs) / US);
  if ((m.type === 'dolly' || m.type === 'truck') && m.from && m.to) return { move: len(sub(m.to, m.from)) / secs, turn: 0 };
  if (m.type === 'orbit') {
    const deg = Math.abs((m.endAngle ?? 0) - (m.startAngle ?? 0));
    const turn = deg > 2 * Math.PI + 1e-6 ? deg : deg * 180 / Math.PI; // radians or degrees
    return { move: (m.radius || 0) * (turn * Math.PI / 180) / secs, turn: turn / secs };
  }
  let move = 0, turn = 0;
  const keys = [...(m.keyframes || [])].sort((a, b) => a.timeUs - b.timeUs);
  for (let i = 1; i < keys.length; i++) {
    const dt = (keys[i].timeUs - keys[i - 1].timeUs) / US;
    if (dt <= 0) continue;
    move = Math.max(move, len(sub(keys[i].position, keys[i - 1].position)) / dt);
    turn = Math.max(turn, angle(sub(keys[i].target, keys[i].position), sub(keys[i - 1].target, keys[i - 1].position)) / dt);
  }
  return { move, turn };
}

/** Issues of one shot that need no tool call: length and camera speed. */
export function shotRules(shot, camera) {
  const out = [];
  const secs = (shot.outUs - shot.inUs) / US / (shot.speed || 1);
  if (secs < MIN_SHOT_S) out.push({ kind: 'length', severity: 'warn', text: `只有 ${s1(secs * US)} 秒，太短，视频模型很难生成`, startUs: shot.inUs, endUs: shot.outUs });
  if (secs > MAX_SHOT_S) out.push({ kind: 'length', severity: 'warn', text: `${s1(secs * US)} 秒，超过一次生成的 ${MAX_SHOT_S} 秒，会拆成几段`, startUs: shot.inUs, endUs: shot.outUs });
  const { move, turn } = cameraSpeed(camera);
  if (move > MAX_CAMERA_MS || turn > MAX_CAMERA_DEG) {
    out.push({ kind: 'camera', severity: 'warn', text: `相机太快（${move > MAX_CAMERA_MS ? `${move.toFixed(1)} 米/秒` : `${Math.round(turn)}°/秒`}），视频模型跟不上`, startUs: shot.inUs, endUs: shot.outUs });
  }
  return out;
}

/** Penetration events of a shot, one issue per pair of things, the deepest first. */
export function overlapIssues(events) {
  const pairs = new Map();
  for (const e of events || []) {
    if (e.kind === 'actor-self' || (e.severity && e.severity !== 'major')) continue;
    const key = [e.characterId, e.objectId].sort().join('|');
    const had = pairs.get(key);
    if (!had) pairs.set(key, { ...e });
    else {
      had.startUs = Math.min(had.startUs, e.startUs);
      had.endUs = Math.max(had.endUs, e.endUs);
      had.peakDepthM = Math.max(had.peakDepthM || 0, e.peakDepthM || 0);
    }
  }
  return [...pairs.values()].sort((a, b) => (b.peakDepthM || 0) - (a.peakDepthM || 0)).map((e) => ({
    kind: 'overlap', severity: 'block', startUs: e.startUs, endUs: e.endUs, objects: [e.characterId, e.objectId],
    text: `${e.characterName || '角色'} 和 ${e.objectName || '物体'} 穿模${e.peakDepthM ? `（最深 ${Math.round(e.peakDepthM * 100)} 厘米）` : ''}`,
  }));
}

/** A character seen in the shot at some sample times and not at others has left the frame. */
export function frameIssue(name, objectId, samples) {
  const seen = samples.filter((x) => x.inFrame);
  if (!seen.length || seen.length === samples.length) return null;
  const gone = samples.filter((x) => !x.inFrame);
  return { kind: 'frame', severity: 'block', objects: [objectId], startUs: gone[0].timeUs, endUs: gone[gone.length - 1].timeUs,
    text: `${name} 在 ${s1(gone[0].timeUs)} 秒出画` };
}

/**
 * Check every shot of every scene of the stage. call(name, args) runs one stage tool and returns its
 * raw MCP result. onProgress({done,total,shot}) reports progress. Returns the report kept on p.check.
 */
export async function checkStage(call, { onProgress, thumbs, signal } = {}) {
  const read = toolData(await call('previs_read', {}));
  if (!read?.scene) throw new Error('读不到 3D 场景，先打开一次 3D 导演台。');
  const nodeId = read.nodeId;
  const listed = read.document?.scenes?.length ? read.document.scenes : [read.scene];
  const scenes = [];
  for (const sc of listed) {
    // The open scene is in the first read; others are read by id.
    let scene = sc;
    if (sc.sceneId === read.scene.sceneId) scene = read.scene;
    else {
      const other = toolData(await call('previs_read', { nodeId, sceneId: sc.sceneId }).catch(() => null))?.scene;
      if (other?.sceneId === sc.sceneId) scene = other;
    }
    scenes.push(scene);
  }
  const total = scenes.reduce((n, sc) => n + (sc.shots || []).length, 0);
  let done = 0;
  const report = { at: new Date().toISOString(), head: read.head, scenes: [] };
  for (const scene of scenes) {
    signal?.throwIfAborted();
    const ids = { nodeId, sceneId: scene.sceneId };
    const shots = [...(scene.shots || [])].sort((a, b) => a.inUs - b.inUs);
    const entry = { sceneId: scene.sceneId, name: scene.name, revision: scene.revision, shots: [], issues: [] };
    if (!shots.length) entry.issues.push({ kind: 'empty', severity: 'block', text: '还没有镜头：加一个机位并拍一镜' });
    const actors = (scene.objects || []).filter((o) => o.kind === 'character' && o.visible !== false).slice(0, MAX_ACTORS);
    for (const shot of shots) {
      signal?.throwIfAborted();
      const camera = (scene.cameras || []).find((c) => c.id === shot.cameraId);
      const issues = shotRules(shot, camera);
      // A refused or failed check is reported, never taken as a pass.
      let unchecked = false;
      const colRaw = await call('previs_collision_check', { ...ids, startUs: shot.inUs, endUs: shot.outUs, shotId: shot.id, maxResults: 200 }).catch(() => null);
      if (!colRaw || colRaw.isError) unchecked = true;
      else issues.push(...overlapIssues(toolData(colRaw)?.events));
      if (camera) {
        const frame = 1e6 / (scene.exportSettings?.fps || 30);
        const times = [...new Set([shot.inUs, Math.round((shot.inUs + shot.outUs) / 2), Math.max(shot.inUs, shot.outUs - frame)].map(Math.round))];
        for (const a of actors) {
          const samples = [];
          for (const timeUs of times) {
            const rigRaw = await call('previs_rig_inspect', { ...ids, objectId: a.id, timeUs, cameraId: camera.id, jointIds: ['head', 'pelvis'] }).catch(() => null);
            if (!rigRaw || rigRaw.isError) { unchecked = true; continue; }
            const joints = toolData(rigRaw)?.joints || [];
            if (!joints.length) continue;
            samples.push({ timeUs, inFrame: joints.some((j) => j.screen?.inFrame) });
          }
          const f = frameIssue(a.name, a.id, samples);
          if (f) issues.push(f);
        }
      }
      if (unchecked) issues.push({ kind: 'unchecked', severity: 'warn', text: '有几项没查成：在 3D 里打开这个场次后再查一遍' });
      let thumb = null;
      if (thumbs) thumb = await thumbs({ read, scene, shot }).catch(() => null);
      issues.forEach((x, i) => { x.id = `${shot.id}:${x.kind}:${i}`; });
      entry.shots.push({ id: shot.id, name: shot.name, inUs: shot.inUs, outUs: shot.outUs, camera: camera?.name || '', thumb, issues });
      done++;
      onProgress?.({ done, total, shot: shot.name });
    }
    entry.issues.forEach((x, i) => { x.id = `${scene.sceneId}:${x.kind}:${i}`; });
    report.scenes.push(entry);
  }
  return report;
}

/** Blocking issues not accepted by the person. */
export function openBlocks(check) {
  if (!check) return [];
  const ok = check.accepted || {};
  return check.scenes.flatMap((sc) => [...sc.issues, ...sc.shots.flatMap((s) => s.issues)]).filter((x) => x.severity === 'block' && !ok[x.id]);
}

/** Render one clean frame of a shot through previs_preview, poll previs_job_status, return PNG bytes. */
export async function previewFrame(call, { read, scene, shot }, { tries = 160, wait = (ms) => new Promise((r) => setTimeout(r, ms)), onMiss } = {}) {
  // Queuing a preview is a stage command: it moves the head the next request must name. A request
  // refused for a moved head names the current one; retry once with it.
  let commandId, raw, queued;
  for (let attempt = 0; attempt < 2; attempt++) {
    commandId = randomUUID();
    raw = await call('previs_preview', { projectId: read.projectId, branchId: read.branchId, expectedHead: read.head, commandId,
      nodeId: read.nodeId, sceneId: scene.sceneId, expectedSceneRevision: scene.revision, timeUs: Math.round((shot.inUs + shot.outUs) / 2), cameraId: shot.cameraId });
    queued = toolData(raw);
    const moved = queued?.error?.details?.reason === 'head-moved' && queued.error.details.head;
    if (queued?.head) read.head = queued.head;
    if (!moved) break;
    read.head = moved;
  }
  if (raw?.isError || queued?.ok === false) { onMiss?.('refused', queued); return null; }
  const jobId = queued?.jobId || queued?.value?.jobId || queued?.value?.job?.id || queued?.job?.id;
  for (let i = 0; i < tries; i++) {
    const r = await call('previs_job_status', jobId ? { jobId } : { commandId });
    const img = (r?.content || []).find((c) => c.type === 'image' && c.data);
    if (img) return Buffer.from(img.data, 'base64');
    const st = toolData(r);
    const status = st?.status || st?.job?.status;
    if (status === 'failed' || status === 'cancelled') { onMiss?.(status, st); return null; }
    await wait(250);
  }
  onMiss?.('timeout');
  return null;
}

/**
 * 世界总览: each scene of the stage is one place of the world, with who is there, its shots and the
 * camera to show it from. Pure: built from one previs_read result.
 */
export function worldOverview(read) {
  const scenes = read?.document?.scenes?.length ? read.document.scenes : read?.scene ? [read.scene] : [];
  return scenes.map((sc) => {
    const shots = [...(sc.shots || [])].sort((a, b) => a.inUs - b.inUs);
    const objects = sc.objects || [];
    return {
      sceneId: sc.sceneId, name: sc.name, revision: sc.revision,
      people: objects.filter((o) => o.kind === 'character').map((o) => o.name),
      things: objects.filter((o) => o.kind !== 'character' && o.kind !== 'ground').length,
      shots: shots.map((x) => ({ id: x.id, name: x.name, inUs: x.inUs, outUs: x.outUs, cameraId: x.cameraId })),
      view: shots[0] ? { cameraId: shots[0].cameraId, inUs: shots[0].inUs, outUs: shots[0].outUs } : sc.cameras?.[0] ? { cameraId: sc.cameras[0].id, inUs: 0, outUs: 0 } : null,
    };
  });
}
