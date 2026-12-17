// IPC surface of the Lab. Registered from main.mjs with the app's shared services.
import fs from 'node:fs';
import path from 'node:path';
import { parseOverlay, overlayKey } from './overlay.mjs';
import { skillTarget, code2AnythingSkillFiles } from './code2anything-skills.mjs';
import { code2AnythingProvider } from '../codex-provider.mjs';
import { codexStatus } from '../codex-runtime.mjs';
import { localRenderer } from './motion-runtime.mjs';
import { LabStore } from './store.mjs';
import { projectMedia, inspectMedia } from './project-media.mjs';
import { planAll, replanStage, staleAfter, normalizeShots, setExecutor } from './plan.mjs';
import { createStageTools } from './directorx-tools.mjs';
import { run } from '../media/tools.mjs';
import { threeSpec, threeKickoff, threeKickoffShown, THREE_PACK, swaps, segmentSeconds } from './three.mjs';
import { checkStage, openBlocks, previewFrame, worldOverview, toolData } from './check3d.mjs';
import { buildFirstSegment, castFromFrames } from './build3d.mjs';
import { stageStepLabel, isBuildTool, stagePointer, pointerLabel } from './stage-steps.mjs';
import { matchTemplate, catalogLines, castPositions, importProblem, isFloorObject, fallbackSpots, settleMove } from './world3d.mjs';
import { randomUUID } from 'node:crypto';
import { createDirector } from './director-codex.mjs';
import { agentTurn, applyLedger, describeProposals } from './agent.mjs';
import { produce, estimate, route, musicJob } from './produce.mjs';
import { PLAN_STAGES } from './schema.mjs';
import { createMoss } from '../media/moss.mjs';
import { Persona } from './persona.mjs';
import { insights, recommend, STAGE_ROLE } from './recommend.mjs';
import { libraryCatalog } from './mine.mjs';
import { watchCall } from './live.mjs';
import { continuityIssues, fixContinuity } from './continuity.mjs';
import { rankArchetypes } from './recommend.mjs';
import { toFcpxml } from './fcpxml.mjs';
import { AssetStore, asCharacter } from './assets.mjs';
import { webSearch, searchModels } from '../search.mjs';
import { traceRecord } from '../trace.mjs';
import { TraceLog } from './traces.mjs';
import { listVideos, probe, ratioFor, sample, describe, visionModels, clampSource, isFootageShot, grabFrame, VIDEO_EXT } from './footage.mjs';
import { registerCut, hearClip, listenModels } from './cut-ipc.mjs';
import { TIGHTEN } from './speech.mjs';

const ROLES = ['结构', '运镜', '光效', '声音', '风格', '节奏', '题材', '表演', '转场'];

/**
 * svc: {handle, settings, net, emit, client(), tools(), resources, candStore(), dialog, shell, win(), mineRoot()}
 */
export function registerLab(svc) {
  const { handle, settings } = svc;
  const decide = svc.decide || createDirector(settings, svc.net);
  let lab = null;
  let labWs = null;
  const store = () => {
    const ws = settings.get('workspace');
    if (!lab || labWs !== ws) { lab = new LabStore(ws); labWs = ws; }
    return lab;
  };
  let mossCache = null;
  const moss = () => {
    const keys = settings.mediaKeys();
    const sig = `${settings.get('mediaBaseURL')}|${keys.join(',')}`;
    if (!keys.length) throw new Error('还没有设置生成用的 Key：在「设置 › 生成」里填一个 MossHub Key（或把对话模型提供方设为 MossHub）。');
    if (!mossCache || mossCache.sig !== sig) mossCache = { sig, m: createMoss({ base: settings.get('mediaBaseURL'), keys, fetchImpl: (u, i) => svc.net.fetch(u, i), session: 'skillslab-lab' }) };
    return mossCache.m;
  };
  let catCache = null;
  const baseCatalog = () => (catCache ||= JSON.parse(fs.readFileSync(path.join(svc.resources, 'catalog.json'), 'utf8')));
  // The bundled library plus the user's own skills, so both can be picked and recommended.
  const catalog = () => libraryCatalog(baseCatalog(), svc.resources, svc.mineRoot?.());
  let assetsObj = null;
  let assetsWs = null;
  const assets = () => {
    const ws = settings.get('workspace');
    if (!assetsObj || assetsWs !== ws) { assetsObj = new AssetStore(ws); assetsWs = ws; }
    return assetsObj;
  };
  let personaObj = null;
  let personaWs = null;
  const persona = () => {
    const ws = settings.get('workspace');
    if (!personaObj || personaWs !== ws) { personaObj = new Persona(ws); personaWs = ws; }
    return personaObj;
  };
  const learn = (kind, d) => {
    try {
      if (persona().note(kind, d)) persona().reflect({ client: svc.client(), model: settings.get('model') }).then(() => svc.emit({ type: 'persona', status: 'reflected' })).catch(() => {});
      svc.emit({ type: 'persona', status: 'noted', kind });
    } catch {}
  };
  // Full conversation traces, when the user turns them on (Settings → Data): see traces.mjs.
  const traces = new TraceLog({ workspace: () => settings.get('workspace'), enabled: () => !!settings.get('saveTraces'), version: svc.version || '' });
  const traced = (kind, meta, fn) => (id, ...args) => traces.run(id, { kind, ...meta(...args) }, () => fn(id, ...args));
  // Live "what the director is doing" lines for the bot dialog; also kept on the agent's message.
  const trace = (id, list, step, status, detail = '') => {
    const t = Date.now();
    let row = list.find((r) => r.step === step);
    if (!row) { row = { step, status, detail, t0: t }; list.push(row); }
    Object.assign(row, { status, detail: detail || row.detail });
    if (status !== 'running') row.ms = t - row.t0;
    ev(id, { stage: 'trace', step, status, detail: row.detail, ms: row.ms || 0 });
  };
  const jobs = new Map();
  // Model calls in flight per project (chat turns and re-plans), so the user can stop one.
  const calls = new Map();
  const startCall = (id) => { calls.get(id)?.abort(); const ac = new AbortController(); calls.set(id, ac); return ac; };
  const endCall = (id, ac) => { if (calls.get(id) === ac) calls.delete(id); };
  const stopped = (e, ac) => ac?.signal.aborted || e?.name === 'AbortError' || /aborted/i.test(String(e?.message));
  const ev = (id, e) => svc.emit({ type: 'lab', id, ...e });
  const prices = () => ({ priceImage: settings.get('priceImage'), priceVideoSecond: settings.get('priceVideoSecond') });

  // Recipe items that are the user's own videos carry their reverse card from the candidate folder.
  function materialize(p) {
    const entries = catalog().skills;
    return {
      ...p,
      ingredients: (p.ingredients || []).map((i) => {
        i = { ...i, target: skillTarget(entries.find(s => s.id === i.id) || i) };
        if (String(i.path || '').startsWith('mine:') && svc.mineRoot) return { ...i, abs: path.join(svc.mineRoot(), i.path.slice(5)) };
        if (i.candId) {
          try { return { ...i, _card: JSON.parse(fs.readFileSync(path.join(svc.candStore().candDir(i.candId), 'card.json'), 'utf8')) }; } catch { return { ...i, analysis: '（这条视频还在逆向中）' }; }
        }
        return i;
      }),
    };
  }

  async function plan(id, stage, instruction, tr = [], signal) {
    const s = store();
    const p = s.get(id);
    ev(id, { stage: stage || 'director', status: 'running' });
    const steps = !p.plan || !stage || stage === 'director' ? PLAN_STAGES : [stage];
    for (const st of steps) trace(id, tr, st, 'running');
    // Turn the streaming plan into progress on the trace rows: the director's line first, then
    // each shot as it is written.
    const status = (st) => tr.find((r) => r.step === st)?.status;
    const w = watchCall((e) => {
      ev(id, e);
      if (e.done || !e.detail) return;
      if (steps.length > 1) {
        if (e.at === 'director') trace(id, tr, 'director', 'running', e.detail);
        else { if (status('director') === 'running') trace(id, tr, 'director', 'done'); trace(id, tr, 'shots', 'running', e.detail); }
      } else trace(id, tr, steps[0], 'running', e.detail);
    }, { kind: 'plan', step: steps[0] });
    try {
      const cat = catalog();
      const args = { decide, project: materialize(p), catalog: cat, resources: svc.resources, persona: persona().digest(cat), motion: await motionReady(), signal, onProgress: w.onProgress };
      const next = !p.plan || !stage || stage === 'director' ? await planAll(args) : await replanStage({ ...args, stage, instruction });
      const fresh = s.get(id);
      // Characters cast from the asset library keep their identity, outfit, voice and reference.
      for (const pick of fresh.castPicks || []) {
        const cs = next.director.characters || (next.director.characters = []);
        let c = cs.find((x) => x.id === pick.id) || cs.find((x) => x.name === pick.name);
        if (!c) { c = { ...pick }; cs.push(c); }
        Object.assign(c, { name: pick.name, identity: pick.identity, wardrobe: c.wardrobe && stage === 'cast' ? c.wardrobe : pick.wardrobe, voice: pick.voice || c.voice, look: [pick.identity, c.wardrobe || pick.wardrobe].filter(Boolean).join('；'), asset: pick.asset });
        if (c.id !== pick.id) { for (const sh of next.shots) { sh.characters = (sh.characters || []).map((x) => (x === c.id ? pick.id : x)); for (const st of sh.state || []) if (st.id === c.id) st.id = pick.id; } c.id = pick.id; }
        if (pick.ref) { fresh.assets.characters[pick.id] = pick.ref; fresh.locks = { ...(fresh.locks || {}), characters: { ...(fresh.locks?.characters || {}), [pick.id]: true } }; }
      }
      fresh.plan = next;
      fresh.title = next.director.title || fresh.title;
      fresh.usage.llmCalls++;
      const touched = !stage || stage === 'director' ? PLAN_STAGES : [stage];
      for (const st of touched) fresh.stages[st] = 'done';
      for (const st of staleAfter(touched[touched.length - 1])) if (fresh.stages[st] === 'done') fresh.stages[st] = 'stale';
      if (!stage || stage === 'director' || stage === 'shots') { fresh.assets.keyframes = {}; fresh.assets.clips = {}; fresh.assets.final = null; }
      // A changed character: its reference sheet is redrawn (unless the user locked it) and the
      // shots it appears in are made again.
      const oldChars = new Map((p.plan?.director?.characters || []).map((c) => [c.id, `${c.identity}|${c.wardrobe}|${c.look}`]));
      for (const c of next.director.characters || []) {
        if (!oldChars.has(c.id) || oldChars.get(c.id) === `${c.identity}|${c.wardrobe}|${c.look}`) continue;
        if (!fresh.locks?.characters?.[c.id]) delete fresh.assets.characters[c.id];
        for (const sh of next.shots) if ((sh.characters || []).includes(c.id)) { delete fresh.assets.keyframes[sh.n]; delete fresh.assets.clips[sh.n]; }
      }
      // A camera/lighting change makes keyframes and clips of the changed shots stale; we keep the
      // files but drop the links so the next generation remakes them.
      if (['camera', 'lighting'].includes(stage)) { fresh.assets.keyframes = {}; fresh.assets.clips = {}; }
      if (stage === 'sound' && p.plan) {
        for (const shot of next.shots) {
          const before = p.plan.shots.find(s => s.n === shot.n);
          if (route(fresh, shot) === 'video' && (before?.dialogue !== shot.dialogue || before?.sfx !== shot.sfx)) {
            delete fresh.assets.clips[shot.n];
            fresh.assets.final = null;
          }
        }
        if (JSON.stringify(p.plan.director.music) !== JSON.stringify(next.director.music) && productionProject(fresh).musicMode !== 'code2anything') fresh.assets.bgm = null;
      }
      s.save(fresh);
      w.end();
      const det = planDetails(next);
      for (const st of steps) trace(id, tr, st, 'done', det[st]);
      ev(id, { stage: stage || 'director', status: 'done' });
      // Shots from the user's own footage are cut right away: it is local and free.
      if (next.shots.some((x) => isFootageShot(fresh, x) && !fresh.assets.clips[x.n]?.file) && !jobs.has(id)) { try { generate(id, { what: 'footage' }); } catch {} }
      return fresh;
    } catch (e) {
      w.end();
      for (const st of steps) if (status(st) !== 'done') trace(id, tr, st, 'failed', signal?.aborted ? '已停止' : String(e.message).slice(0, 80));
      ev(id, { stage: stage || 'director', status: 'failed', error: e.message });
      throw e;
    }
  }

  async function motionStatus() {
    const { codexInstalled, codexDownloadable, codexError } = await codexStatus().catch(err =>
      ({ codexInstalled: false, codexDownloadable: false, codexError: err.message }));
    let rendererError;
    try { localRenderer(); } catch (err) { rendererError = err.message; }
    const override = process.env.SKILLSSTUDIO_MOTION;
    const runtime = override === '1' || (override !== '0' && (codexInstalled || codexDownloadable) && !rendererError);
    return { runtime, codexInstalled, codexDownloadable, codexError, rendererInstalled: !rendererError, rendererError };
  }
  const motionReady = async () => (await motionStatus()).runtime;

  handle('lab:motionStatus', async () => ({
    ...await motionStatus(),
    authorConfigured: await code2AnythingProvider(settings).then(() => true, () => false),
  }));

  function checkExecutor(p, shot, motion) {
    if (shot.executor !== undefined && !['video', 'remotion'].includes(shot.executor)) throw Error('Use executor "video" or "remotion".');
    const target = route(p, shot);
    if ((target === 'remotion' || shot.overlay) && !motion) throw Error('Remotion is unavailable. Check the local Codex CLI, Remotion renderer and Chrome or Edge. The plan was not changed.');
    return target;
  }

  function setShot(p, n, fields, motion) {
    const sh = p.plan?.shots.find((x) => x.n === n);
    if (!sh) return false;
    const allowed = ['act', 'seconds', 'what', 'shot_size', 'camera', 'lighting', 'dialogue', 'sfx', 'music_cue', 'transition', 'characters', 'setting', 'skills', 'story', 'state', 'source', 'overlay'];
    // Names models tend to use for the picture field.
    const ALIAS = { description: 'what', picture: 'what', action: 'what', 画面: 'what', light: 'lighting', sound: 'sfx', duration: 'seconds' };
    fields = Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [ALIAS[k] || k, v]));
    const seconds = 'seconds' in fields ? Math.max(1, Math.min(15, Number(fields.seconds) || sh.seconds)) : sh.seconds;
    if ('overlay' in fields) {
      fields.overlay = parseOverlay(fields.overlay, seconds);
      if (overlayKey(fields.overlay) !== overlayKey(sh.overlay)) {
        if (p.assets.clips[n]?.base) p.assets.clips[n] = p.assets.clips[n].base;
        if (!sh.overlayId) sh.overlayId = randomUUID();
        p.assets.final = null;
      }
    }
    if (!('overlay' in fields) && sh.overlay && seconds !== sh.seconds) parseOverlay(sh.overlay, seconds);
    for (const [k, v] of Object.entries(fields || {})) if (allowed.includes(k)) sh[k] = k === 'seconds' ? Math.max(1, Math.min(15, Number(v) || sh.seconds)) : v;
    if (fields.source !== undefined) Object.assign(sh, clampSource(sh, p.footage));
    if (sh.overlay) parseOverlay(sh.overlay, sh.seconds);
    if (motion !== undefined) {
      if (fields.executor !== undefined) sh.executor = fields.executor;
      const target = checkExecutor(p, sh, motion);
      setExecutor(sh, target === 'remotion' ? 'remotion' : 'video');
    }
    // Anything visual or audible changed: this shot's media must be remade.
    if (Object.keys(fields).some((k) => ['executor', 'what', 'shot_size', 'camera', 'lighting', 'characters', 'setting', 'state', 'source'].includes(k))) delete p.assets.keyframes[n];
    if (Object.keys(fields).some((k) => (allowed.includes(k) || k === 'executor') && !['music_cue', 'transition', 'overlay'].includes(k))) {
      if (p.assets.clips[n]?.kind === 'remotion' && route(p, sh) === 'remotion') p.assets.clips[n].stale = true;
      else delete p.assets.clips[n];
    }
    return true;
  }

  function addIngredient(p, { id, role, note }) {
    const s = catalog().skills.find((x) => x.id === id);
    if (!s) throw new Error('库里没有这个技能：' + id);
    if ((p.ingredients || []).some((x) => x.id === s.id)) return null;
    const guess = s.pack === 'references' ? '结构' : s.labels?.craft?.includes('运镜') ? '运镜' : s.labels?.craft?.includes('光效') ? '光效' : s.labels?.craft?.includes('声音') ? '声音' : s.labels?.craft?.includes('转场') ? '转场' : '风格';
    p.ingredients.push({ id: s.id, target: skillTarget(s), kind: s.pack === 'references' ? 'video' : 'skill', path: s.path, title: s.title || s.name, role: ROLES.includes(role) ? role : guess, note: note || '', preview: s.preview || null });
    return s;
  }

  handle('lab:list', () => store().list());
  function productionProject(p) {
    const backend = settings.get('musicBackend');
    return ['video', 'code2anything'].includes(backend) ? { ...p, musicMode: backend } : p;
  }
  handle('lab:get', (id) => productionProject(store().get(id)));
  function referencesFor(project) {
    const refs = [];
    for (const item of project.ingredients || []) {
      if (!item.candId) continue;
      try {
        const candidates = svc.candStore();
        const root = path.resolve(candidates.candDir(item.candId));
        const media = candidates.read(item.candId).media?.file;
        if (!media) continue;
        const file = path.resolve(root, media);
        if (file.startsWith(root + path.sep) && fs.existsSync(file)) refs.push({ file, title: item.title, role: item.role });
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return refs;
  }
  handle('lab:media', (id, request) => {
    const project = store().get(id);
    return inspectMedia(projectMedia({ project, store: store(), ffmpeg: svc.tools().ffmpeg, references: referencesFor(project) }), request);
  });
  handle('lab:create', ({ brief, duration, ratio, ingredients, footage, mode, cut } = {}) => {
    const items = (footage || []).map((f) => picked.get(f)).filter(Boolean);
    const p = store().create({ brief: String(brief || ''), duration: Number(duration) || 60, ratio: ratio || (items.length ? ratioFor(items) : '16:9') });
    if (items.length) p.footage = footageEntries([], items);
    // A film cut from the user's own footage: pick, cut the pauses, package (cut-ipc.mjs).
    if (items.length && mode === 'cut') {
      p.mode = 'cut';
      p.cut = { tighten: TIGHTEN[cut?.tighten] ? cut.tighten : 'tight', pkg: String(cut?.pkg || 'talk'), fixes: {}, pick: null };
    }
    for (const id of ingredients || []) { const s = addIngredient(p, { id }); if (s) learn('skill', { id: s.id, title: s.title || s.name, project: p.id }); }
    learn('experiment', { project: p.id });
    return store().save(p);
  });
  // ---------- 3D: replicate a long-video case, or build a world ----------
  // The experiment keeps what the person chose (p.three); the Director reads it in its digest and
  // builds the stage with the 3D tools. Nothing is generated or paid for here.
  handle('lab:create3d', async (a = {}) => {
    const spec = threeSpec(a);
    if (spec.mode === 'replicate') {
      const s = catalog().skills.find((x) => x.id === spec.case && x.pack === THREE_PACK);
      if (!s) throw new Error('没有这条 3D 长视频案例：' + spec.case);
      // A case whose whole film has a white model (longform.coverage "full") is replicated from
      // that full clip; otherwise from the 10 s excerpt in its preview.
      const lf = s.longform?.coverage === 'full' && s.longform.tracks?.whitebox ? s.longform : null;
      const [w, hgt] = String(lf?.stats?.resolution || '').split('x').map(Number);
      const p = store().create({ brief: spec.story || `复刻「${s.title}」`, duration: lf ? Math.ceil(lf.fullDuration) : spec.duration || 10, ratio: w && hgt && w < hgt ? '9:16' : '16:9' });
      addIngredient(p, { id: s.id });
      p.three = { ...spec, title: s.title, reference: null, ...(lf ? { full: { seconds: lf.fullDuration, segments: lf.segmentCount, shots: lf.shotCount } } : {}) };
      // The Director rebuilds the stage from the white-model clip, which the stage's file picker
      // opens to (reference/). A preview is original | white model side by side: keep the right half.
      const source = lf ? lf.tracks.whitebox : s.preview?.video;
      if (source && svc.previewFile) {
        try {
          const src = await svc.previewFile(source);
          const dir = path.join(store().dir(p.id), 'reference');
          fs.mkdirSync(dir, { recursive: true });
          const out = path.join(dir, `${s.id}-whitebox${lf ? '-full' : ''}.mp4`);
          if (lf) fs.copyFileSync(src, out);
          else await run(await ff(), ['-v', 'error', '-y', '-i', src, '-vf', 'crop=trunc(iw/4)*2:ih:trunc(iw/4)*2:0', '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out]);
          p.three.reference = path.basename(out);
        } catch (e) { p.three.referenceError = String(e.message || e).slice(0, 200); }
      }
      learn('skill', { id: s.id, title: s.title || s.name, project: p.id });
      learn('experiment', { project: p.id });
      return { ...store().save(p), kickoff: threeKickoff(p), kickoffShown: threeKickoffShown(p) };
    }
    const p = store().create({ brief: spec.story || `搭一个世界：${spec.places.map((x) => x.name).join('、')}`, duration: spec.duration || 60, ratio: spec.ratio || '16:9' });
    p.three = spec;
    learn('experiment', { project: p.id });
    return { ...store().save(p), kickoff: threeKickoff(p), kickoffShown: threeKickoffShown(p) };
  });
  // ---------- 3D: 预演检查 ----------
  // Reads the experiment's stage with its own tools (no model call), keeps the report on p.check,
  // and one clean frame per shot under check/. Accepting an issue ("这样也行") is kept per issue id.
  const checking = new Map();
  handle('lab:check3d', async (id) => {
    if (!svc.ensureDirectorX) throw new Error('3D 导演台不可用。');
    if (checking.has(id)) throw new Error('正在检查，稍等。');
    const ac = new AbortController();
    checking.set(id, ac);
    const stage = createStageTools(svc.ensureDirectorX, id, { signal: ac.signal });
    const call = (name, args) => stage.callTool(name, args);
    const dir = path.join(store().dir(id), 'check');
    ev(id, { stage: 'check', status: 'running', done: 0, total: 0 });
    // The stage renders only the scene it shows; shots of other scenes keep their last frame.
    const lastThumbs = new Map((store().get(id).check?.scenes || []).flatMap((sc) => sc.shots.map((x) => [x.id, x.thumb])).filter(([, t]) => t));
    try {
      fs.mkdirSync(dir, { recursive: true });
      const report = await checkStage(call, {
        signal: ac.signal,
        onProgress: (x) => ev(id, { stage: 'check', status: 'running', ...x }),
        thumbs: async (ctx) => {
          if (ctx.scene.sceneId !== ctx.read.scene.sceneId) return lastThumbs.get(ctx.shot.id) || null;
          const png = await previewFrame(call, ctx, { onMiss: (why, st) => console.warn('预演检查: no frame for', ctx.shot.id, why, JSON.stringify(st || '').slice(0, 300)) });
          if (!png) return null;
          const name = `${String(ctx.shot.id).replace(/[^A-Za-z0-9._-]/g, '_')}.png`;
          fs.writeFileSync(path.join(dir, name), png);
          return store().rel(id, 'check', name);
        },
      });
      const p = store().get(id);
      // Keep acceptances of issues that are still there.
      const before = p.check?.accepted || {};
      const ids = new Set(report.scenes.flatMap((sc) => [...sc.issues, ...sc.shots.flatMap((x) => x.issues)]).map((x) => x.id));
      report.accepted = Object.fromEntries(Object.entries(before).filter(([k]) => ids.has(k)));
      p.check = report;
      store().save(p);
      ev(id, { stage: 'check', status: 'done', blocks: openBlocks(report).length });
      return report;
    } catch (e) {
      ev(id, { stage: 'check', status: 'failed', error: String(e.message || e).slice(0, 200) });
      throw e;
    } finally {
      checking.delete(id);
      await stage.close().catch(() => {});
    }
  });
  // 世界总览: the places (scenes) of the experiment's stage, who is in each, their shots, one frame each.
  handle('lab:world3d', async (id) => {
    if (!svc.ensureDirectorX) throw new Error('3D 导演台不可用。');
    const stage = createStageTools(svc.ensureDirectorX, id, {});
    const call = (name, args) => stage.callTool(name, args);
    try {
      const read = toolData(await call('previs_read', {}));
      if (!read?.scene) throw new Error('读不到 3D 场景，先打开一次 3D 导演台。');
      const places = worldOverview(read);
      const dir = path.join(store().dir(id), 'world');
      fs.mkdirSync(dir, { recursive: true });
      // The stage renders only the scene it shows; other places keep their last frame.
      const before = new Map((store().get(id).world?.places || []).map((x) => [x.sceneId, x.thumb]));
      for (const pl of places) {
        if (before.get(pl.sceneId)) pl.thumb = before.get(pl.sceneId);
        if (!pl.view) continue;
        const png = pl.sceneId === read.scene.sceneId ? await previewFrame(call, { read, scene: { sceneId: pl.sceneId, revision: pl.revision }, shot: pl.view }).catch(() => null) : null;
        if (!png) continue;
        const name = `${String(pl.sceneId).replace(/[^A-Za-z0-9._-]/g, '_')}.png`;
        fs.writeFileSync(path.join(dir, name), png);
        pl.thumb = store().rel(id, 'world', name);
      }
      const p = store().get(id);
      p.world = { at: new Date().toISOString(), places };
      store().save(p);
      return p.world;
    } finally { await stage.close().catch(() => {}); }
  });
  // Open the stage on one place: focus the view, then switch its scene.
  async function openScene(id, sceneId) {
    if (!svc.ensureDirectorX) throw new Error('3D 导演台不可用。');
    await svc.ensureDirectorX(id, { focus: true });
    let stage = createStageTools(svc.ensureDirectorX, id, {});
    try {
      const read = toolData(await stage.callTool('previs_read', {}));
      if (read?.scene && read.scene.sceneId !== sceneId) {
        const r = await stage.callTool('previs_view_control', { projectId: read.projectId, branchId: read.branchId, nodeId: read.nodeId, sceneId: read.scene.sceneId, control: { action: 'scene', to: String(sceneId) } }).catch((e) => ({ isError: true, error: e }));
        if (r?.isError) {
          // Changing the active scene revokes this tool session's lease, so the reply to the very call
          // that switched it can fail. Read again in a new session to see where the stage is.
          await stage.close().catch(() => {});
          let now = null;
          for (let i = 0; i < 6 && now?.scene?.sceneId !== sceneId; i++) {
            await new Promise((r) => setTimeout(r, 300));
            const again = createStageTools(svc.ensureDirectorX, id, {});
            try { now = toolData(await again.callTool('previs_read', {})); } catch { now = null; } finally { await again.close().catch(() => {}); }
          }
          if (now?.scene?.sceneId !== sceneId) throw new Error('切换场次失败，请在 3D 里点场次标签切换。');
        }
      }
      return { open: true };
    } finally { await stage.close().catch(() => {}); }
  }
  handle('lab:openScene', (id, sceneId) => openScene(id, sceneId));
  // Play a built scene through its shot cameras, from the start.
  handle('lab:playScene', async (id, sceneId) => {
    await openScene(id, sceneId);
    const stage = createStageTools(svc.ensureDirectorX, id, {});
    try {
      const read = toolData(await stage.callTool('previs_read', {}));
      const at = { projectId: read.projectId, branchId: read.branchId, nodeId: read.nodeId, sceneId: read.scene.sceneId };
      for (const control of [{ action: 'view', mode: 'film' }, { action: 'seek', timeUs: 0 }, { action: 'play' }]) {
        const r = await stage.callTool('previs_view_control', { ...at, control });
        if (r?.isError) throw new Error('导演台没能播放：' + JSON.stringify(toolData(r)).slice(0, 120));
      }
      return { playing: true };
    } finally { await stage.close().catch(() => {}); }
  });

  // ---------- 3D: 复刻第 1 段 ----------
  // Without a model call: import the prepared white-model clip (for a whole film, only its first
  // segment), analyse it on the stage, build it as a new scene in front of the person and switch
  // to it. The Director takes over from there. Progress goes out as {stage:'build3d', step}.
  const building = new Map();
  const BUILD_STEP = { import: 'import3d', analyze: 'analyze3d', cast: 'cast3d', build: 'build3d', show: 'show3d' };
  handle('lab:build3d', async (id, { shown, segment: want = 1, batch = false } = {}) => {
    if (!svc.ensureDirectorX) throw new Error('3D 导演台不可用。');
    if (building.has(id)) throw new Error('正在搭，稍等。');
    let p = store().get(id);
    const t = p.three;
    if (t?.mode !== 'replicate' || !t.reference) throw new Error('这个实验没有准备好的参考片。');
    const segment = Math.max(1, Math.min(t.full?.segments || 1, Math.trunc(Number(want)) || 1));
    const ac = new AbortController();
    building.set(id, ac);
    if (shown) { p.chat.push({ role: 'user', text: String(shown).slice(0, 200), at: new Date().toISOString() }); store().save(p); }
    // The same live step rows as a Director turn: 导入参考片 → 分析镜头 → 搭白模 → 切过去.
    const rows = [];
    let current = null;
    const step = (name, extra = {}) => {
      const key = BUILD_STEP[name];
      const detail = name === 'analyze' && extra.seconds ? `${extra.seconds} 秒` : name === 'analyze' && Number.isFinite(extra.progress) ? `${Math.round(extra.progress * 100)}%`
        : name === 'build' && extra.shots ? `${extra.shots} 镜，逐件摆出来` : name === 'cast' ? (extra.error ? `没认出：${extra.error}` : extra.missed ? '没认出人物' : '看每镜谁站在哪') : '';
      if (current && current !== key) trace(id, rows, current, 'done');
      current = key;
      trace(id, rows, key, 'running', detail);
      ev(id, { stage: 'build3d', status: 'running', step: name, ...extra });
    };
    const finish = (status) => { if (current) trace(id, rows, current, status); current = null; return rows.map(({ step, status, detail, ms }) => ({ step, status, detail, ms })); };
    let stage;
    try {
      step('import');
      // A whole film is built a segment at a time: cut that segment so the analysis covers only it.
      const dir = path.join(store().dir(id), 'reference');
      const len = segmentSeconds(t);
      if (len) {
        const start = (segment - 1) * len, take = segment === t.full.segments ? t.full.seconds - start : Math.min(len, t.full.seconds - start);
        if (!(take > 0.5)) throw new Error(`整片只有 ${t.full.segments} 段。`);
        const seg = `${t.reference.replace(/-full\.mp4$/, '').replace(/\.mp4$/, '')}-seg${String(segment).padStart(2, '0')}.mp4`;
        const out = path.join(dir, seg);
        if (!fs.existsSync(out)) await run(await ff(), ['-v', 'error', '-y', '-ss', String(start), '-i', path.join(dir, t.reference), '-t', String(Math.round(take * 100) / 100), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', out]);
        p = store().get(id);
        p.three.nextPick = seg;
        store().save(p);
      } else if (segment !== 1) throw new Error('这条案例只有一段。');
      stage = createStageTools(svc.ensureDirectorX, id, { signal: ac.signal });
      const clip = path.join(dir, store().get(id).three.nextPick || t.reference);
      // One frame per shot to a vision model, which says who stands where (white models have no
      // faces for the stage's own analysis). Without a key or a model the build goes on without it.
      const cast = async (shots) => {
        const m = moss();
        // Reading poses off white models needs a strong vision model; a fast one comes after.
        const avail = await m.availableModels().catch(() => []);
        const strong = ['gemini-4-carbon', 'claude-sonnet-5-5', 'gemini-3.8-flash', 'claude-opus-5-5'].filter((x) => !avail.length || avail.includes(x));
        const models = [...new Set([...strong, ...visionModels(settings, avail)])];
        // The case's own notes on who is in it (by look and place), so the cast gets real names.
        const caption = t.full ? `longform/${t.case}/segments/SEG_${String(segment).padStart(2, '0')}/caption_v3.json` : null;
        let subjects = [];
        try {
          const text = caption ? await svc.readLongform?.(caption) : fs.readFileSync(path.join(svc.resources, 'skills', THREE_PACK, t.case, 'caption_v3.json'), 'utf8');
          subjects = (JSON.parse(text || '{}').audit?.subjects || []).slice(0, 12).map((x) => ({ appearance: String(x.appearance || '').slice(0, 200), anchor: String(x.anchor || '').slice(0, 120) }));
        } catch { subjects = []; }
        const f = await ff();
        const frames = [];
        for (const [i, shot] of shots.entries()) {
          const png = path.join(dir, '.frames', `seg${segment}-shot${i + 1}.jpg`);
          await grabFrame(f, clip, (shot.keyframeUs ?? (shot.startUs + shot.endUs) / 2) / 1e6, png);
          frames.push(fs.readFileSync(png).toString('base64'));
        }
        fs.rmSync(path.join(dir, '.frames'), { recursive: true, force: true });
        let last;
        const until = Date.now() + 60_000;
        for (const model of models.slice(0, 3)) {
          if (Date.now() > until) break;
          try {
            const people = await castFromFrames(async ({ system, user, images }) => (await m.chatJSON({ model, system, user, images, maxTokens: 4000, signal: AbortSignal.any([ac.signal, AbortSignal.timeout(Math.max(5_000, until - Date.now()))]) })).json, frames, { subjects });
            if (people) return people;
          } catch (e) { if (ac.signal.aborted) throw e; last = e; }
        }
        if (last) throw last;
        return null;
      };
      const built = await buildFirstSegment((name, args) => stage.callTool(name, args), {
        cast,
        title: `${String(t.title || t.case).replace(/（全片白模）$/, '')}${t.full ? ` · 第 ${segment} 段` : ''}`,
        signal: ac.signal,
        onStep: step,
        show: async () => {
          // The Lab opens the stage the usual way, so its layout follows; give it a moment.
          svc.emit({ type: 'directorx:show', projectId: id });
          await new Promise((r) => setTimeout(r, 1200));
        },
      });
      await stage.close().catch(() => {});
      stage = null;
      step('show', { shots: built.shots });
      await openScene(id, built.sceneId);
      p = store().get(id);
      delete p.three.nextPick;
      const done = { segment, sceneId: built.sceneId, name: built.name, shots: built.shots, seconds: built.seconds, at: new Date().toISOString() };
      p.three.segments = [...(p.three.segments || []).filter((x) => x.segment !== segment), done].sort((a, b) => a.segment - b.segment);
      p.three.built = done;
      const have = new Set(p.three.segments.map((x) => x.segment));
      const next = t.full ? (Array.from({ length: t.full.segments }, (_, i) => i + 1).find((n) => n > segment && !have.has(n)) ?? Array.from({ length: t.full.segments }, (_, i) => i + 1).find((n) => !have.has(n)) ?? null) : null;
      const swapped = (t.roles || []).some((r) => r.to) || t.scene?.to;
      // In a run of segments only the last one asks what next.
      if (batch) p.chat.push({ role: 'agent', at: new Date().toISOString(), trace: finish('done'),
        text: `第 ${segment} 段搭好了：${built.shots} 镜、${built.seconds} 秒${built.actors ? `、${built.actors} 个人物` : ''}。` });
      else p.chat.push({
        role: 'agent', at: new Date().toISOString(), trace: finish('done'),
        text: `${t.full ? `第 ${segment} 段` : '白模'}搭好了：${built.shots} 镜、${built.seconds} 秒${built.actors ? `、${built.actors} 个人物` : ''}，导演台已经切到新场次「${built.name}」。${built.actors ? '人物位置、运镜和切点照原片摆的。' : '这段没认出人物，先摆了每镜的机位和切点，人物可以让导演补上。'}`,
        ask: { question: '接下来？', options: [
          { label: '放一遍看看', why: '按原片的机位和切点播这一段', run: 'play3d', sceneId: built.sceneId },
          { label: '逐镜查穿模，对照原片修走位', why: '导演用 3D 工具一镜一镜检查，修掉明显的问题' },
          ...(swapped ? [{ label: '按我的替换给人物和场景改名换样', why: swaps(t) }] : []),
          ...(next ? [{ label: `接着搭第 ${next} 段`, why: `整片 ${t.full.segments} 段，一段一段来`, run: 'build3d', segment: next }] : []),
        ] },
      });
      store().save(p);
      ev(id, { stage: 'build3d', status: 'done', ...p.three.built });
      return p.three.built;
    } catch (e) {
      const text = String(e?.message || e).slice(0, 300);
      const halted = ac.signal.aborted;
      p = store().get(id);
      delete p.three?.nextPick;
      p.chat.push({ role: 'agent', at: new Date().toISOString(), trace: finish('failed'), error: !halted, stopped: halted,
        text: halted ? '已停止。' : `没搭成：${text}`,
        ...(halted ? {} : { ask: { question: '换个办法？', options: [
          { label: '再试一次', why: '重新导入、分析和搭建', run: 'build3d', segment },
          { label: `让导演一步步搭第 ${segment} 段`, why: '导演用 3D 工具自己导入、分析和重建' }] } }) });
      store().save(p);
      ev(id, { stage: 'build3d', status: 'failed', text });
      throw new Error(text);
    } finally {
      building.delete(id);
      await stage?.close().catch(() => {});
    }
  });
  // ---------- 3D: 搭世界 ----------
  // Without a Director turn: each place becomes a scene imported from the cloud scene library
  // (closest template by name, else a quick model pick, else blank terrain), renamed to the place,
  // and built in front of the person; the cast stands in the first place. The Director takes over.
  handle('lab:buildWorld', async (id, { shown } = {}) => {
    if (!svc.ensureDirectorX) throw new Error('3D 导演台不可用。');
    if (building.has(id)) throw new Error('正在搭，稍等。');
    let p = store().get(id);
    const t = p.three;
    if (t?.mode !== 'world') throw new Error('这个实验不是搭世界。');
    const places = (t.places?.length ? t.places : [{ name: String(t.story || '世界').slice(0, 12), look: t.story || '' }]).slice(0, 4);
    const people = (t.people || []).slice(0, 8);
    const ac = new AbortController();
    building.set(id, ac);
    if (shown) { p.chat.push({ role: 'user', text: String(shown).slice(0, 200), at: new Date().toISOString() }); store().save(p); }
    const rows = [];
    let current = null;
    const step = (key, detail = '') => { if (current && current !== key) trace(id, rows, current, 'done'); current = key; trace(id, rows, key, 'running', detail); };
    const finish = (status) => { if (current) trace(id, rows, current, status); current = null; return rows.map(({ step, status, detail, ms }) => ({ step, status, detail, ms })); };
    const session = async (fn) => {
      const stage = createStageTools(svc.ensureDirectorX, id, { signal: ac.signal });
      const call = async (name, args, fallback) => {
        const r = await stage.callTool(name, args);
        const d = toolData(r);
        if (r?.isError || d?.ok === false) throw new Error(`${fallback}：${importProblem(d?.error?.reason || d?.error?.code || d?.message || JSON.stringify(d))}`);
        return d;
      };
      try { return await fn(call); } finally { await stage.close().catch(() => {}); }
    };
    const scope = (r) => ({ projectId: r.projectId, branchId: r.branchId, nodeId: r.nodeId, sceneId: r.scene.sceneId, expectedHead: r.head, expectedSceneRevision: r.scene.revision, commandId: randomUUID() });
    try {
      step('3d:选布景#0');
      const entries = await session(async (call) => (await call('previs_cinemap_catalog', { library: 'cloud', limit: 100 }, '读不到布景库')).entries || []);
      if (!entries.length) throw new Error('布景库是空的。');
      const picks = places.map((pl) => matchTemplate(pl, entries)?.entry || null);
      // Places no name matched: one quick model pick from the catalogue, else blank terrain.
      if (picks.some((x) => !x)) {
        const lost = places.filter((_, i) => !picks[i]);
        try {
          const m = moss();
          const avail = await m.availableModels().catch(() => []);
          const models = ['gemini-3.8-flash', 'gemini-4-carbon', 'claude-sonnet-5-5'].filter((x) => !avail.length || avail.includes(x));
          for (const model of models.slice(0, 2)) {
            try {
              const { json } = await m.chatJSON({ model, maxTokens: 800, signal: AbortSignal.any([ac.signal, AbortSignal.timeout(25_000)]),
                system: '你在给一个 3D 预演挑布景。只从给出的布景 id 里选。',
                user: `地点：\n${lost.map((pl) => `- ${pl.name}${pl.look ? `（${pl.look}）` : ''}`).join('\n')}${t.story ? `\n故事：${t.story}` : ''}\n\n布景（id｜名字｜类型｜说明）：\n${catalogLines(entries)}\n\n为每个地点选一个最接近的布景，只回 JSON：{"picks":[{"place":"地点名","id":"布景 id"}]}` });
              for (const x of json?.picks || []) {
                const i = places.findIndex((pl, k) => !picks[k] && pl.name === x?.place);
                const e = entries.find((en) => en.id === x?.id && en.importable !== false);
                if (i >= 0 && e) picks[i] = e;
              }
              break;
            } catch (e) { if (ac.signal.aborted) throw e; }
          }
        } catch (e) { if (ac.signal.aborted) throw e; }
        const blank = entries.find((e) => e.id === 'blank_terrain');
        for (let i = 0; i < picks.length; i++) picks[i] ||= blank || entries[0];
      }
      trace(id, rows, '3d:选布景#0', 'running', places.map((pl, i) => `${pl.name} → ${String(picks[i].name).replace(/ · .*$/, '')}`).join('；').slice(0, 80));
      // The person watches each place go up.
      svc.emit({ type: 'directorx:show', projectId: id });
      await new Promise((r) => setTimeout(r, 1200));
      const made = [];
      for (const [i, pl] of places.entries()) {
        ac.signal.throwIfAborted();
        step(`3d:搭「${String(pl.name).slice(0, 12)}」#${i + 1}`, String(picks[i].name).replace(/ · .*$/, ''));
        const imported = await session(async (call) => {
          const r = await call('previs_read', {}, '读不到 3D 场景');
          return call('previs_import_cinemap', { ...scope(r), templateId: picks[i].id, ...(picks[i].source ? { source: picks[i].source } : {}) }, `「${pl.name}」的布景没导进来`);
        });
        if (!imported?.sceneId) throw new Error(`「${pl.name}」的布景没导进来。`);
        await openScene(id, imported.sceneId);
        await session(async (call) => {
          const r = await call('previs_read', {}, '读不到 3D 场景');
          if (r.scene.sceneId !== imported.sceneId) throw new Error('没能切到新场次。');
          await call('previs_apply', { ...scope(r), operations: [{ op: 'scene.rename', name: String(pl.name).slice(0, 120) }] }, '场次没改名');
          if (i > 0 || !people.length) return;
          step('3d:放人物#9', people.map((x) => x.name).join('、').slice(0, 60));
          const spots = castPositions(r.scene, people.length, { open: true });
          const floors = new Set((r.scene.objects || []).filter(isFloorObject).map((o) => o.id));
          const frameUs = Math.round(1e6 / (r.scene.exportSettings?.fps || 30));
          for (const [k, person] of people.entries()) {
            const now = await call('previs_read', {}, '读不到 3D 场景');
            const added = await call('previs_object_add', { ...scope(now), kind: 'character', name: String(person.name).slice(0, 120), position: spots[k] }, `「${person.name}」没放上去`);
            const actorId = added?.objectId || added?.objectIds?.[0]
              || (await call('previs_read', {}, '读不到 3D 场景')).scene.objects.filter((o) => o.kind === 'character' && o.name === String(person.name).slice(0, 120)).at(-1)?.id;
            // Stand on the ground, not in it, and not inside a wall or a car: lift out of the
            // ground, or try the next spot around, a few times at most.
            const tries = fallbackSpots(spots[k]);
            let at = tries[0];
            for (let n = 0, next = 1; actorId && n < 8; n++) {
              const here = await call('previs_read', {}, '读不到 3D 场景');
              const scan = await call('previs_collision_check', { nodeId: here.nodeId, sceneId: here.scene.sceneId, startUs: 0, endUs: frameUs, actorIds: [actorId], minDepthM: 0.02, maxResults: 50 }, '查穿模失败').catch(() => null);
              const what = settleMove(scan?.events, floors);
              if (what.ok || !scan) break;
              const offset = what.lift ? [0, what.lift, 0] : next < tries.length ? [tries[next][0] - at[0], 0, tries[next][2] - at[2]] : null;
              if (!offset) break;
              if (!what.lift) at = tries[next++];
              await call('previs_object_transform', { ...scope(here), objectIds: [actorId], space: 'WORLD', action: { kind: 'translate', offset } }, `「${person.name}」挪不动`);
            }
            await new Promise((res) => setTimeout(res, 450));
          }
        });
        made.push({ place: pl.name, sceneId: imported.sceneId, template: picks[i].id, templateName: picks[i].name, objects: imported.objects || 0 });
        // Let this place finish landing before the next one is imported.
        if (i < places.length - 1) await new Promise((res) => setTimeout(res, 3000));
      }
      step('show3d');
      if (made.length > 1) await openScene(id, made[0].sceneId);
      // End on the cast, with the place around them.
      if (people.length) await session(async (call) => {
        const r = await call('previs_read', {}, '读不到 3D 场景');
        const cast = (r.scene.objects || []).filter((o) => o.kind === 'character').map((o) => o.id);
        if (cast.length) await call('previs_view_control', { projectId: r.projectId, branchId: r.branchId, nodeId: r.nodeId, sceneId: r.scene.sceneId, control: { action: 'frame', objectIds: cast.slice(0, 64) } }, '导演台没对准人物');
      }).catch(() => {});
      p = store().get(id);
      p.three.worldScenes = made;
      p.three.built = { sceneId: made[0].sceneId, name: made[0].place, at: new Date().toISOString() };
      const first = made[0].place;
      p.chat.push({ role: 'agent', at: new Date().toISOString(), trace: finish('done'),
        text: `搭好了 ${made.length} 个地点：${made.map((x) => `「${x.place}」（${String(x.templateName).replace(/ · .*$/, '')}）`).join('、')}。${people.length ? `${people.map((x) => x.name).join('、')}先站在「${first}」。` : ''}导演台停在「${first}」。`,
        ask: { question: '接下来？', options: [
          { label: `在「${first}」排第一场戏`, why: '导演按故事给人物走位、摆机位' },
          { label: '换一个布景', why: '告诉导演哪个地点不像，换成别的' },
          ...(people.length ? [] : [{ label: '加几个人物', why: '说说谁在这里' }]),
        ] } });
      store().save(p);
      ev(id, { stage: 'buildWorld', status: 'done' });
      return made;
    } catch (e) {
      const halted = ac.signal.aborted;
      const text = String(e?.message || e).slice(0, 300);
      p = store().get(id);
      p.chat.push({ role: 'agent', at: new Date().toISOString(), trace: finish('failed'), error: !halted, stopped: halted,
        text: halted ? '已停止。' : `没搭成：${text}`,
        ...(halted ? {} : { ask: { question: '换个办法？', options: [
          { label: '再试一次', why: '重新挑布景、导入、放人物', run: 'buildWorld' },
          { label: '让导演一步步搭', why: '导演用 3D 工具自己找布景和摆放' }] } }) });
      store().save(p);
      ev(id, { stage: 'buildWorld', status: 'failed', text });
      throw new Error(text);
    } finally { building.delete(id); }
  });
  handle('lab:checkAccept', (id, issueId, accepted = true) => {
    const p = store().get(id);
    if (!p.check) throw new Error('还没有检查过。');
    p.check.accepted = { ...(p.check.accepted || {}) };
    if (accepted) p.check.accepted[String(issueId)] = true;
    else delete p.check.accepted[String(issueId)];
    return store().save(p).check;
  });

  handle('lab:update', async (id, patch = {}) => {
    const fields = patch.shot?.fields;
    const motion = fields?.executor !== undefined || fields?.source !== undefined ? await motionReady() : undefined;
    const p = store().get(id);
    if (patch.brief !== undefined) p.brief = String(patch.brief);
    if (patch.duration !== undefined) p.duration = Math.max(5, Math.min(600, Number(patch.duration) || p.duration));
    if (patch.ratio && ['16:9', '9:16', '1:1'].includes(patch.ratio)) p.ratio = patch.ratio;
    if (patch.note !== undefined) p.note = String(patch.note);
    if (patch.shot) setShot(p, Number(patch.shot.n), fields, motion);
    if (patch.director && p.plan) Object.assign(p.plan.director, patch.director);
    if (patch.editPrefs) p.editPrefs = { ...(p.editPrefs || {}), ...Object.fromEntries(Object.entries(patch.editPrefs).filter(([k]) => ['beats', 'exposure', 'trimHead', 'levels'].includes(k)).map(([k, v]) => [k, !!v])) };
    return store().save(p);
  });
  // ---------- the user's own footage ----------
  // Paths come only from the open dialog (kept here with what probing found), never from the page.
  const picked = new Map();
  const ff = async () => {
    if (!svc.tools().ffmpeg && svc.needFfmpeg) await svc.needFfmpeg();
    const f = svc.tools().ffmpeg;
    if (!f) throw new Error('需要 ffmpeg 才能读视频，正在下载，稍后再试。');
    return f;
  };
  async function pickFootage({ folder } = {}) {
    const r = await svc.dialog.showOpenDialog(svc.win(), folder
      ? { properties: ['openDirectory'] }
      : { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'mts', 'm2ts', '3gp'] }] });
    if (r.canceled || !r.filePaths?.length) return [];
    const files = (folder ? listVideos(r.filePaths[0]) : r.filePaths.filter((f) => VIDEO_EXT.test(f))).slice(0, 300);
    const f = await ff();
    const out = [];
    for (const file of files) {
      try {
        const info = await probe(f, file);
        const item = { path: file, name: path.basename(file), size: fs.statSync(file).size, ...info };
        picked.set(file, item);
        out.push(item);
      } catch {}
    }
    return out;
  }
  function footageEntries(have, items) {
    const out = [...have];
    let n = Math.max(0, ...have.map((x) => Number(String(x.id).slice(1)) || 0));
    for (const it of items) {
      if (out.some((x) => x.path === it.path)) continue;
      out.push({ id: `f${++n}`, path: it.path, name: it.name, size: it.size, duration: it.duration, w: it.w, h: it.h, fps: it.fps, audio: it.audio, shotAt: it.shotAt, status: 'new' });
    }
    // Shooting order first, so the list reads like the trip.
    return out.sort((a, b) => String(a.shotAt || a.name).localeCompare(String(b.shotAt || b.name)));
  }
  handle('lab:pickFootage', (opts) => pickFootage(opts));
  handle('lab:addFootage', async (id, opts = {}) => {
    const items = await pickFootage(opts);
    const p = store().get(id);
    if (items.length) p.footage = footageEntries(p.footage || [], items);
    return store().save(p);
  });
  handle('lab:removeFootage', (id, fid) => {
    const p = store().get(id);
    p.footage = (p.footage || []).filter((f) => f.id !== fid);
    return store().save(p);
  });
  // Look at every clip not looked at yet: frames, a stretch of sound, and what a vision model saw.
  const analyzing = new Map();
  handle('lab:analyzeFootage', (id) => {
    if (analyzing.has(id)) return analyzing.get(id);
    const run = traces.run(id, { kind: 'footage' }, async () => {
      const s = store();
      const todo = (s.get(id).footage || []).filter((f) => f.status !== 'done');
      if (!todo.length) return s.get(id);
      const f = await ff();
      const m = moss();
      const avail = await m.availableModels().catch(() => []);
      const models = visionModels(settings, avail);
      const cutMode = s.get(id).mode === 'cut';
      const ears = listenModels(settings, avail);
      const put = (fid, patch) => { const x = s.get(id); const it = (x.footage || []).find((y) => y.id === fid); if (it) Object.assign(it, patch); s.save(x); };
      let i = 0;
      await Promise.all(Array.from({ length: Math.min(3, todo.length) }, async () => {
        while (i < todo.length) {
          const it = todo[i++];
          ev(id, { stage: 'footage', item: it.id, status: 'running', name: it.name });
          try {
            const dir = s.rel(id, 'footage', it.id);
            const smp = await sample(f, it.path, it, s.abs(dir));
            const frames = smp.frames.map((x) => ({ t: x.t, file: path.join(dir, path.basename(x.file)) }));
            put(it.id, { frames, meanDb: smp.meanDb, status: 'looking' });
            const desc = await describe({ moss: m, models, name: it.name, info: it, frames: smp.frames, wav: smp.wav, meanDb: smp.meanDb });
            // Cutting your own footage: where the talk is and what is said, to the hundredth of a second.
            const talk = cutMode ? await hearClip({ ffmpeg: f, moss: m, models: ears, clip: it, dir: s.abs(dir) }) : {};
            put(it.id, { desc, ...talk, status: 'done', error: '' });
            ev(id, { stage: 'footage', item: it.id, status: 'done', detail: desc.summary });
          } catch (e) {
            put(it.id, { status: 'failed', error: String(e.message).slice(0, 200) });
            ev(id, { stage: 'footage', item: it.id, status: 'failed', error: e.message });
          }
        }
      }));
      return s.get(id);
    }).finally(() => analyzing.delete(id));
    analyzing.set(id, run);
    return run;
  });

  handle('lab:addIngredient', (id, item) => {
    const p = store().get(id);
    const s = addIngredient(p, item);
    if (s) learn('skill', { id: s.id, title: s.title || s.name, project: p.root || p.id });
    return store().save(p);
  });
  handle('lab:addVideo', async (id) => {
    const r = await svc.dialog.showOpenDialog(svc.win(), { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv'] }] });
    if (r.canceled) return store().get(id);
    const cand = await svc.importVideo(r.filePaths[0]);
    const p = store().get(id);
    p.ingredients.push({ id: `cand-${cand.id}`, kind: 'video', candId: cand.id, title: path.basename(r.filePaths[0]), role: '风格', note: '' });
    return store().save(p);
  });
  handle('lab:setIngredient', (id, ingId, patch = {}) => {
    const p = store().get(id);
    const i = p.ingredients.find((x) => x.id === ingId);
    if (i) {
      if (patch.role && ROLES.includes(patch.role)) i.role = patch.role;
      if (patch.note !== undefined) i.note = String(patch.note);
    }
    return store().save(p);
  });
  handle('lab:removeIngredient', (id, ingId) => {
    const p = store().get(id);
    p.ingredients = p.ingredients.filter((x) => x.id !== ingId);
    return store().save(p);
  });
  handle('lab:plan', traced('plan', (a = {}) => ({ stage: a.stage || 'all', instruction: a.instruction || '' }), async (id, { stage, instruction } = {}) => {
    const ac = startCall(id);
    try { return await plan(id, stage, instruction, [], ac.signal); } finally { endCall(id, ac); }
  }));
  handle('lab:cancel', (id) => { calls.get(id)?.abort(); building.get(id)?.abort(); return true; });
  handle('lab:insights', (id) => insights(store().get(id)));

  // ---- cast and continuity ----
  const charOf = (p, cid) => {
    const c = p.plan?.director?.characters?.find((x) => x.id === cid);
    if (!c) throw new Error('没有这个角色');
    return c;
  };
  const dropShotsWith = (p, cid) => { for (const sh of p.plan.shots) if ((sh.characters || []).includes(cid)) { delete p.assets.keyframes[sh.n]; delete p.assets.clips[sh.n]; } };
  handle('lab:continuity', (id) => continuityIssues(store().get(id).plan));
  handle('lab:fixContinuity', traced('fix-continuity', () => ({}), async (id) => {
    const p = store().get(id);
    if (!p.plan) throw new Error('还没有规划');
    const ac = startCall(id);
    const w = watchCall((e) => ev(id, e), { kind: 'plan', step: 'cast' });
    try {
      const r = await fixContinuity({ client: svc.client(), model: settings.get('model'), plan: p.plan, issues: continuityIssues(p.plan), signal: ac.signal, onProgress: w.onProgress });
      const fresh = store().get(id);
      for (const e of r.edits) setShot(fresh, e.n, e.fields);
      fresh.usage.llmCalls++;
      fresh.chat.push({ role: 'agent', text: r.summary || `按设定改了 ${r.edits.length} 镜`, done: r.edits.map((e) => `改了第 ${e.n} 镜`), at: new Date().toISOString() });
      return store().save(fresh);
    } finally { w.end(); endCall(id, ac); }
  }));
  handle('lab:castSet', (id, { character, patch = {} } = {}) => {
    const p = store().get(id);
    const c = charOf(p, character);
    for (const k of ['name', 'role', 'identity', 'wardrobe', 'voice']) if (patch[k] !== undefined) c[k] = String(patch[k]);
    if (patch.identity !== undefined || patch.wardrobe !== undefined) {
      c.look = [c.identity, c.wardrobe].filter(Boolean).join('；');
      if (!p.locks?.characters?.[c.id]) delete p.assets.characters[c.id];
      dropShotsWith(p, c.id);
    }
    return store().save(p);
  });
  handle('lab:castLock', (id, { character, locked } = {}) => {
    const p = store().get(id);
    charOf(p, character);
    p.locks = { ...(p.locks || {}), characters: { ...(p.locks?.characters || {}), [character]: !!locked } };
    return store().save(p);
  });
  // A keyframe the user likes becomes the character's reference: every later shot is drawn from it.
  handle('lab:castFromShot', (id, { character, n } = {}) => {
    const p = store().get(id);
    charOf(p, character);
    const kf = p.assets.keyframes[n];
    if (!kf) throw new Error(`第 ${n} 镜还没有关键帧`);
    p.assets.characters[character] = kf;
    p.locks = { ...(p.locks || {}), characters: { ...(p.locks?.characters || {}), [character]: true } };
    for (const sh of p.plan.shots) if (sh.n !== Number(n) && (sh.characters || []).includes(character)) { delete p.assets.keyframes[sh.n]; delete p.assets.clips[sh.n]; }
    return store().save(p);
  });
  // ---- asset library ----
  const copyIntoLab = (p, rel, name) => {
    const src = store().abs(rel);
    const out = store().rel(p.id, 'refs', `${name}${path.extname(rel).toLowerCase() || '.png'}`);
    fs.mkdirSync(path.dirname(store().abs(out)), { recursive: true });
    fs.copyFileSync(src, store().abs(out));
    return out;
  };
  handle('assets:list', ({ kind } = {}) => {
    if (kind === 'film') return store().list().filter((x) => x.final).map((x) => ({ id: x.id, kind: 'film', name: x.title || x.brief?.slice(0, 20) || x.id, poster: x.poster, file: x.final, version: x.version, updated: x.updated }));
    return assets().list(kind);
  });
  handle('assets:save', (item = {}) => assets().save(item));
  handle('assets:remove', (aid) => assets().remove(String(aid)));
  handle('assets:setMain', (aid, file) => assets().setMain(String(aid), String(file)));
  handle('assets:removeRef', (aid, file) => assets().removeRef(String(aid), String(file)));
  handle('assets:addRef', async (aid, { paths, labFile } = {}) => {
    let src = (paths || []).map(String);
    if (labFile) src = [store().abs(String(labFile))];
    if (!src.length) {
      const r = await svc.dialog.showOpenDialog(svc.win(), { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
      if (r.canceled) return assets().get(aid);
      src = r.filePaths;
    }
    let x;
    for (const f of src) x = assets().addRef(String(aid), f, { from: labFile ? 'lab' : 'upload' });
    return x;
  });
  // Read the main reference image and fill in what the card lacks: identity, outfit, voice.
  handle('assets:describe', async (aid) => {
    const a = assets().get(aid);
    const ref = assets().mainRef(a);
    if (!ref) throw new Error('先放一张参考图');
    const img = fs.readFileSync(store().abs(ref)).toString('base64');
    const { json } = await moss().chatJSON({
      model: settings.get('listenModel') || 'gemini-3.8-flash',
      maxTokens: 2000,
      system: '你在给视频角色建档。只依据图片里看得见的，写可以重画同一个人的描述。用中文。',
      user: `已有资料：${JSON.stringify({ name: a.name, role: a.role, identity: a.identity, outfits: a.outfits, voice: a.voice })}\n只补空的字段。回复 JSON：{"name":"没有名字时起一个","identity":"不会变的外貌：年龄感、体型、脸型、肤色、发色发型、眼镜、标志","outfit":"图里这身衣服：颜色、材质、配饰","voice":"按年龄和气质推测的声音"}`,
      images: [img],
    });
    const patch = { id: a.id };
    if (!a.name && json.name) patch.name = json.name;
    if (!a.identity && json.identity) patch.identity = json.identity;
    if (!a.voice && json.voice) patch.voice = json.voice;
    if (!(a.outfits || []).length && json.outfit) patch.outfits = [{ name: '默认', look: json.outfit, default: true }];
    return assets().save(patch);
  });
  // A character sheet drawn from the card (and its references): becomes the main reference.
  handle('assets:sheet', async (aid) => {
    const a = assets().get(aid);
    const o = a.outfits?.find((x) => x.default) || a.outfits?.[0];
    const refs = [];
    for (const r of (a.refs || []).slice(0, 3)) { try { refs.push(`data:image/jpeg;base64,${fs.readFileSync(store().abs(r.file)).toString('base64')}`); } catch {} }
    const out = path.join(assets().root, 'images', a.id, `sheet-${Date.now().toString(36)}.png`);
    const prompt = a.kind === 'character'
      ? `Character reference sheet: ${a.name}. ${[a.identity, o?.look].filter(Boolean).join('. ')}. ${refs.length ? 'The same person as in the reference images. ' : ''}Full body front view and a close-up portrait side by side, the same person in both, neutral expression, neutral light grey background, even soft light. No text.`
      : `Reference of ${a.kind === 'setting' ? 'a location' : 'an object'}: ${a.name}. ${a.look}. ${a.kind === 'setting' ? 'Wide shot, no people.' : 'Isolated on a light grey background.'} No text.`;
    await moss().generateImage({ prompt, model: settings.get('imageModel'), size: '1536x1024', file: out, images: refs });
    return assets().addRef(a.id, out, { main: true, from: 'sheet' });
  });
  // Cast a library character in this experiment: before planning it is a pick the planner must use;
  // with a plan, it replaces (or joins) the cast, its main reference locked as the character's sheet.
  handle('lab:castFromAsset', (id, { asset, character } = {}) => {
    const p = store().get(id);
    const a = assets().get(asset);
    if (a.kind !== 'character') throw new Error('只有角色能选来演');
    const cid = character || a.name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12) || a.id.slice(-6);
    const ref = assets().mainRef(a) ? copyIntoLab(p, assets().mainRef(a), `char-${cid}`) : null;
    const pick = { ...asCharacter(a, cid), ref };
    p.castPicks = [...(p.castPicks || []).filter((x) => x.asset !== a.id && x.id !== cid), pick];
    if (p.plan) {
      const cs = p.plan.director.characters || (p.plan.director.characters = []);
      const c = cs.find((x) => x.id === cid);
      if (c) Object.assign(c, { name: pick.name, identity: pick.identity, wardrobe: pick.wardrobe, voice: pick.voice, look: pick.look, asset: a.id });
      else cs.push({ ...pick, ref: undefined });
      if (ref) { p.assets.characters[cid] = ref; p.locks = { ...(p.locks || {}), characters: { ...(p.locks?.characters || {}), [cid]: true } }; }
      dropShotsWith(p, cid);
    }
    assets().save({ id: a.id, usedIn: [...(a.usedIn || []), p.root || p.id] });
    return store().save(p);
  });
  handle('lab:castToAsset', (id, { character } = {}) => {
    const p = store().get(id);
    const c = charOf(p, character);
    const a = assets().save({ id: c.asset, kind: 'character', name: c.name, role: c.role, identity: c.identity || c.look, voice: c.voice, outfits: [{ name: '默认', look: c.wardrobe || '', default: true }], usedIn: [p.root || p.id] });
    if (p.assets.characters[c.id]) assets().addRef(a.id, store().abs(p.assets.characters[c.id]), { main: true, from: 'lab' });
    c.asset = a.id;
    store().save(p);
    return assets().get(a.id);
  });
  handle('lab:settingToAsset', (id, { setting } = {}) => {
    const p = store().get(id);
    const x = p.plan?.director?.settings?.find((s) => s.id === setting);
    if (!x) throw new Error('没有这个场景');
    const a = assets().save({ id: x.asset, kind: 'setting', name: x.name, look: x.look, usedIn: [p.root || p.id] });
    if (p.assets.settings[x.id]) assets().addRef(a.id, store().abs(p.assets.settings[x.id]), { main: true, from: 'lab' });
    x.asset = a.id;
    store().save(p);
    return assets().get(a.id);
  });
  handle('lab:castRedraw', (id, { character } = {}) => {
    const p = store().get(id);
    charOf(p, character);
    delete p.assets.characters[character];
    if (p.locks?.characters) p.locks.characters[character] = false;
    dropShotsWith(p, character);
    return store().save(p);
  });
  // Looks taken from the reverse-engineered reference videos (resources/cast.json).
  let castCache = null;
  const castLib = () => { if (!castCache) { try { castCache = JSON.parse(fs.readFileSync(path.join(svc.resources, 'cast.json'), 'utf8')); } catch { castCache = { items: [] }; } } return castCache; };
  handle('lab:archetypes', (id, { q, character, limit } = {}) => {
    const p = store().get(id);
    const c = character && p.plan?.director?.characters?.find((x) => x.id === character);
    const query = [q, c?.role, c?.identity, c?.wardrobe, p.brief, p.plan?.director?.base_style ?? p.plan?.director?.style_anchor].filter(Boolean).join(' ');
    return rankArchetypes(castLib().items || [], query, Math.min(40, Number(limit) || 16));
  });
  handle('lab:applyArchetype', (id, { character, key } = {}) => {
    const p = store().get(id);
    const c = charOf(p, character);
    const a = (castLib().items || []).find((x) => x.key === key);
    if (!a) throw new Error('没有这个形象');
    Object.assign(c, { identity: a.identity, wardrobe: a.wardrobe, look: [a.identity, a.wardrobe].join('；') });
    if (!p.locks?.characters?.[c.id]) delete p.assets.characters[c.id];
    dropShotsWith(p, c.id);
    // The video it came from joins the recipe, lending its acting.
    try { addIngredient(p, { id: a.source, role: '表演', note: `${c.name} 的形象与表演参考` }); } catch {}
    return store().save(p);
  });
  handle('lab:recommend', (id, { stage, limit } = {}) => {
    const p = store().get(id);
    const insight = insights(p)[stage] || null;
    return { insight, role: STAGE_ROLE[stage] || '风格', items: recommend({ catalog: catalog(), project: p, stage, persona: persona().usage(), insight, limit: Math.min(20, Number(limit) || 10) }) };
  });
  handle('persona:get', () => persona().view());
  handle('persona:set', ({ enabled } = {}) => { persona().setEnabled(enabled); return persona().view(); });
  handle('persona:forget', (which) => { persona().forget(String(which || '')); return persona().view(); });
  handle('persona:reflect', async () => { await persona().reflect({ client: svc.client(), model: settings.get('model') }); return persona().view(); });
  handle('lab:estimate', (id, { what, shots } = {}) => estimate(productionProject(store().get(id)), what, shots, prices()));

  handle('lab:chat', traced('chat', (a = {}) => ({ message: String(a.choice || a.text || '').slice(0, 8000), choice: !!a.choice }), async (id, { text, choice, shown, stage: pointed } = {}) => {
    const s = store();
    let p = s.get(id);
    const typed = choice ? `${choice}` : String(text || '').trim();
    if (!typed) return p;
    // What the person had selected on the 3D stage: the Director gets the exact ids with the request.
    const said = typed + stagePointer(pointed);
    // shown: a short line for the chat when the app writes the request (e.g. the 3D kickoff); the
    // director still gets the whole request this turn.
    p.chat.push({ role: 'user', text: shown ? String(shown).trim().slice(0, 200) || typed : typed, ...(pointed?.sceneId ? { pointed: pointerLabel(pointed) } : {}), at: new Date().toISOString() });
    s.save(p);
    ev(id, { stage: 'agent', status: 'running' });
    const tr = [];
    const ac = startCall(id);
    const root = p.root || p.id;
    learn('turn', { project: root });
    if (choice) {
      const asked = [...p.chat].reverse().find((m) => m.role === 'agent' && m.ask);
      learn('choice', { question: asked?.ask?.question || '', label: choice, project: root });
    }
    try {
      // First message of an empty project: it is the brief.
      if (!p.brief) { p.brief = typed; s.save(p); }
      const ings = p.ingredients || [];
      trace(id, tr, 'read', 'done', ings.length ? `${ings.length} 条参考 · 借${[...new Set(ings.map((i) => i.role))].join('、')}` : '没有参考');
      const cat = catalog();
      const mem = persona().digest(cat);
      if (mem) trace(id, tr, 'memory', 'done', `用上 ${(mem.match(/^- /gm) || []).length + (/常用技能：/.test(mem) ? 1 : 0)} 条我的偏好`);
      trace(id, tr, 'think', 'running');
      const canSearch = settings.get('webSearch') !== false;
      const w = watchCall((e) => ev(id, e), { kind: 'agent', plain: !svc.decide, step: 'think' });
      let turn;
      const stage = svc.ensureDirectorX && createStageTools(svc.ensureDirectorX, id, { signal: ac.signal });
      let stageRow = null, stageShown = false;
      const stageOpts = {
        mcp: svc.decide ? null : {
          projectDir: s.dir(id), settings, net: svc.net, readSkill: svc.readSkill, previewShot: setShot,
          onTool: name => { if (name !== 'stage') trace(id, tr, 'mcp:' + name, 'done', name); },
        },
        stage,
        onModelCall: () => {
          const current = s.get(id);
          current.usage.llmCalls++;
          s.save(current);
        },
        confirmStageImages: async () => {
          const result = await svc.dialog.showMessageBox(svc.win(), {
            type: 'question', message: '允许导演在本次对话中查看画面？',
            detail: '3D 预演或参考片的选定帧将发送给当前对话模型 ' + settings.get('model') + '。',
            buttons: ['仅使用文字', '发送画面'], defaultId: 0, cancelId: 0, signal: ac.signal,
          });
          return result.response === 1;
        },
        // One row per kind of 3D work, in words ("摆物件 ×3"), not tool ids; reading the tool manual
        // stays hidden. The stage comes forward the moment the Director starts changing it.
        onStage: (sequence, tool, status, action) => {
          if (action && action !== 'call') return;
          const label = stageStepLabel(tool);
          if (!label) return;
          if (status === 'running') {
            if (isBuildTool(tool) && !stageShown) { stageShown = true; svc.emit({ type: 'directorx:show', projectId: id }); }
            if (stageRow?.label === label) stageRow.count++;
            else stageRow = { label, count: 1, key: `3d:${label}#${sequence}` };
          }
          if (stageRow?.label === label) trace(id, tr, stageRow.key, status, stageRow.count > 1 ? `×${stageRow.count}` : '');
        },
      };
      let research = null;
      try {
        try { turn = await agentTurn({ decide, project: materialize(p), catalog: cat, message: said, persona: mem, canSearch, signal: ac.signal, onProgress: w.onProgress, ...stageOpts }); } finally { w.end(); }
        // The director asked to look something up: search, then let it answer with what came back.
        if (turn.search?.length) {
          trace(id, tr, 'think', 'done', `要查：${turn.search.join('；')}`.slice(0, 80));
          trace(id, tr, 'search', 'running', turn.search.join('；').slice(0, 60));
          // On a gateway the main key may not reach a search model: try each search model with a key that has it,
          // and move on to the next one when a model is refused or its key runs out of balance.
          const base = String(settings.get('baseURL') || settings.get('mediaBaseURL') || '').replace(/\/+$/, '');
          const routes = [];
          if (settings.get('provider') === 'gateway') {
            for (const m of searchModels(settings)) {
              const k = await moss().keyFor(m).catch(() => null);
              if (k) routes.push({ model: m, client: { __provider: 'gateway', __sslabBase: base, __key: k, __fetch: (u, i) => svc.net.fetch(u, i) } });
            }
          }
          if (!routes.length) routes.push({ model: searchModels(settings)[0], client: svc.client() });
          // One after another: each search holds a reservation on the gateway balance while it runs.
          research = [];
          for (const q of turn.search) {
            trace(id, tr, 'search', 'running', `搜：${q}`.slice(0, 60));
            let got = null;
            while (!got) {
              const r = routes[0];
              got = await webSearch(r.client, { provider: settings.get('provider'), model: r.model, query: q, signal: ac.signal }).catch((e) => ({ query: q, error: String(e.message).slice(0, 160), status: e.status, summary: '', sources: [] }));
              if (got.error && [400, 401, 402, 403].includes(got.status) && routes.length > 1 && !ac.signal.aborted) { routes.shift(); got = null; }
            }
            delete got.status;
            research.push(got);
          }
          const got = research.filter((r) => !r.error);
          trace(id, tr, 'search', got.length ? 'done' : 'failed', got.length ? `${got.length} 次搜索 · ${got.reduce((a, r) => a + r.sources.length, 0)} 个来源` : research[0].error);
          const fresh = s.get(id);
          fresh.research = [...(fresh.research || []), ...got.map((r) => ({ ...r, at: new Date().toISOString() }))].slice(-8);
          s.save(fresh);
          p = fresh;
          trace(id, tr, 'answer', 'running');
          const w2 = watchCall((e) => ev(id, e), { kind: 'agent', plain: !svc.decide, step: 'answer' });
          try { turn = await agentTurn({ decide, project: materialize(p), catalog: cat, message: said, persona: mem, research, signal: ac.signal, onProgress: w2.onProgress, ...stageOpts }); } finally { w2.end(); }
          trace(id, tr, 'answer', 'done', [turn.edits.length ? `${turn.edits.length} 处改动` : '', turn.proposals.length ? `${turn.proposals.length} 个提议` : ''].filter(Boolean).join(' · ') || '回答了');
        }
      } finally {
        await stage?.close();
      }
      if (!research) trace(id, tr, 'think', 'done', [turn.edits.length ? `${turn.edits.length} 处改动` : '', turn.proposals.length ? `${turn.proposals.length} 个提议` : '', turn.ask ? '有一个问题' : ''].filter(Boolean).join(' · ') || '想好了');
      // What the director decided this turn, as it came out of the model (the trace's answer).
      traceRecord({ type: 'decision', reply: turn.reply, ask: turn.ask, edits: turn.edits, proposals: turn.proposals, ledger: turn.ledger, search: turn.search, researched: (research || []).map((r) => r.query) });
      p = s.get(id);
      const ledgerBefore = new Map((p.ledger || []).map((l) => [l.id, `${l.state}|${l.text}`]));
      p.ledger = applyLedger(p.ledger, turn.ledger, p.chat.length);
      const learned = p.ledger.filter((l) => ledgerBefore.get(l.id) !== `${l.state}|${l.text}`).map((l) => ({ text: l.text, state: l.state }));
      for (const l of learned) if (l.state === '生效') learn('ledger', { text: l.text, project: root });
      const done = [];
      // Apply brief and recipe changes before the first plan. A director re-plan covers every station.
      let replans = turn.edits.filter((e) => e.type === 'replan');
      const needsInitialPlan = !p.plan && ((!stageOpts.mcp && !turn.usedStage) || turn.edits.some(e => e.type === 'replan' || e.type === 'set_shot') || turn.proposals.length > 0);
      if (replans.some((r) => r.stage === 'director') || needsInitialPlan) replans = [{ type: 'replan', stage: 'director', instruction: (replans.find((r) => r.stage === 'director') || {}).instruction || '' }];
      const hadPlan = !!p.plan;
      for (const e of turn.edits) {
        if (!hadPlan && (e.type === 'set_shot' || e.type === 'remove_shot')) continue; // it never saw these shots
        let fields = {};
        try { fields = e.fields ? JSON.parse(e.fields) : {}; } catch {}
        if (e.type === 'set_shot') { if (setShot(p, e.n, fields)) done.push(`改了第 ${e.n} 镜`); }
        else if (e.type === 'remove_shot' && p.plan) { p.plan.shots = p.plan.shots.filter((x) => x.n !== e.n).map((x, i) => ({ ...x, n: i + 1 })); p.assets.keyframes = {}; p.assets.clips = {}; done.push(`删了第 ${e.n} 镜`); }
        else if (e.type === 'set_brief') { if (fields.brief) p.brief = fields.brief; if (fields.duration) p.duration = Number(fields.duration); if (fields.ratio) p.ratio = fields.ratio; done.push('更新了需求'); }
        else if (e.type === 'add_skill') { try { addIngredient(p, fields); done.push(`加入技能 ${fields.id}`); } catch {} }
      }
      s.save(p);
      if (needsInitialPlan && p.brief) {
        p = await plan(id, 'director', replans[0].instruction, tr, ac.signal);
        done.push('做好了完整规划');
        replans = [];
      }
      for (const r of replans) {
        p = await plan(id, PLAN_STAGES.includes(r.stage) ? r.stage : 'director', r.instruction, tr, ac.signal);
        done.push(`重做了${{ director: '导演规划', shots: '镜头规划', camera: '运镜', lighting: '光效', sound: '声音' }[r.stage] || '规划'}`);
      }
      p = s.get(id);
      const planned = tr.some((r) => PLAN_STAGES.includes(r.step) && r.status === 'done');
      const sources = (research || []).flatMap((r) => r.sources).filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i).slice(0, 8);
      p.chat.push({ role: 'agent', text: turn.reply, ask: turn.ask, proposals: describeProposals(productionProject(p), turn.proposals, prices()), done, learned, planned, searched: (research || []).map((r) => r.query), sources, trace: tr.map(({ step, status, detail, ms }) => ({ step, status, detail, ms })), at: new Date().toISOString() });
      s.save(p);
      ev(id, { stage: 'agent', status: 'done' });
      return p;
    } catch (e) {
      p = s.get(id);
      const halted = stopped(e, ac);
      for (const r of tr) if (r.status === 'running') Object.assign(r, { status: 'failed', detail: halted ? '已停止' : r.detail });
      p.chat.push({ role: 'agent', text: halted ? '已停止。改一下要求再发，或者直接再发一次。' : `出错了：${e.message}`, error: !halted, stopped: halted, trace: tr.map(({ step, status, detail, ms }) => ({ step, status, detail, ms })), at: new Date().toISOString() });
      s.save(p);
      ev(id, { stage: 'agent', status: halted ? 'stopped' : 'failed', error: halted ? '' : e.message });
      return p;
    } finally {
      endCall(id, ac);
    }
  }));

  function generate(id, { what, shots } = {}) {
    if (jobs.has(id)) throw new Error('这个实验正在生成，等它结束或先停止。');
    // A 3D experiment pays for video only after its stage passed the check (or the person accepted
    // what is left). Pictures, references and the edit are not gated.
    const gated = store().get(id);
    if (gated.three && ['clips', 'all'].includes(what || 'all')) {
      if (!gated.check) throw new Error('先做一次预演检查，再出片。');
      const left = openBlocks(gated.check);
      if (left.length) throw new Error(`预演检查还有 ${left.length} 个问题：${left[0].text}。修好或点「这样也行」后再出片。`);
    }
    const ac = new AbortController();
    jobs.set(id, ac);
    const s = store();
    const saved = s.get(id);
    saved.stages.generate = 'running';
    s.save(saved);
    const p = productionProject(saved);
    ev(id, { stage: 'job', status: 'running', what: what || 'all' });
    const before = { kf: Object.keys(p.assets.keyframes).length, clips: Object.values(p.assets.clips).filter((c) => c.file).length, bgm: !!p.assets.bgm?.file, final: p.assets.final?.file || null };
    // One line in the chat when a job ends, so the outcome stays visible after the live view.
    const report = (err) => {
      const x = s.get(id);
      const kf = Object.keys(x.assets.keyframes).length - before.kf;
      const clips = Object.values(x.assets.clips).filter((c) => c.file).length - before.clips;
      const failed = Object.entries(x.assets.clips).filter(([, c]) => c.status === 'failed').map(([n]) => n);
      const made = [kf > 0 ? `${kf} 张关键帧` : '', clips > 0 ? `${clips} 个镜头` : '', !before.bgm && x.assets.bgm?.file ? 'BGM' : '', x.assets.final?.file && x.assets.final.file !== before.final ? '成片' : ''].filter(Boolean).join('、');
      const halted = err && /aborted/i.test(String(err.message));
      const text = halted ? `生成已停止${made ? `，已完成：${made}` : ''}。` : err ? `生成没完成：${String(err.message).slice(0, 400)}${made ? `。已完成：${made}` : ''}${failed.length ? `。失败的镜头：${failed.join('、')}` : ''}` : `生成完成：${made || '没有需要新做的'}。`;
      x.chat.push({ role: 'agent', kind: 'job', text, error: !!err && !halted, at: new Date().toISOString() });
      s.save(x);
    };
    const scoring = p.plan && musicJob(p, what || 'all') === 'soundtrack';
    (async () => {
      // The job owns assets, usage and the generate/edit stations; anything else (plan edits, chat)
      // may change while it runs, so each save merges into the latest copy on disk.
      const save = (x) => {
        const fresh = s.get(id);
        if (scoring && what && what !== 'all') {
          if (x.assets.final?.soundtrack && fresh.assets.final?.file === before.final && JSON.stringify(fresh.plan) === JSON.stringify(x.plan)) fresh.assets.final = x.assets.final;
          fresh.stages.generate = x.stages.generate;
          return s.save(fresh);
        }
        const acceptedClips = fresh.assets.clips;
        fresh.assets = { ...x.assets, keyframes: { ...x.assets.keyframes }, clips: { ...x.assets.clips } };
        // A shot the user edited during the job keeps its invalidation.
        for (const sh of fresh.plan?.shots || []) {
          const was = p.plan.shots.find((o) => o.n === sh.n);
          if (was && JSON.stringify({ ...was, music_cue: 0, transition: 0 }) !== JSON.stringify({ ...sh, music_cue: 0, transition: 0 })) {
            const baseFields = x => JSON.stringify({ ...x, music_cue: 0, transition: 0, overlay: '', overlayId: '' });
            const overlayOnly = baseFields(was) === baseFields(sh);
            if (acceptedClips[sh.n] && (overlayOnly || (acceptedClips[sh.n].kind === 'remotion' && acceptedClips[sh.n].stale))) fresh.assets.clips[sh.n] = acceptedClips[sh.n];
            else delete fresh.assets.clips[sh.n];
            if (!overlayOnly) delete fresh.assets.keyframes[sh.n];
            fresh.assets.final = null;
          }
        }
        fresh.usage = x.usage;
        fresh.stages.generate = x.stages.generate;
        fresh.stages.edit = x.stages.edit;
        return s.save(fresh);
      };
      if (svc.needFfmpeg && !svc.tools().ffmpeg) { ev(id, { stage: 'generate', item: 'ffmpeg', status: 'running', note: 'downloading' }); await svc.needFfmpeg().then(() => ev(id, { stage: 'generate', item: 'ffmpeg', status: 'done' }), (e) => ev(id, { stage: 'generate', item: 'ffmpeg', status: 'failed', error: e.message })); }
      const motionIsCurrent = (shot) => {
        const fresh = s.get(id);
        return fresh.ratio === p.ratio && JSON.stringify(fresh.plan?.shots.find(x => x.n === shot.n)) === JSON.stringify(shot);
      };
      const code2AnythingSkills = () => code2AnythingSkillFiles(s.get(id).ingredients, catalog(), svc.resources, svc.mineRoot?.());
      const ctx = { get moss() { return moss(); }, renderMotion: svc.renderMotion, code2AnythingSkills, motionIsCurrent, motionReady, store: s, settings, project: p, save, emit: (e) => ev(id, e), signal: ac.signal, ffmpeg: svc.tools().ffmpeg };
      try {
        if (scoring || !what || what === 'all' || what === 'clips') ctx.references = referencesFor(p);
        if (scoring) ctx.audioReference = (ctx.references.find(ref => ref.role === '声音') || ctx.references[0])?.file;
        await traces.run(id, { kind: 'generate', what: what || 'all', shots: shots || [] }, () => produce(ctx, what || 'all', shots));
        const allClips = p.plan.shots.every((x) => p.assets.clips[x.n]?.file);
        p.stages.generate = allClips ? 'done' : 'partial';
        if (p.assets.final?.file) p.stages.edit = p.assets.final.missing?.length ? 'partial' : 'done';
        save(p);
        ev(id, { stage: 'job', status: 'done' });
        const root = p.root || p.id;
        for (const sh of p.plan.shots) {
          const c = p.assets.clips[sh.n];
          if (!c || c.learned) continue;
          if (c.qa?.score != null && c.qa.score <= 3) learn('qa', { shot: sh.n, score: c.qa.score, issues: c.qa.issues || [], project: root });
          if (c.fallback === 'text_only') learn('refusal', { project: root });
          c.learned = true;
        }
        if (p.assets.final?.file && !p.assets.final.learned) { learn('film', { title: p.plan.director?.title, project: root }); p.assets.final.learned = true; }
        save(p);
        report(null);
      } catch (e) {
        p.stages.generate = 'partial';
        save(p);
        report(e);
        ev(id, { stage: 'job', status: 'failed', error: e.message });
      } finally {
        jobs.delete(id);
      }
    })();
    return { started: true };
  }
  handle('lab:generate', generate);
  handle('lab:stop', (id) => { jobs.get(id)?.abort(); return true; });
  handle('lab:running', (id) => jobs.has(id));
  handle('lab:fork', (id, note) => store().fork(id, note || ''));
  handle('lab:remove', async (id) => {
    if (jobs.has(id)) throw new Error('请先停止正在生成的实验。 / Stop the running generation first.');
    calls.get(id)?.abort();
    await svc.ensureDirectorX?.closeProject(id);
    store().remove(id);
    return true;
  });
  // An outside agent (the user's own Claude or ChatGPT, through the local agent connection) writes
  // the whole plan itself instead of calling the app's planner.
  handle('lab:applyPlan', async (id, plan) => {
    const d = plan?.director;
    if (!d || typeof d !== 'object' || !Array.isArray(plan.shots) || !plan.shots.length) throw new Error('A plan needs a director object and at least one shot.');
    if (plan.shots.some((x) => !String(x?.what || '').trim())) throw new Error('Every shot needs "what".');
    if (d.forbidVideoModel !== undefined && typeof d.forbidVideoModel !== 'boolean') throw Error('forbidVideoModel must be a boolean.');
    const needsMotion = d.forbidVideoModel || plan.shots.some(x => x.executor === 'remotion' || x.overlay);
    const motion = needsMotion && await motionReady();
    const s = store();
    const p = s.get(id);
    for (const shot of plan.shots) checkExecutor({ footage: p.footage, plan }, shot, motion);
    const director = { acts: [], characters: [], settings: [], setups: [], ...d };
    const next = { director, shots: normalizeShots(plan.shots, p.footage, director.forbidVideoModel, motion) };
    p.plan = next;
    p.title = director.title || p.title;
    for (const st of PLAN_STAGES) p.stages[st] = 'done';
    for (const st of staleAfter('sound')) if (p.stages[st] === 'done') p.stages[st] = 'stale';
    p.assets.keyframes = {};
    p.assets.clips = {};
    p.assets.final = null;
    s.save(p);
    ev(id, { stage: 'director', status: 'done' });
    if (next.shots.some((x) => isFootageShot(p, x)) && !jobs.has(id)) { try { generate(id, { what: 'footage' }); } catch {} }
    return s.get(id);
  });
  handle('lab:say', (id, { text, via } = {}) => {
    const s = store();
    const p = s.get(id);
    const t = String(text || '').trim().slice(0, 4000);
    if (!t) return p;
    p.chat.push({ role: 'agent', text: t, via: String(via || '').slice(0, 40) || 'agent', at: new Date().toISOString() });
    s.save(p);
    ev(id, { stage: 'chat', status: 'done' });
    return p;
  });
  handle('lab:reveal', (id) => { svc.shell.showItemInFolder(path.join(store().dir(id), 'project.json')); return true; });
  // The edit as an FCPXML project (Final Cut Pro, DaVinci Resolve), pointing at the clips on disk.
  handle('lab:exportProject', async (id) => {
    const p = store().get(id);
    const tl = p.assets.final?.timeline;
    if (!tl?.segs) throw new Error('先合成一次（新版本的合成才会记下每一镜的入点）');
    const FR = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };
    const xml = toFcpxml({ title: p.plan?.director?.title || p.id, timeline: tl, abs: (rel) => store().abs(rel), size: FR[p.ratio] || FR['16:9'] });
    const r = await svc.dialog.showSaveDialog(svc.win(), { defaultPath: `${(p.plan?.director?.title || p.id).replace(/[\\/:*?"<>|]/g, '_')}.fcpxml`, filters: [{ name: 'FCPXML', extensions: ['fcpxml'] }] });
    if (r.canceled) return null;
    fs.writeFileSync(r.filePath, xml);
    return r.filePath;
  });
  handle('lab:export', async (id) => {
    const p = store().get(id);
    if (!p.assets.final?.file) throw new Error('还没有成片。');
    const r = await svc.dialog.showSaveDialog(svc.win(), { defaultPath: `${(p.plan?.director?.title || p.title || p.id).replace(/[\\/:*?"<>|]/g, '_')}.mp4` });
    if (r.canceled) return null;
    fs.copyFileSync(store().abs(p.assets.final.file), r.filePath);
    // A footage cut's subtitles go along as an .srt next to the film.
    if (p.assets.final.srt && fs.existsSync(store().abs(p.assets.final.srt))) { try { fs.copyFileSync(store().abs(p.assets.final.srt), r.filePath.replace(/\.[^.\\/]+$/, '') + '.srt'); } catch {} }
    learn('film', { title: p.plan?.director?.title, project: p.root || p.id });
    return r.filePath;
  });
  handle('media:models', async () => moss().availableModels());
  registerCut({ handle, store, moss, settings, svc, ev, jobs, ff, traces, learn, persona: () => { try { return persona().digest(catalog()); } catch { return ''; } } });
  return { busy: () => jobs.size > 0, traces };
}

/** One line per planning station, for the bot's live trace. */
export function planDetails(plan) {
  const shots = plan?.shots || [];
  const d = plan?.director || {};
  const total = Math.round(shots.reduce((a, s) => a + (Number(s.seconds) || 0), 0));
  const WORDS = ['一镜到底', '环绕', '推', '拉', '摇', '移', '跟', '升', '降', '航拍', '手持', '甩', '变焦', '俯', '仰', '固定'];
  const moves = {};
  for (const s of shots) { const w = WORDS.find((x) => String(s.camera || '').includes(x)) || '其他'; moves[w] = (moves[w] || 0) + 1; }
  const lines = shots.filter((s) => String(s.dialogue || '').trim()).length;
  const sfx = shots.filter((s) => String(s.sfx || '').trim()).length;
  const issues = continuityIssues(plan).length;
  return {
    director: [(d.acts || []).length ? `${d.acts.length} 幕` : '', d.mood_curve || ''].filter(Boolean).join(' · ').slice(0, 60),
    cast: [`${(d.characters || []).length} 个角色`, (d.settings || []).length ? `${d.settings.length} 个场景` : '', issues ? `${issues} 处连续性问题` : '连续性没问题'].filter(Boolean).join(' · '),
    shots: `${shots.length} 镜 · ${total}s`,
    camera: Object.entries(moves).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${w} ${n}`).join(' · '),
    lighting: String(shots[0]?.lighting || '').slice(0, 40),
    sound: [`对白 ${lines} 镜`, `音效 ${sfx} 镜`, d.music?.bpm ? `${d.music.bpm} BPM` : ''].filter(Boolean).join(' · '),
  };
}
