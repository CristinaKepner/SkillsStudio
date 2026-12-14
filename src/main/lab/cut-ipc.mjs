// IPC for films cut from the user's own footage (project.mode === 'cut'): listen to the clips,
// let a model pick the sentences and pictures, cut the pauses, lay the package over.
import fs from 'node:fs';
import path from 'node:path';
import { readPcm, envelope, detectSpeech, transcribe, linesOf, talkShare, TIGHTEN } from './speech.mjs';
import { pickPrompt, cleanPick, allTalk, buildTimeline, brollMoments, PICK_SYSTEM, PICK_SCHEMA } from './roughcut.mjs';
import { PACKAGES, resolveSpec, readPackageDir } from './package.mjs';
import { renderCut } from './cutrender.mjs';
import { probe } from './footage.mjs';
import { createMessage, baseParams, parseJsonReply } from '../llm.mjs';

const FRAME = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };
const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg'];

/** Models that can listen, best first: the listening model, then other Gemini models a key has. */
export function listenModels(settings, available = []) {
  const want = [settings.get('listenModel'), 'gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-3.1-pro-preview'].filter((m) => m && /gemini|audio/i.test(m));
  const have = new Set(available);
  const list = [...new Set(want)].filter((m) => !have.size || have.has(m));
  return list.length ? list : [...new Set(want)];
}

/**
 * Where people talk in a clip and what they say. A clip with no voice in it (or only a little
 * ambience) comes back with no lines. Failures to transcribe keep the islands, so the pauses can
 * still be cut, and say why in speechError.
 */
export async function hearClip({ ffmpeg, moss, models, clip, dir, signal }) {
  if (!clip.audio) return { islands: [], lines: [], talk: 0 };
  const db = envelope(await readPcm(ffmpeg, clip.path, { signal }));
  const sp = detectSpeech(db);
  const share = talkShare(sp.islands, clip.duration);
  if (!sp.islands.length || share < 0.08) return { islands: [], lines: [], talk: share, floor: sp.floor, level: sp.level };
  try {
    if (!moss) throw new Error('没有设置生成用的 Key，听写不了');
    const tr = await transcribe({ moss, models, ffmpeg, file: clip.path, islands: sp.islands, dir, signal });
    const lines = linesOf(clip.id, tr.islands);
    const said = lines.reduce((a, l) => a + l.e - l.s, 0);
    return { islands: tr.islands, lines: said >= 1.5 ? lines : [], talk: share, floor: sp.floor, level: sp.level, speechModel: tr.model, speechError: '' };
  } catch (e) {
    if (signal?.aborted) throw e;
    // No words, but the talk is still there: sentences from the pauses alone, so the cut can
    // still keep everything and close the pauses (no subtitles).
    const islands = sp.islands.map((x) => ({ ...x, kind: x.weak ? 'breath' : 'speech', text: '', end: false }));
    return { islands, lines: linesOf(clip.id, islands), talk: share, floor: sp.floor, level: sp.level, speechError: String(e.message).slice(0, 200) };
  }
}

/** Packages to offer: the built-in ones, then the user's skills that carry a packaging.json. */
export function packageList(mineRoot) {
  const out = PACKAGES.map((p) => ({ id: p.id, name: p.name, blurb: p.blurb, builtin: true }));
  let names = [];
  try { names = mineRoot ? fs.readdirSync(mineRoot) : []; } catch {}
  for (const n of names) {
    try {
      const pk = readPackageDir(path.join(mineRoot, n));
      if (pk) out.push({ id: `skill:${n}`, name: [String(pk.name), String(pk.name)], blurb: [String(pk.blurb || ''), String(pk.blurb || '')], builtin: false });
    } catch {}
  }
  return out;
}

export function packageSpec(id, mineRoot) {
  if (String(id || '').startsWith('skill:') && mineRoot) {
    const name = String(id).slice(6);
    if (!/^[^/\\]+$/.test(name) || name.startsWith('.')) throw new Error('包装技能名不对。');
    const pk = readPackageDir(path.join(mineRoot, name));
    if (!pk) throw new Error('这个包装技能里没有 packaging.json。');
    return pk.spec;
  }
  return (PACKAGES.find((p) => p.id === id) || PACKAGES[0]).spec;
}

/**
 * The paper edit from a model. The app's own model first (structured output); without one, a
 * model on the generation keys. Returns {json, model}.
 */
async function askPick({ client, model, moss, fallback, user, signal }) {
  const hint = `\n\n回复一个 JSON 对象，不要别的文字，符合这个 schema：${JSON.stringify(PICK_SCHEMA)}`;
  let first = null;
  if (client && model) {
    try {
      const params = { ...baseParams(model, { effort: 'medium' }), max_tokens: 16000, system: PICK_SYSTEM, messages: [{ role: 'user', content: user }], output_config: { effort: 'medium', format: { type: 'json_schema', schema: PICK_SCHEMA } }, __jsonHint: hint.trim() };
      const msg = await createMessage(client, params, { signal });
      return { json: parseJsonReply(msg), model };
    } catch (e) {
      if (signal?.aborted) throw e;
      first = e;
    }
  }
  for (const m of fallback) {
    try {
      const { json } = await moss.chatJSON({ model: m, system: PICK_SYSTEM, user: user + hint, maxTokens: 12000, signal });
      return { json, model: m };
    } catch (e) {
      if (signal?.aborted) throw e;
      first ||= e;
    }
  }
  throw first || new Error('没有能挑内容的模型');
}

/** Where a sentence goes back in when the user ticks it again: after the kept sentence just before it in the same clip. */
export function insertLine(cut, footage, lineId) {
  const order = [];
  for (const f of footage || []) for (const l of f.lines || []) order.push(l.id);
  const at = order.indexOf(lineId);
  const kept = new Set(cut.filter((c) => c.line).map((c) => c.line));
  for (let i = at - 1; i >= 0; i--) {
    if (!kept.has(order[i])) continue;
    const k = cut.findIndex((c) => c.line === order[i]);
    return [...cut.slice(0, k + 1), { line: lineId, cover: '' }, ...cut.slice(k + 1)];
  }
  for (let i = at + 1; i < order.length; i++) {
    if (!kept.has(order[i])) continue;
    const k = cut.findIndex((c) => c.line === order[i]);
    return [...cut.slice(0, k), { line: lineId, cover: '' }, ...cut.slice(k)];
  }
  return [...cut, { line: lineId, cover: '' }];
}

/**
 * deps: {handle, store(), moss(), settings, svc, ev(id, e), jobs, ff(), traces, persona(), learn}
 */
export function registerCut(deps) {
  const { handle, store, moss, settings, svc, ev, jobs, ff, traces } = deps;
  const mineRoot = () => svc.mineRoot?.();

  handle('lab:packages', () => packageList(mineRoot()));

  // The user's changes to the cut: which sentences, in what order, pictures over talk, wording
  // of a subtitle, how tight, which package, which music. Rendering is a separate call.
  handle('lab:cutSet', (id, patch = {}) => {
    const s = store();
    const p = s.get(id);
    if (p.mode !== 'cut') throw new Error('这个实验不是素材剪辑。');
    const c = (p.cut ||= { tighten: 'tight', pkg: 'talk', fixes: {}, pick: null });
    if (patch.tighten && TIGHTEN[patch.tighten]) c.tighten = patch.tighten;
    if (patch.pkg) c.pkg = String(patch.pkg);
    if (patch.title !== undefined && c.pick) c.pick.title = String(patch.title).slice(0, 30);
    if (patch.fix && patch.fix.line) {
      const t = String(patch.fix.text ?? '').trim().slice(0, 400);
      c.fixes = { ...(c.fixes || {}) };
      if (t) c.fixes[patch.fix.line] = t; else delete c.fixes[patch.fix.line];
    }
    if (c.pick && patch.keep && patch.keep.line) {
      const { line, on } = patch.keep;
      const has = c.pick.cut.some((x) => x.line === line);
      if (on && !has) {
        c.pick.cut = insertLine(c.pick.cut, p.footage, line);
        c.pick.dropped = (c.pick.dropped || []).filter((d) => d.line !== line);
      } else if (!on && has) {
        c.pick.cut = c.pick.cut.filter((x) => x.line !== line);
        c.pick.dropped = [...(c.pick.dropped || []).filter((d) => d.line !== line), { line, why: '你去掉的' }];
      }
    }
    if (c.pick && patch.move && patch.move.key) {
      const i = c.pick.cut.findIndex((x) => (x.line || x.broll) === patch.move.key);
      const j = i + (patch.move.dir < 0 ? -1 : 1);
      if (i >= 0 && j >= 0 && j < c.pick.cut.length) [c.pick.cut[i], c.pick.cut[j]] = [c.pick.cut[j], c.pick.cut[i]];
    }
    if (c.pick && patch.cover && patch.cover.line) {
      const ok = !patch.cover.moment || brollMoments(p.footage).some((m) => m.id === patch.cover.moment);
      const it = c.pick.cut.find((x) => x.line === patch.cover.line);
      if (it && ok) it.cover = String(patch.cover.moment || '');
    }
    if (c.pick && patch.removeBroll) c.pick.cut = c.pick.cut.filter((x) => x.broll !== patch.removeBroll);
    if (patch.music === null) delete c.music;
    return s.save(p);
  });

  // A paper edit written by someone else (the user's own agent over the local connection): the
  // same ids the picker uses, cleaned the same way.
  handle('lab:cutApply', (id, edit = {}) => {
    const s = store();
    const p = s.get(id);
    if (p.mode !== 'cut') throw new Error('这个实验不是素材剪辑。');
    const c = (p.cut ||= { tighten: 'tight', pkg: 'talk', fixes: {}, pick: null });
    const pick = cleanPick({ ...edit, dropped: edit.dropped || [] }, p.footage);
    if (!pick.cut.length) throw new Error('cut 里没有认得的句子或画面 id（先用 cut_read 看 id）。');
    c.pick = { ...pick, title: pick.title || c.pick?.title || '' };
    c.pickModel = String(edit.via || 'agent');
    if (edit.tighten && TIGHTEN[edit.tighten]) c.tighten = edit.tighten;
    if (edit.package) c.pkg = String(edit.package);
    p.title = c.pick.title || p.title;
    return s.save(p);
  });

  // Music for the cut: a file the user picks (kept by path, like footage).
  handle('lab:cutMusic', async (id) => {
    const r = await svc.dialog.showOpenDialog(svc.win(), { properties: ['openFile'], filters: [{ name: 'Audio', extensions: AUDIO_EXT }] });
    const s = store();
    const p = s.get(id);
    if (r.canceled || !r.filePaths?.length) return p;
    (p.cut ||= { tighten: 'tight', pkg: 'talk', fixes: {}, pick: null }).music = { path: r.filePaths[0], name: path.basename(r.filePaths[0]) };
    return s.save(p);
  });

  /**
   * Make the cut. opts.repick (or no paper edit yet): ask the model to pick again, with
   * opts.instruction if given. Then tighten, render, package. Runs as the project's job.
   */
  handle('lab:cut', (id, opts = {}) => {
    if (jobs.has(id)) throw new Error('这个实验正在处理，等它结束或先停止。');
    const ac = new AbortController();
    jobs.set(id, ac);
    const signal = ac.signal;
    const s = store();
    const step = (name, detail = '', status = 'running') => ev(id, { stage: 'cut', step: name, status, detail });
    ev(id, { stage: 'job', status: 'running', what: 'cut' });
    const save = (fn) => { const x = s.get(id); fn(x); return s.save(x); };
    (async () => {
      try {
        await traces.run(id, { kind: 'cut', repick: !!opts.repick }, async () => {
          const ffmpeg = await ff();
          let p = s.get(id);
          if (p.mode !== 'cut') throw new Error('这个实验不是素材剪辑。');
          p.cut ||= { tighten: 'tight', pkg: 'talk', fixes: {}, pick: null };
          // 1. Listen: clips looked at before this existed (or whose transcript failed) get it now.
          // Without a generation key the clips cannot be transcribed or looked at; the pauses are still cut.
          let m = null;
          try { m = moss(); } catch {}
          const lm = m ? listenModels(settings, await m.availableModels().catch(() => [])) : [];
          const deaf = (p.footage || []).filter((f) => (f.audio && !f.islands) || f.status === 'new');
          for (const [i, f] of deaf.entries()) {
            step('listen', `${i + 1}/${deaf.length} ${f.name}`);
            const talk = f.audio && !f.islands ? await hearClip({ ffmpeg, moss: m, models: lm, clip: f, dir: s.abs(s.rel(id, 'footage', f.id)), signal }) : {};
            p = save((x) => { const it = x.footage.find((y) => y.id === f.id); if (it) Object.assign(it, talk, it.status === 'new' ? { status: 'done' } : {}); });
          }
          // 2. Pick.
          let pickModel = p.cut.pickModel || '';
          if (opts.repick || !p.cut.pick) {
            step('pick', '挑句子和画面');
            const user = pickPrompt({ brief: `${p.brief}${opts.instruction ? `\n这次的修改要求：${opts.instruction}` : ''}`, duration: p.duration, ratio: p.ratio, footage: p.footage, persona: deps.persona?.() || '' });
            let pick;
            try {
              const r = await askPick({ client: (() => { try { return svc.client(); } catch { return null; } })(), model: settings.get('model'), moss: m, fallback: m ? ['claude-opus-5-5', 'gpt-6.1-sol', 'gemini-3.1-pro-preview', 'gemini-4-hydrogen'] : [], user, signal });
              pick = cleanPick(r.json, p.footage);
              pickModel = r.model;
            } catch (e) {
              if (signal.aborted) throw e;
              pick = { ...allTalk(p.footage), note: `没挑成（${String(e.message).slice(0, 120)}），先按原顺序全用` };
              pickModel = '';
            }
            if (!pick.cut.length) pick = { ...allTalk(p.footage), note: '模型没挑出内容，先按原顺序全用' };
            p = save((x) => { x.cut = { ...x.cut, pick, pickModel, fixes: opts.repick ? {} : x.cut.fixes || {} }; x.title = pick.title || x.title; x.usage.llmCalls++; });
          }
          // 3. Tighten and lay out.
          step('tighten', TIGHTEN[p.cut.tighten] ? p.cut.tighten : 'tight');
          const tl = buildTimeline(p.cut.pick, p.footage, { tighten: p.cut.tighten });
          if (!tl.items.length) throw new Error('没有可剪的内容：素材里没听到说话，也没有能用的画面。');
          // The user's corrections of what was said replace that sentence's subtitles.
          for (const [line, text] of Object.entries(p.cut.fixes || {})) {
            const mine = tl.cues.filter((c) => c.line === line);
            if (!mine.length) continue;
            const one = { start: mine[0].start, end: mine[mine.length - 1].end, text, line };
            tl.cues = [...tl.cues.filter((c) => c.line !== line), one].sort((a, b) => a.start - b.start);
          }
          // 4. Render with the package.
          const spec = resolveSpec(packageSpec(p.cut.pkg, mineRoot()));
          const [W, H] = FRAME[p.ratio] || FRAME['16:9'];
          const music = spec.music?.file || (p.cut.music?.path && fs.existsSync(p.cut.music.path) ? p.cut.music.path : null);
          const dirRel = s.rel(id, 'cut');
          const stamp = Date.now().toString(36);
          const outRel = s.rel(id, `final-v${p.version || 1}-${stamp}.mp4`);
          step('render', `${tl.items.length} 段`);
          const r = await renderCut({
            ffmpeg, footage: p.footage, timeline: tl, spec, title: p.cut.pick.title, keywords: p.cut.pick.keywords || {}, W, H,
            dir: s.abs(dirRel), out: s.abs(outRel), music, probe: (f) => probe(ffmpeg, f), signal,
            onProgress: (e) => step(e.step === 'package' ? 'package' : 'render', e.step === 'piece' ? `${e.i}/${e.of}` : ''),
          });
          const raw = (p.footage || []).reduce((a, f) => a + (f.lines || []).reduce((b, l) => b + l.e - l.s, 0), 0);
          save((x) => {
            const old = x.assets.final?.file;
            x.assets.final = {
              file: outRel, srt: s.rel(id, path.basename(r.srt)), kind: 'cut', at: new Date().toISOString(), burned: r.burned,
              timeline: { total: r.total, items: tl.items, cues: tl.cues, chapters: tl.chapters, offset: r.offset, raw: Math.round(raw * 10) / 10 },
            };
            x.stages.edit = 'done';
            if (old && old !== outRel && old.startsWith(s.rel(id, 'final-v'))) {
              for (const f of [old, old.replace(/\.mp4$/, '.srt')]) { try { fs.rmSync(s.abs(f), { force: true }); } catch {} }
            }
            const kept = tl.items.filter((i) => i.kind === 'talk').length;
            x.chat.push({ role: 'agent', kind: 'job', text: `剪好了：${Math.round(r.total)} 秒，${kept} 句话${tl.items.length > kept ? `、${tl.items.length - kept} 段空镜` : ''}${x.cut.pick.note ? `。${x.cut.pick.note}` : ''}${r.burned ? '' : '。这台电脑的 ffmpeg 不能把字幕烧进画面，字幕放在了可开关的字幕轨里。'}`, at: new Date().toISOString() });
          });
          step('done', '', 'done');
        });
        ev(id, { stage: 'job', status: 'done' });
        deps.learn?.('film', { title: s.get(id).title, project: s.get(id).root || id });
      } catch (e) {
        const halted = signal.aborted || /aborted/i.test(String(e.message));
        try { save((x) => { x.chat.push({ role: 'agent', kind: 'job', text: halted ? '剪辑已停止。' : `没剪成：${String(e.message).slice(0, 300)}`, error: !halted, at: new Date().toISOString() }); }); } catch {}
        step('failed', halted ? '' : e.message, 'failed');
        ev(id, { stage: 'job', status: halted ? 'done' : 'failed', error: halted ? '' : e.message });
      } finally {
        jobs.delete(id);
      }
    })();
    return { started: true };
  });
}
