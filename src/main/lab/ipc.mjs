// IPC surface of the Lab. Registered from main.mjs with the app's shared services.
import fs from 'node:fs';
import path from 'node:path';
import { LabStore } from './store.mjs';
import { planAll, replanStage, staleAfter } from './plan.mjs';
import { createStageTools } from './directorx-tools.mjs';
import { agentTurn, applyLedger, describeProposals } from './agent.mjs';
import { produce, estimate } from './produce.mjs';
import { PLAN_STAGES } from './schema.mjs';
import { createMoss } from '../media/moss.mjs';
import { Persona } from './persona.mjs';
import { insights, recommend, STAGE_ROLE } from './recommend.mjs';
import { mineEntries } from './mine.mjs';
import { watchCall } from './live.mjs';

const ROLES = ['结构', '运镜', '光效', '声音', '风格', '节奏', '题材', '表演', '转场'];

/**
 * svc: {handle, settings, net, emit, client(), tools(), resources, candStore(), dialog, shell, win(), mineRoot()}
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
  const baseCatalog = () => (catCache ||= JSON.parse(fs.readFileSync(path.join(svc.resources, 'catalog.json'), 'utf8')));
  // The bundled library plus the user's own skills, so both can be picked and recommended.
  const catalog = () => {
    const c = baseCatalog();
    const mine = svc.mineRoot ? mineEntries(svc.mineRoot()) : [];
    return mine.length ? { ...c, skills: [...mine, ...c.skills] } : c;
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
    return {
      ...p,
      ingredients: (p.ingredients || []).map((i) => {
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
      const args = { client: svc.client(), model: settings.get('model'), project: materialize(p), catalog: cat, resources: svc.resources, persona: persona().digest(cat), signal, onProgress: w.onProgress };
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
      w.end();
      const det = planDetails(next);
      for (const st of steps) trace(id, tr, st, 'done', det[st]);
      ev(id, { stage: stage || 'director', status: 'done' });
      return fresh;
    } catch (e) {
      w.end();
      for (const st of steps) if (status(st) !== 'done') trace(id, tr, st, 'failed', signal?.aborted ? '已停止' : String(e.message).slice(0, 80));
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
    if ((p.ingredients || []).some((x) => x.id === s.id)) return null;
    const guess = s.pack === 'references' ? '结构' : s.labels?.craft?.includes('运镜') ? '运镜' : s.labels?.craft?.includes('光效') ? '光效' : s.labels?.craft?.includes('声音') ? '声音' : s.labels?.craft?.includes('转场') ? '转场' : '风格';
    p.ingredients.push({ id: s.id, kind: s.pack === 'references' ? 'video' : 'skill', path: s.path, title: s.title || s.name, role: ROLES.includes(role) ? role : guess, note: note || '', preview: s.preview || null });
    return s;
  }

  handle('lab:list', () => store().list());
  handle('lab:get', (id) => store().get(id));
  handle('lab:create', ({ brief, duration, ratio, ingredients } = {}) => {
    const p = store().create({ brief: String(brief || ''), duration: Number(duration) || 60, ratio: ratio || '16:9' });
    for (const id of ingredients || []) { const s = addIngredient(p, { id }); if (s) learn('skill', { id: s.id, title: s.title || s.name, project: p.id }); }
    learn('experiment', { project: p.id });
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
  handle('lab:plan', async (id, { stage, instruction } = {}) => {
    const ac = startCall(id);
    try { return await plan(id, stage, instruction, [], ac.signal); } finally { endCall(id, ac); }
  });
  handle('lab:cancel', (id) => { calls.get(id)?.abort(); return true; });
  handle('lab:insights', (id) => insights(store().get(id)));
  handle('lab:recommend', (id, { stage, limit } = {}) => {
    const p = store().get(id);
    const insight = insights(p)[stage] || null;
    return { insight, role: STAGE_ROLE[stage] || '风格', items: recommend({ catalog: catalog(), project: p, stage, persona: persona().usage(), insight, limit: Math.min(20, Number(limit) || 10) }) };
  });
  handle('persona:get', () => persona().view());
  handle('persona:set', ({ enabled } = {}) => { persona().setEnabled(enabled); return persona().view(); });
  handle('persona:forget', (which) => { persona().forget(String(which || '')); return persona().view(); });
  handle('persona:reflect', async () => { await persona().reflect({ client: svc.client(), model: settings.get('model') }); return persona().view(); });
  handle('lab:estimate', (id, { what, shots } = {}) => estimate(store().get(id), what, shots, prices()));

  handle('lab:chat', async (id, { text, choice } = {}) => {
    const s = store();
    let p = s.get(id);
    const said = choice ? `${choice}` : String(text || '').trim();
    if (!said) return p;
    p.chat.push({ role: 'user', text: said, at: new Date().toISOString() });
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
      if (!p.brief) { p.brief = said; s.save(p); }
      const ings = p.ingredients || [];
      trace(id, tr, 'read', 'done', ings.length ? `${ings.length} 条参考 · 借${[...new Set(ings.map((i) => i.role))].join('、')}` : '没有参考');
      const cat = catalog();
      const mem = persona().digest(cat);
      if (mem) trace(id, tr, 'memory', 'done', `用上 ${(mem.match(/^- /gm) || []).length + (/常用技能：/.test(mem) ? 1 : 0)} 条我的偏好`);
      trace(id, tr, 'think', 'running');
      const w = watchCall((e) => ev(id, e), { kind: 'agent', step: 'think' });
      let turn;
      const stage = svc.ensureDirectorX && createStageTools(svc.ensureDirectorX, id, {signal: ac.signal});
      try {
        turn = await agentTurn({
          client: svc.client(), model: settings.get('model'), project: materialize(p), catalog: cat,
          message: said, persona: mem, signal: ac.signal, onProgress: w.onProgress, stage,
          onModelCall: () => {
            const current = s.get(id);
            current.usage.llmCalls++;
            s.save(current);
          },
          confirmStageImages: async () => {
            const result = await svc.dialog.showMessageBox(svc.win(), {
              type:'question', message:'允许导演在本次对话中查看画面？',
              detail:'3D 预演或参考片的选定帧将发送给当前对话模型 ' + settings.get('model') + '。',
              buttons:['仅使用文字', '发送画面'], defaultId:0, cancelId:0, signal:ac.signal,
            });
            return result.response === 1;
          },
          onStage: (sequence, tool, status) => trace(id, tr, `3D #${sequence}`, status, tool),
        });
      } finally {
        w.end();
        await stage?.close();
      }
      trace(id, tr, 'think', 'done', [turn.edits.length ? `${turn.edits.length} 处改动` : '', turn.proposals.length ? `${turn.proposals.length} 个提议` : '', turn.ask ? '有一个问题' : ''].filter(Boolean).join(' · ') || '想好了');
      p = s.get(id);
      const ledgerBefore = new Map((p.ledger || []).map((l) => [l.id, `${l.state}|${l.text}`]));
      p.ledger = applyLedger(p.ledger, turn.ledger, p.chat.length);
      const learned = p.ledger.filter((l) => ledgerBefore.get(l.id) !== `${l.state}|${l.text}`).map((l) => ({ text: l.text, state: l.state }));
      for (const l of learned) if (l.state === '生效') learn('ledger', { text: l.text, project: root });
      const done = [];
      // No plan yet: plan first, so the agent's shot edits have shots to land on. A director
      // re-plan redoes every station, so other re-plans in the same turn are dropped.
      let replans = turn.edits.filter((e) => e.type === 'replan');
      const needsInitialPlan = !p.plan && (!turn.usedStage || turn.edits.some(e => e.type === 'replan' || e.type === 'set_shot') || turn.proposals.length > 0);
      if (replans.some((r) => r.stage === 'director') || needsInitialPlan) replans = [{ type: 'replan', stage: 'director', instruction: (replans.find((r) => r.stage === 'director') || {}).instruction || '' }];
      const hadPlan = !!p.plan;
      if (needsInitialPlan && p.brief) {
        s.save(p);
        p = await plan(id, 'director', replans[0].instruction, tr, ac.signal);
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
        p = await plan(id, PLAN_STAGES.includes(r.stage) ? r.stage : 'director', r.instruction, tr, ac.signal);
        done.push(`重做了${{ director: '导演规划', shots: '镜头规划', camera: '运镜', lighting: '光效', sound: '声音' }[r.stage] || '规划'}`);
      }
      p = s.get(id);
      const planned = tr.some((r) => PLAN_STAGES.includes(r.step) && r.status === 'done');
      p.chat.push({ role: 'agent', text: turn.reply, ask: turn.ask, proposals: describeProposals(p, turn.proposals, prices()), done, learned, planned, trace: tr.map(({ step, status, detail, ms }) => ({ step, status, detail, ms })), at: new Date().toISOString() });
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
  });

  handle('lab:generate', (id, { what, shots } = {}) => {
    if (jobs.has(id)) throw new Error('这个实验正在生成，等它结束或先停止。');
    const ac = new AbortController();
    jobs.set(id, ac);
    const s = store();
    const p = s.get(id);
    p.stages.generate = 'running';
    s.save(p);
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
      if (svc.needFfmpeg && !svc.tools().ffmpeg) { ev(id, { stage: 'generate', item: 'ffmpeg', status: 'running', note: 'downloading' }); await svc.needFfmpeg().then(() => ev(id, { stage: 'generate', item: 'ffmpeg', status: 'done' }), (e) => ev(id, { stage: 'generate', item: 'ffmpeg', status: 'failed', error: e.message })); }
      const ctx = { moss: moss(), store: s, settings, project: p, save, emit: (e) => ev(id, e), signal: ac.signal, ffmpeg: svc.tools().ffmpeg };
      try {
        await produce(ctx, what || 'all', shots);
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
  });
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
  handle('lab:reveal', (id) => { svc.shell.showItemInFolder(path.join(store().dir(id), 'project.json')); return true; });
  handle('lab:export', async (id) => {
    const p = store().get(id);
    if (!p.assets.final?.file) throw new Error('还没有成片。');
    const r = await svc.dialog.showSaveDialog(svc.win(), { defaultPath: `${(p.plan?.director?.title || p.id).replace(/[\\/:*?"<>|]/g, '_')}.mp4` });
    if (r.canceled) return null;
    fs.copyFileSync(store().abs(p.assets.final.file), r.filePath);
    learn('film', { title: p.plan?.director?.title, project: p.root || p.id });
    return r.filePath;
  });
  handle('media:models', async () => moss().availableModels());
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
  return {
    director: [(d.acts || []).length ? `${d.acts.length} 幕` : '', d.mood_curve || ''].filter(Boolean).join(' · ').slice(0, 60),
    shots: `${shots.length} 镜 · ${total}s`,
    camera: Object.entries(moves).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${w} ${n}`).join(' · '),
    lighting: String(shots[0]?.lighting || '').slice(0, 40),
    sound: [`对白 ${lines} 镜`, `音效 ${sfx} 镜`, d.music?.bpm ? `${d.music.bpm} BPM` : ''].filter(Boolean).join(' · '),
  };
}
