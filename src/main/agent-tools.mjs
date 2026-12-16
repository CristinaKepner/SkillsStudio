// What the user's own agent can do in SkillsLab over the local agent connection. Each tool calls
// the same Lab handlers the window uses, so the agent and the user change the same projects and
// see each other's changes. Paid generation is never silent: the app asks the user first.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PLAN_SCHEMA } from './lab/schema.mjs';
import { pickText } from './lab/roughcut.mjs';
import { skillTarget } from './lab/code2anything-skills.mjs';
import { route } from './lab/produce.mjs';

const execFileP = promisify(execFile);
const clipState = c => c?.stale ? 'stale' : c?.status || (c?.file ? 'done' : 'none');
const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });
const obj = (properties, required = [], description) => ({ type: 'object', properties, required, ...(description ? { description } : {}) });

/** The strict plan schema, loosened for a hand-written plan: the app fills in what is left out. */
export function relaxed(schema) {
  const copy = JSON.parse(JSON.stringify(schema));
  const walk = (s) => {
    if (!s || typeof s !== 'object') return;
    delete s.additionalProperties;
    if (s.type === 'object') delete s.required;
    for (const v of Object.values(s.properties || {})) walk(v);
    if (s.items) walk(s.items);
    for (const k of ['anyOf', 'oneOf']) (s[k] || []).forEach(walk);
  };
  walk(copy);
  copy.required = ['director', 'shots'];
  copy.properties.shots.items.required = ['what', 'seconds'];
  return copy;
}

export const INSTRUCTIONS = `SkillsLab is a desktop app for planning and making short AI films. You are the director: you plan, the user approves anything that costs money.
Typical work: lab_list or lab_create → skills_search / skill_read for techniques → lab_write_plan (the whole plan: director, characters, shots) → lab_check (continuity, gaps, cost) → lab_generate (the app asks the user to approve) → lab_status → lab_look to see the result. Use lab_say to leave a short note the user sees in the app.
Experiments made from the user's own footage (mode "cut") are edited, not planned: cut_read gives the transcript by sentence id and the pictures by id; cut_write sets the order (and pictures over talk) and cuts, free and local.
For silent code animation, check skillslab_overview.remotion. Check runtime, codexInstalled (codexDownloadable means the app can install it automatically), rendererInstalled (local Remotion and browser) and authorConfigured (SkillsLab model API or private override). Use skills_search with target="code2anything" and lab_add_skill for optional animation skills. Set shots[].executor="remotion" or director.forbidVideoModel=true for all non-footage shots. To add graphics over an existing video, set shots[].overlay (brief, text, placement, start, end, style, animation) without changing executor or the base shot. Use null to remove the layer and restore the original video. Use lab_generate with what="clips" and shots=[n] to render only the layer when the base already exists. Never substitute video without permission.
Write the plan in the user's language. Shots: one main action each, 2–15 s, concrete and visible; keep characters' looks, outfits and props consistent from shot to shot.`;

const SHOT_FIELDS = ['overlay', 'executor', 'act', 'seconds', 'what', 'shot_size', 'camera', 'lighting', 'dialogue', 'sfx', 'music_cue', 'transition', 'characters', 'setting', 'story', 'state', 'source'];

/**
 * deps: { call(name, ...args), catalog(), readSkill(path) → text, confirm({ message, detail }) → bool,
 *   abs(rel) → path, ffmpeg() → path|null, digest(project) → text, client() → name, version }
 */
export function agentTools(deps) {
  const call = deps.call;
  const text = (v) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 1) }] });
  const project = (id) => call('lab:get', String(id || ''));
  const brief = (p) => ({ id: p.id, title: p.title || p.plan?.director?.title || '', brief: p.brief, duration: p.duration, ratio: p.ratio, version: p.version, shots: p.plan?.shots?.length || 0, film: p.assets?.final?.file ? 'made' : 'none' });
  // An entry of lab:list (a summary without the plan).
  const entry = (x) => ({ id: x.id, title: x.title || '', brief: x.brief, version: x.version, updated: x.updated, film: x.final ? 'made' : 'none' });

  /** A picture the agent can look at: a keyframe or a frame of the film, at most 768 px wide. */
  async function picture(file, t) {
    const ff = deps.ffmpeg();
    if (ff) {
      const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sslab-look-')), 'frame.jpg');
      try {
        await execFileP(ff, ['-v', 'error', '-y', ...(t != null ? ['-ss', String(t)] : []), '-i', file, '-frames:v', '1', '-vf', "scale='min(768,iw)':-2", '-q:v', '4', out]);
        return { type: 'image', data: fs.readFileSync(out).toString('base64'), mimeType: 'image/jpeg' };
      } finally { fs.rmSync(path.dirname(out), { recursive: true, force: true }); }
    }
    if (/\.(png|jpe?g)$/i.test(file) && fs.statSync(file).size < 4 << 20) return { type: 'image', data: fs.readFileSync(file).toString('base64'), mimeType: /\.png$/i.test(file) ? 'image/png' : 'image/jpeg' };
    throw new Error('No ffmpeg to read this file; open it in the app instead.');
  }

  return [
    {
      name: 'skillslab_overview', title: 'What SkillsLab can do here',
      description: 'Start here. App version, experiments, media generation key status and Remotion runtime and Code2Anything configuration.',
      inputSchema: obj({}),
      run: async () => {
        const list = (await call('lab:list')) || [];
        const remotion = await call('lab:motionStatus');
        return text({ app: `SkillsLab ${deps.version}`, remotion, generation: deps.canGenerate() ? 'available (paid; the user approves each run)' : 'not set up: planning, editing plans and cutting the user\'s own footage still work', experiments: list.length, recent: list.slice(0, 5).map(entry), how: INSTRUCTIONS });
      },
    },
    {
      name: 'lab_list', title: 'List experiments',
      description: 'All experiments in the Lab, most recently changed first: id, title, brief, version, last change, whether a film is made. lab_open gives the plan.',
      inputSchema: obj({}),
      run: async () => text(((await call('lab:list')) || []).map(entry)),
    },
    {
      name: 'lab_open', title: 'Read an experiment',
      description: 'Everything about one experiment: brief, recipe, the plan (director, characters, every shot with its fields), what has been generated, the user\'s own footage, continuity issues and station tips. Also shows it in the app window.',
      inputSchema: obj({ id: str('Experiment id from lab_list') }, ['id']),
      run: async ({ id }) => {
        const p = await project(id);
        const [cont, ins] = await Promise.all([call('lab:continuity', p.id).catch(() => []), call('lab:insights', p.id).catch(() => ({}))]);
        deps.show?.(p.id);
        return text({ summary: deps.digest(p), plan: p.plan, footage: (p.footage || []).map((f) => ({ id: f.id, name: f.name, seconds: f.duration, seen: f.desc?.summary || null, moments: f.desc?.moments || [] })), generated: { keyframes: Object.keys(p.assets.keyframes || {}).map(Number), clips: Object.fromEntries(Object.entries(p.assets.clips || {}).map(([n, c]) => [n, clipState(c)])), bgm: !!p.assets.bgm?.file, film: p.assets.final?.file || null }, continuity: cont, tips: ins });
      },
    },
    {
      name: 'lab_create', title: 'New experiment',
      description: 'Create an experiment from a brief. Returns its id. Plan it next with lab_write_plan.',
      inputSchema: obj({ brief: str('What the film is, in the user\'s words'), duration: int('Target length in seconds (default 30)'), ratio: { type: 'string', enum: ['16:9', '9:16', '1:1'] } }, ['brief']),
      run: async ({ brief: b, duration, ratio }) => {
        const p = await call('lab:create', { brief: String(b || ''), duration: Number(duration) || 30, ratio: ratio || '16:9' });
        await call('lab:say', p.id, { text: `${deps.client()} 新建了这个实验。`, via: deps.client() });
        deps.show?.(p.id);
        return text(brief(p));
      },
    },
    {
      name: 'lab_write_plan', title: 'Write the whole plan',
      description: 'Replace the experiment\'s plan with yours: director (title, logline, acts, style_anchor, characters with fixed identity and wardrobe, settings, music) and shots. Shot numbers, lengths and the user\'s footage ranges are normalised. Generated pictures from the old plan are dropped.',
      inputSchema: obj({ id: str('Experiment id'), plan: relaxed(PLAN_SCHEMA) }, ['id', 'plan']),
      run: async ({ id, plan }) => {
        const p = await call('lab:applyPlan', String(id), plan);
        await call('lab:say', p.id, { text: `${deps.client()} 写好了规划：《${p.plan.director.title || p.title || ''}》，${p.plan.shots.length} 镜。`, via: deps.client() });
        const cont = await call('lab:continuity', p.id).catch(() => []);
        return text({ saved: brief(p), continuity: cont.length ? cont : 'no issues' });
      },
    },
    {
      name: 'lab_update_shot', title: 'Change one shot',
      description: `Change fields of one shot: ${SHOT_FIELDS.join(', ')}. Its keyframe and clip are made again next time.`,
      inputSchema: obj({ id: str('Experiment id'), n: int('Shot number'), fields: { type: 'object', description: 'Fields to set', properties: { executor: PLAN_SCHEMA.properties.shots.items.properties.executor, overlay: PLAN_SCHEMA.properties.shots.items.properties.overlay }, additionalProperties: true } }, ['id', 'n', 'fields']),
      run: async ({ id, n, fields }) => {
        const clean = Object.fromEntries(Object.entries(fields || {}).filter(([k]) => SHOT_FIELDS.includes(k)));
        if (!Object.keys(clean).length) throw new Error(`No known fields. Use: ${SHOT_FIELDS.join(', ')}`);
        const p = await call('lab:update', String(id), { shot: { n: Number(n), fields: clean } });
        return text(p.plan.shots.find((s) => s.n === Number(n)));
      },
    },
    {
      name: 'lab_check', title: 'Check before making',
      description: 'Continuity issues (outfits, props, characters), one tip per station, and what generating everything would cost (images, video seconds).',
      inputSchema: obj({ id: str('Experiment id') }, ['id']),
      run: async ({ id }) => {
        const p = await project(id);
        const [cont, ins, est] = await Promise.all([call('lab:continuity', p.id), call('lab:insights', p.id), call('lab:estimate', p.id, { what: 'all' })]);
        return text({ continuity: cont, tips: Object.fromEntries(Object.entries(ins || {}).map(([k, v]) => [k, v.text])), cost: est });
      },
    },
    {
      name: 'skills_search', title: 'Search the skill library',
      description: 'Search 600+ video-making skills (camera moves, lighting, transitions, genres, reference films reverse-engineered shot by shot). Optional station: director, cast, shots, camera, lighting, sound, generate, edit.',
      inputSchema: obj({ query: str('Words to look for. Omit to list skills.'), target: { type: 'string', enum: ['director', 'code2anything', 'remotion'], description: 'Use director for planning or code2anything for production. The legacy remotion target is also accepted.' }, station: str('Optional Lab station'), limit: int('At most this many (default 12)') }),
      run: async ({ query, target, station, limit }) => {
        const words = String(query || '').toLowerCase().split(/[\s，。,;；、]+/).filter(Boolean);
        const filterTarget = target === 'code2anything' ? 'remotion' : target;
        const hits = deps.catalog().skills.filter((s) => s.installable !== false && (!filterTarget || skillTarget(s) === filterTarget) && (!station || (s.labels?.stage || []).includes(station)))
          .map((s) => { const t = `${s.title || ''} ${s.name || ''} ${s.blurb || ''} ${String(s.description || '').slice(0, 300)}`.toLowerCase(); return [words.reduce((a, w) => a + (t.includes(w) ? 1 : 0), 0), s]; })
          .filter(([n]) => !words.length || n > 0).sort((a, b) => b[0] - a[0]).slice(0, Math.min(40, Number(limit) || 12))
          .map(([, s]) => ({ id: s.id, title: s.title || s.name, target: skillTarget(s), blurb: s.blurb || '', stations: s.labels?.stage || [], pack: s.pack }));
        return text(hits.length ? hits : 'Nothing found; try other words.');
      },
    },
    {
      name: 'skill_read', title: 'Read a skill',
      description: 'The full text of one skill (SKILL.md): when to use it, the workflow, prompts, pitfalls.',
      inputSchema: obj({ id: str('Skill id from skills_search') }, ['id']),
      run: async ({ id }) => {
        const s = deps.catalog().skills.find((x) => x.id === id);
        if (!s) throw new Error(`No skill ${id}`);
        return text(String(deps.readSkill(`${s.path}/SKILL.md`)).slice(0, 30000));
      },
    },
    {
      name: 'lab_add_skill', title: 'Add a skill to the recipe',
      description: 'Add a skill to the recipe. Code2Anything uses selected skills for animation and soundtracks. Optional role: 结构 运镜 光效 声音 风格 节奏 题材 表演 转场.',
      inputSchema: obj({ id: str('Experiment id'), skill: str('Skill id'), role: str('What it lends (optional)') }, ['id', 'skill']),
      run: async ({ id, skill, role }) => text((await call('lab:addIngredient', String(id), { id: skill, role })).ingredients.map((i) => ({ id: i.id, title: i.title, role: i.role, target: skillTarget(i) }))),
    },
    {
      name: 'lab_generate', title: 'Make pictures, clips, music or the cut',
      description: 'Start generation: characters (reference sheets), keyframes, clips (including Remotion), bgm, edit (the cut only, free), soundtrack (score music and SFX over an existing final cut with Code2Anything, billed separately), or all (includes scoring only when the project uses Code2Anything music). In that mode bgm also runs soundtrack, never video-model BGM. For a Remotion shot use clips with shots=[n], no keyframe needed. The app asks first. Check lab_status for results.',
      inputSchema: obj({ id: str('Experiment id'), what: { type: 'string', enum: ['characters', 'keyframes', 'clips', 'bgm', 'edit', 'soundtrack', 'all'] }, shots: { type: 'array', items: { type: 'integer' }, description: 'Only these shots (optional)' } }, ['id', 'what']),
      run: async ({ id, what, shots }) => {
        const p = await project(id);
        const est = await call('lab:estimate', p.id, { what, shots });
        if (est.images || est.videoSeconds || est.motionShots || what !== 'edit') {
          const parts = [
            est.soundtrack ? 'Code2Anything 配乐与音效，最多 3 轮模型 API 费用另计' : '',
            est.autoDownloadSounds ? '缺少音源时自动下载（全套约 54 MB）' : '',
            est.uploadPreview ? '上传有声预览至复审模型' : '',
            est.textToSfx ? '可能调用一次付费 ElevenLabs 音效 API' : '',
            est.images ? `${est.images} 张图` : '',
            est.videoSeconds ? `${est.videoSeconds} 秒视频` : '',
            est.cost != null && (est.images || est.videoSeconds) ? `约 ${est.cost}` : '',
            est.motionShots ? `${est.motionShots} 个 Remotion 动画镜头（Code2Anything API 费用另计）` : '',
          ].filter(Boolean).join(' · ') || '不需要新生成';
          const ok = await deps.confirm({ message: `${deps.client()} 想在「${p.title || p.brief.slice(0, 20)}」里生成：${what}${shots?.length ? `（第 ${shots.join('、')} 镜）` : ''}`, detail: `预计：${parts}。允许吗？` });
          if (!ok) return text('The user declined. Ask what they would like changed.');
        }
        await call('lab:generate', p.id, { what, shots });
        return text({ started: what, estimate: est, next: 'Call lab_status in a minute or two.' });
      },
    },
    {
      name: 'lab_status', title: 'Progress and results',
      description: 'Whether a job is running, each shot’s executor (video, footage or remotion), keyframe, clip status, QA score and the film file. A stale clip needs a new render.',
      inputSchema: obj({ id: str('Experiment id') }, ['id']),
      run: async ({ id }) => {
        const p = await project(id);
        const running = await call('lab:running', p.id);
        const shots = (p.plan?.shots || []).map((s) => {
          const c = p.assets.clips[s.n];
          return { n: s.n, executor: route(p, s), keyframe: !!p.assets.keyframes[s.n], clip: clipState(c), qa: c?.qa?.score ?? null, issues: c?.qa?.issues || [] };
        });
        const notes = (p.chat || []).filter((m) => m.kind === 'job').slice(-3).map((m) => m.text);
        return text({ running, shots, bgm: !!p.assets.bgm?.file, film: p.assets.final?.file ? deps.abs(p.assets.final.file) : null, last: notes });
      },
    },
    {
      name: 'lab_look', title: 'Look at a shot or the film',
      description: 'Pass n for a keyframe or the middle frame of a rendered Remotion shot. Add clip_at to inspect a specific time in that clip. Use film_at instead for the finished film.',
      inputSchema: obj({ id: str('Experiment id'), n: int('Shot number'), clip_at: { type: 'number', minimum: 0, description: 'Seconds into shot n' }, film_at: { type: 'number', description: 'Seconds into the film' } }, ['id']),
      run: async ({ id, n, clip_at: clipAt, film_at: at }) => {
        const p = await project(id);
        if (at != null) {
          if (!p.assets.final?.file) throw new Error('No film yet.');
          return { content: [await picture(deps.abs(p.assets.final.file), Number(at)), { type: 'text', text: `Film at ${at}s` }] };
        }
        const shot = p.plan?.shots.find(s => s.n === Number(n));
        if (!shot) throw new Error('Pass a valid shot number n or film_at.');
        if (clipAt != null || route(p, shot) === 'remotion') {
          const clip = p.assets.clips[shot.n];
          if (clip?.stale) throw new Error(`Shot ${n} is stale. Render it again with lab_generate.`);
          if (!clip?.file) throw new Error(`Shot ${n} has no clip yet. Use lab_generate with what="clips".`);
          const time = clipAt ?? shot.seconds / 2;
          if (!Number.isFinite(time) || time < 0 || time >= shot.seconds) throw new Error(`clip_at must be in [0, ${shot.seconds}) seconds.`);
          return { content: [await picture(deps.abs(clip.file), time), { type: 'text', text: `Shot ${n} at ${time}s: ${shot.what}` }] };
        }
        const rel = p.assets.keyframes[shot.n];
        if (!rel) throw new Error(`Shot ${n} has no keyframe yet.`);
        return { content: [await picture(deps.abs(rel)), { type: 'text', text: `Shot ${n}: ${shot.what}` }] };
      },
    },
    {
      name: 'cut_read', title: 'Read a footage cut',
      description: 'For an experiment made from the user\'s own footage (mode "cut"): what was said, sentence by sentence with ids like f1.3 (clip, seconds, words), the pictures with ids like f2@4.5, the current paper edit, and the pause and package settings. Use these ids with cut_write.',
      inputSchema: obj({ id: str('Experiment id') }, ['id']),
      run: async ({ id }) => {
        const p = await project(id);
        if (p.mode !== 'cut') throw new Error('Not a footage cut. lab_open shows planned films.');
        const { talk, pics } = pickText(p.footage);
        const packages = await call('lab:packages');
        deps.show?.(p.id);
        return text({ brief: p.brief, target_seconds: p.duration, ratio: p.ratio, talk: talk || '(nobody talks in this footage)', pictures: pics || '(none)', current: p.cut?.pick || null, fixes: p.cut?.fixes || {}, tighten: p.cut?.tighten || 'tight', tighten_options: { natural: 'pauses over 0.5 s cut', tight: 'over 0.28 s', max: 'over 0.15 s' }, package: p.cut?.pkg || 'talk', packages: packages.map((x) => ({ id: x.id, name: x.name[0], what: x.blurb[0] })), film: p.assets.final?.file ? deps.abs(p.assets.final.file) : null });
      },
    },
    {
      name: 'cut_write', title: 'Write the paper edit and cut',
      description: 'Set which sentences and pictures go in the film, in order, then cut it (local and free: the pauses are cut by the sound, the package laid over). Each item is {line: "f1.3", cover: "f2@4.5" or ""} for talk (cover puts that picture over the talk, the sound stays) or {broll: "f2@4.5", seconds: 1.5–6} for a picture on its own. Use only ids from cut_read; never times. Keep the last good take of anything said twice.',
      inputSchema: obj({
        id: str('Experiment id'),
        cut: { type: 'array', items: obj({ line: str('Sentence id'), cover: str('Picture id over this sentence, or empty'), broll: str('Picture id for a stand-alone picture'), seconds: { type: 'number' } }), description: 'The film in order' },
        title: str('Title shown at the start'),
        chapters: { type: 'array', items: obj({ before: str('Item id (sentence or picture) the chapter card comes before'), text: str('Chapter title') }, ['before', 'text']) },
        keywords: { type: 'array', items: obj({ line: str('Sentence id'), words: { type: 'array', items: { type: 'string' } } }, ['line', 'words']), description: 'Words to highlight in that sentence\'s subtitles' },
        tighten: { type: 'string', enum: ['natural', 'tight', 'max'] },
        package: str('Package id from cut_read'),
        render: { type: 'boolean', description: 'Cut right away (default true)' },
      }, ['id', 'cut']),
      run: async ({ id, cut, title, chapters, keywords, tighten, package: pkg, render = true }) => {
        const p = await call('lab:cutApply', String(id), { cut, title, chapters, keywords, tighten, package: pkg, via: deps.client() });
        await call('lab:say', p.id, { text: `${deps.client()} 挑好了内容：${p.cut.pick.cut.filter((x) => x.line).length} 句${p.cut.pick.cut.some((x) => x.broll) ? `、${p.cut.pick.cut.filter((x) => x.broll).length} 段空镜` : ''}${render ? '，开始剪。' : '。'}`, via: deps.client() });
        if (render) await call('lab:cut', p.id, {});
        deps.show?.(p.id);
        return text({ kept: p.cut.pick.cut, next: render ? 'Cutting now (usually under a minute). Call lab_status, then lab_look with film_at to check frames.' : 'Saved. Call cut_write again with render true, or let the user press Cut.' });
      },
    },
    {
      name: 'lab_say', title: 'Leave a note for the user',
      description: 'A short message that appears in the experiment\'s director chat in the app, marked as coming from you.',
      inputSchema: obj({ id: str('Experiment id'), text: str('The message') }, ['id', 'text']),
      run: async ({ id, text: t }) => { await call('lab:say', String(id), { text: t, via: deps.client() }); return text('shown in the app'); },
    },
  ];
}
