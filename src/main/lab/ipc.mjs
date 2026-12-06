// IPC surface of the Lab. Registered from main.mjs with the app's shared services.
import fs from 'node:fs';
import path from 'node:path';
import { LabStore } from './store.mjs';
import { planAll, replanStage, staleAfter } from './plan.mjs';
import { agentTurn, applyLedger, describeProposals } from './agent.mjs';
import { produce, estimate } from './produce.mjs';
import { PLAN_STAGES } from './schema.mjs';
import { createMoss } from '../media/moss.mjs';

const ROLES = ['结构', '运镜', '光效', '声音', '风格', '节奏', '题材', '表演', '转场'];

/**
 * svc: {handle, settings, net, emit, client(), tools(), resources, candStore(), dialog, shell, win()}
 */
export function registerLab(svc) {
  const { handle, settings } = svc;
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
  const catalog = () => (catCache ||= JSON.parse(fs.readFileSync(path.join(svc.resources, 'catalog.json'), 'utf8')));
  const jobs = new Map();
  const ev = (id, e) => svc.emit({ type: 'lab', id, ...e });
  const prices = () => ({ priceImage: settings.get('priceImage'), priceVideoSecond: settings.get('priceVideoSecond') });

  // Recipe items that are the user's own videos carry their reverse card from the candidate folder.
  function materialize(p) {
    return {
      ...p,
      ingredients: (p.ingredients || []).map((i) => {
        if (i.candId) {
          try { return { ...i, _card: JSON.parse(fs.readFileSync(path.join(svc.candStore().candDir(i.candId), 'card.json'), 'utf8')) }; } catch { return { ...i, analysis: '（这条视频还在逆向中）' }; }
        }
        return i;
      }),
    };
  }

  async function plan(id, stage, instruction) {
    const s = store();
    const p = s.get(id);
    ev(id, { stage: stage || 'director', status: 'running' });
    try {
      const args = { client: svc.client(), model: settings.get('model'), project: materialize(p), catalog: catalog(), resources: svc.resources };
      const next = !p.plan || !stage || stage === 'director' ? await planAll(args) : await replanStage({ ...args, stage, instruction });
      const fresh = s.get(id);
      fresh.plan = next;
      fresh.title = next.director.title || fresh.title;
      fresh.usage.llmCalls++;
      const touched = !stage || stage === 'director' ? PLAN_STAGES : [stage];
      for (const st of touched) fresh.stages[st] = 'done';
      for (const st of staleAfter(touched[touched.length - 1])) if (fresh.stages[st] === 'done') fresh.stages[st] = 'stale';
      if (!stage || stage === 'director' || stage === 'shots') { fresh.assets.keyframes = {}; fresh.assets.clips = {}; fresh.assets.final = null; }
      // A camera/lighting change makes keyframes and clips of the changed shots stale; we keep the
      // files but drop the links so the next generation remakes them.
      if (['camera', 'lighting'].includes(stage)) { fresh.assets.keyframes = {}; fresh.assets.clips = {}; }
      if (stage === 'sound') { fresh.assets.clips = {}; fresh.assets.bgm = null; }
      s.save(fresh);
      ev(id, { stage: stage || 'director', status: 'done' });
      return fresh;
    } catch (e) {
      ev(id, { stage: stage || 'director', status: 'failed', error: e.message });
      throw e;
    }
  }

  function setShot(p, n, fields) {
    const sh = p.plan?.shots.find((x) => x.n === n);
    if (!sh) return false;
    const allowed = ['act', 'seconds', 'what', 'shot_size', 'camera', 'lighting', 'dialogue', 'sfx', 'music_cue', 'transition', 'characters', 'setting', 'skills'];
    // Names models tend to use for the picture field.
    const ALIAS = { description: 'what', picture: 'what', action: 'what', 画面: 'what', light: 'lighting', sound: 'sfx', duration: 'seconds' };
    fields = Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [ALIAS[k] || k, v]));
    for (const [k, v] of Object.entries(fields || {})) if (allowed.includes(k)) sh[k] = k === 'seconds' ? Math.max(2, Math.min(15, Number(v) || sh.seconds)) : v;
    // Anything visual or audible changed: this shot's media must be remade.
    if (Object.keys(fields || {}).some((k) => ['what', 'shot_size', 'camera', 'lighting', 'characters', 'setting'].includes(k))) delete p.assets.keyframes[n];
    if (Object.keys(fields || {}).some((k) => k !== 'music_cue' && k !== 'transition')) delete p.assets.clips[n];
    return true;
  }

  function addIngredient(p, { id, role, note }) {
    const s = catalog().skills.find((x) => x.id === id);
    if (!s) throw new Error('库里没有这个技能：' + id);
    if ((p.ingredients || []).some((x) => x.id === s.id)) return;
    const guess = s.pack === 'references' ? '结构' : s.labels?.craft?.includes('运镜') ? '运镜' : s.labels?.craft?.includes('光效') ? '光效' : s.labels?.craft?.includes('声音') ? '声音' : s.labels?.craft?.includes('转场') ? '转场' : '风格';
    p.ingredients.push({ id: s.id, kind: s.pack === 'references' ? 'video' : 'skill', path: s.path, title: s.title || s.name, role: ROLES.includes(role) ? role : guess, note: note || '', preview: s.preview || null });
  }

  handle('lab:list', () => store().list());
  handle('lab:get', (id) => store().get(id));
  handle('lab:create', ({ brief, duration, ratio, ingredients } = {}) => {
    const p = store().create({ brief: String(brief || ''), duration: Number(duration) || 60, ratio: ratio || '16:9' });
    for (const id of ingredients || []) addIngredient(p, { id });
    return store().save(p);
  });
  handle('lab:update', (id, patch = {}) => {
    const p = store().get(id);
    if (patch.brief !== undefined) p.brief = String(patch.brief);
    if (patch.duration !== undefined) p.duration = Math.max(5, Math.min(600, Number(patch.duration) || p.duration));
    if (patch.ratio && ['16:9', '9:16', '1:1'].includes(patch.ratio)) p.ratio = patch.ratio;
    if (patch.note !== undefined) p.note = String(patch.note);
    if (patch.shot) setShot(p, Number(patch.shot.n), patch.shot.fields);
    if (patch.director && p.plan) Object.assign(p.plan.director, patch.director);
    return store().save(p);
  });
  handle('lab:addIngredient', (id, item) => {
    const p = store().get(id);
    addIngredient(p, item);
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
  handle('lab:plan', (id, { stage, instruction } = {}) => plan(id, stage, instruction));
  handle('lab:estimate', (id, { what, shots } = {}) => estimate(store().get(id), what, shots, prices()));

  handle('lab:chat', async (id, { text, choice } = {}) => {
    const s = store();
    let p = s.get(id);
    const said = choice ? `${choice}` : String(text || '').trim();
    if (!said) return p;
    p.chat.push({ role: 'user', text: said, at: new Date().toISOString() });
    s.save(p);
    ev(id, { stage: 'agent', status: 'running' });
    try {
      // First message of an empty project: it is the brief.
      if (!p.brief) { p.brief = said; s.save(p); }
      const turn = await agentTurn({ client: svc.client(), model: settings.get('model'), project: materialize(p), catalog: catalog(), message: said });
      p = s.get(id);
      p.usage.llmCalls++;
      p.ledger = applyLedger(p.ledger, turn.ledger, p.chat.length);
      const done = [];
      // No plan yet: plan first, so the agent's shot edits have shots to land on. A director
      // re-plan redoes every station, so other re-plans in the same turn are dropped.
      let replans = turn.edits.filter((e) => e.type === 'replan');
      if (replans.some((r) => r.stage === 'director') || !p.plan) replans = [{ type: 'replan', stage: 'director', instruction: (replans.find((r) => r.stage === 'director') || {}).instruction || '' }];
      const hadPlan = !!p.plan;
      if (!p.plan && p.brief) {
        p = await plan(id, 'director', replans[0].instruction);
        done.push('做好了完整规划');
        replans = [];
      }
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
      for (const r of replans) {
        p = await plan(id, PLAN_STAGES.includes(r.stage) ? r.stage : 'director', r.instruction);
        done.push(`重做了${{ director: '导演规划', shots: '镜头规划', camera: '运镜', lighting: '光效', sound: '声音' }[r.stage] || '规划'}`);
      }
      p = s.get(id);
      p.chat.push({ role: 'agent', text: turn.reply, ask: turn.ask, proposals: describeProposals(p, turn.proposals, prices()), done, at: new Date().toISOString() });
      s.save(p);
      ev(id, { stage: 'agent', status: 'done' });
      return p;
    } catch (e) {
      p = s.get(id);
      p.chat.push({ role: 'agent', text: `出错了：${e.message}`, error: true, at: new Date().toISOString() });
      s.save(p);
      ev(id, { stage: 'agent', status: 'failed', error: e.message });
      return p;
    }
  });

  handle('lab:generate', (id, { what, shots } = {}) => {
    if (jobs.has(id)) throw new Error('这个实验正在生成，等它结束或先停止。');
    const ac = new AbortController();
    jobs.set(id, ac);
    const s = store();
    const p = s.get(id);
    p.stages.generate = 'running';
    s.save(p);
    (async () => {
      // The job owns assets, usage and the generate/edit stations; anything else (plan edits, chat)
      // may change while it runs, so each save merges into the latest copy on disk.
      const save = (x) => {
        const fresh = s.get(id);
        fresh.assets = { ...x.assets, keyframes: { ...x.assets.keyframes }, clips: { ...x.assets.clips } };
        // A shot the user edited during the job keeps its invalidation.
        for (const sh of fresh.plan?.shots || []) {
          const was = p.plan.shots.find((o) => o.n === sh.n);
          if (was && JSON.stringify({ ...was, music_cue: 0, transition: 0 }) !== JSON.stringify({ ...sh, music_cue: 0, transition: 0 })) { delete fresh.assets.clips[sh.n]; delete fresh.assets.keyframes[sh.n]; }
        }
        fresh.usage = x.usage;
        fresh.stages.generate = x.stages.generate;
        fresh.stages.edit = x.stages.edit;
        return s.save(fresh);
      };
      const ctx = { moss: moss(), store: s, settings, project: p, save, emit: (e) => ev(id, e), signal: ac.signal, ffmpeg: svc.tools().ffmpeg };
      try {
        await produce(ctx, what || 'all', shots);
        const allClips = p.plan.shots.every((x) => p.assets.clips[x.n]?.file);
        p.stages.generate = allClips ? 'done' : 'partial';
        if (p.assets.final?.file) p.stages.edit = p.assets.final.missing?.length ? 'partial' : 'done';
        save(p);
        ev(id, { stage: 'job', status: 'done' });
      } catch (e) {
        p.stages.generate = 'partial';
        save(p);
        ev(id, { stage: 'job', status: 'failed', error: e.message });
      } finally {
        jobs.delete(id);
      }
    })();
    return { started: true };
  });
  handle('lab:stop', (id) => { jobs.get(id)?.abort(); return true; });
  handle('lab:running', (id) => jobs.has(id));
  handle('lab:fork', (id, note) => store().fork(id, note || ''));
  handle('lab:remove', (id) => { store().remove(id); return true; });
  handle('lab:reveal', (id) => { svc.shell.showItemInFolder(path.join(store().dir(id), 'project.json')); return true; });
  handle('lab:export', async (id) => {
    const p = store().get(id);
    if (!p.assets.final?.file) throw new Error('还没有成片。');
    const r = await svc.dialog.showSaveDialog(svc.win(), { defaultPath: `${(p.plan?.director?.title || p.id).replace(/[\\/:*?"<>|]/g, '_')}.mp4` });
    if (r.canceled) return null;
    fs.copyFileSync(store().abs(p.assets.final.file), r.filePath);
    return r.filePath;
  });
  handle('media:models', async () => moss().availableModels());
}
