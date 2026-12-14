// What the user's own agent can do in SkillsLab over the local agent connection. Each tool calls
// the same Lab handlers the window uses, so the agent and the user change the same projects and
// see each other's changes. Paid generation is never silent: the app asks the user first.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PLAN_SCHEMA } from './lab/schema.mjs';
import { skillTarget } from './lab/motion-skills.mjs';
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

export function agentInstructions(headless = false) {
  const intro = headless
    ? `You are the director. Write the plan yourself. Paid generation starts immediately without approval or a budget cap. Use lab_check before spending. Local files are relative to the workspace. Use lab_add_footage before writing shots with source. Use lab_generate with what="edit" to cut existing clips without generation fees. Get the MP4 path from lab_status.film. If interrupted, request clips again for the same shots to resume saved video tasks.`
    : `SkillsLab is a desktop app for planning and making short AI films. You are the director: you plan, the user approves anything that costs money. Use lab_say to leave a short note the user sees in the app.`;
  return `${intro}
Typical work: lab_list or lab_create → skills_search / skill_read for techniques → lab_write_plan (the whole plan: director, characters, shots) → lab_check (continuity, gaps, cost) → lab_generate → lab_status → lab_look to see the result.
For silent code animation, check skillslab_overview.remotion. Planning needs runtime (local Docker image). Rendering also needs authorConfigured (separate animation API credentials). Use skills_search with target="remotion" and lab_add_skill for optional animation skills. Set shots[].executor="remotion" or director.forbidVideoModel=true for all non-footage shots. Use lab_generate with what="clips" and shots=[n] to render selected shots. Never substitute video without permission.
Write the plan in the user's language. Shots: one main action each, 2–15 s, concrete and visible; keep characters' looks, outfits and props consistent from shot to shot.`;
}

export const INSTRUCTIONS = agentInstructions();
const GENERATE = ['characters', 'keyframes', 'clips', 'bgm', 'edit', 'all'];

const SHOT_FIELDS = ['executor', 'act', 'seconds', 'what', 'shot_size', 'camera', 'lighting', 'dialogue', 'sfx', 'music_cue', 'transition', 'characters', 'setting', 'story', 'state', 'source'];

/**
 * deps: { call(name, ...args), catalog(), readSkill(path) → text, confirm({ message, detail }) → bool,
 *   abs(rel) → path, ffmpeg() → path|null, digest(project) → text, client() → name, version }
 */
export function agentTools(deps) {
  const call = deps.call;
  const headless = deps.headless === true;
  const payment = headless ? 'paid, starts immediately without approval' : 'paid; the user approves each run';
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
      description: 'Start here. App version, experiments, media generation key status and Remotion runtime and author configuration.',
      inputSchema: obj({}),
      run: async () => {
        const list = (await call('lab:list')) || [];
        const remotion = await call('lab:motionStatus');
        return text({ app: `SkillsLab ${deps.version}`, remotion, generation: deps.canGenerate() ? `available (${payment})` : 'not set up: planning, editing plans and cutting the user\'s own footage still work', experiments: list.length, recent: list.slice(0, 5).map(entry), how: agentInstructions(headless), ...deps.environment });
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
      description: 'Everything about one experiment: brief, recipe, the plan (director, characters, every shot with its fields), what has been generated, the user\'s own footage, continuity issues and station tips.',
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
        if (headless && await call('lab:running', String(id))) throw new Error('Wait for generation to finish before replacing the plan.');
        const p = await call('lab:applyPlan', String(id), plan);
        await call('lab:say', p.id, { text: `${deps.client()} 写好了规划：《${p.plan.director.title || p.title || ''}》，${p.plan.shots.length} 镜。`, via: deps.client() });
        const cont = await call('lab:continuity', p.id).catch(() => []);
        return text({ saved: brief(p), continuity: cont.length ? cont : 'no issues' });
      },
    },
    {
      name: 'lab_update_shot', title: 'Change one shot',
      description: `Change fields of one shot: ${SHOT_FIELDS.join(', ')}. Its keyframe and clip are made again next time.`,
      inputSchema: obj({ id: str('Experiment id'), n: int('Shot number'), fields: { type: 'object', description: 'Fields to set', properties: { executor: PLAN_SCHEMA.properties.shots.items.properties.executor }, additionalProperties: true } }, ['id', 'n', 'fields']),
      run: async ({ id, n, fields }) => {
        const clean = Object.fromEntries(Object.entries(fields || {}).filter(([k]) => SHOT_FIELDS.includes(k)));
        if (!Object.keys(clean).length) throw new Error(`No known fields. Use: ${SHOT_FIELDS.join(', ')}`);
        const p = await call('lab:update', String(id), { shot: { n: Number(n), fields: clean } });
        const shot = p.plan?.shots.find(s => s.n === Number(n));
        if (!shot) throw new Error(`Unknown shot: ${n}`);
        return text(shot);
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
      inputSchema: obj({ query: str('Words to look for. Omit to list skills.'), target: { type: 'string', enum: ['director', 'remotion'], description: 'Which agent uses the skill' }, station: str('Optional Lab station'), limit: int('At most this many (default 12)') }),
      run: async ({ query, target, station, limit }) => {
        const words = String(query || '').toLowerCase().split(/[\s，。,;；、]+/).filter(Boolean);
        const hits = deps.catalog().skills.filter((s) => s.installable !== false && (!target || skillTarget(s) === target) && (!station || (s.labels?.stage || []).includes(station)))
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
      description: 'Add a skill to the recipe. Remotion skills go to the animation agent for every Remotion shot. Optional role: 结构 运镜 光效 声音 风格 节奏 题材 表演 转场.',
      inputSchema: obj({ id: str('Experiment id'), skill: str('Skill id'), role: str('What it lends (optional)') }, ['id', 'skill']),
      run: async ({ id, skill, role }) => text((await call('lab:addIngredient', String(id), { id: skill, role })).ingredients.map((i) => ({ id: i.id, title: i.title, role: i.role, target: skillTarget(i) }))),
    },
    {
      name: 'lab_generate', title: 'Make pictures, clips, music or the cut',
      description: `Start generation: characters (reference sheets), keyframes, clips (including Remotion), bgm, edit (the cut only, free) or all. For a Remotion shot use clips with shots=[n], no keyframe needed. ${headless ? 'Paid requests start immediately.' : 'The app asks first.'} Check lab_status for results.`,
      inputSchema: obj({ id: str('Experiment id'), what: { type: 'string', enum: GENERATE }, shots: { type: 'array', items: { type: 'integer' }, description: 'Only these shots (optional)' } }, ['id', 'what']),
      run: async ({ id, what, shots }) => {
        const p = await project(id);
        if (!p.plan) throw new Error('Write a plan with lab_write_plan first.');
        if (!GENERATE.includes(what)) throw new Error(`Specify what: ${GENERATE.join(', ')}`);
        if (shots !== undefined) {
          const known = new Set(p.plan.shots.map(s => s.n));
          if (!Array.isArray(shots) || !shots.length || shots.some(n => !known.has(n))) throw new Error('Pass a nonempty list of known shot numbers or omit shots.');
        }
        if (headless && what === 'edit' && !deps.ffmpeg()) throw new Error('Install FFmpeg or set SKILLSLAB_FFMPEG.');
        const est = await call('lab:estimate', p.id, { what, shots });
        if (headless && (est.images || est.videoSeconds) && !deps.canGenerate()) throw new Error('Set SKILLSLAB_API_KEY and SKILLSLAB_BASE_URL for media generation.');
        if (!headless && (est.images || est.videoSeconds || est.motionShots || what !== 'edit')) {
          const parts = [
            est.images ? `${est.images} 张图` : '',
            est.videoSeconds ? `${est.videoSeconds} 秒视频` : '',
            est.cost != null && (est.images || est.videoSeconds) ? `约 ${est.cost}` : '',
            est.motionShots ? `${est.motionShots} 个 Remotion 动画镜头（动画 Agent 的 API 费用另计）` : '',
          ].filter(Boolean).join(' · ') || '不需要新生成';
          const ok = await deps.confirm({ message: `${deps.client()} 想在「${p.title || p.brief.slice(0, 20)}」里生成：${what}${shots?.length ? `（第 ${shots.join('、')} 镜）` : ''}`, detail: `预计：${parts}。允许吗？` });
          if (!ok) return text('The user declined. Ask what they would like changed.');
        }
        await call('lab:generate', p.id, { what, shots });
        return text({ started: what, estimate: est, next: 'Poll lab_status until running is false.' });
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
          const keyframeFile = p.assets.keyframes[s.n];
          return {
            n: s.n, executor: route(p, s), keyframe: !!keyframeFile, clip: clipState(c),
            qa: c?.qa?.score ?? null, issues: c?.qa?.issues || [],
            ...(headless ? { task: c?.task, error: c?.error, keyframeFile, clipFile: c?.file } : {}),
          };
        });
        const notes = (p.chat || []).filter((m) => m.kind === 'job').slice(-3).map((m) => m.text);
        const { characters, settings, final, bgm } = p.assets;
        const details = headless ? {
          interrupted: !running && (p.stages.generate === 'running' || shots.some(s => s.clip === 'interrupted')),
          references: { characters, settings }, missing: final?.missing,
        } : {};
        return text({ running, shots, ...details, bgm: !!bgm?.file, film: final?.file ? deps.abs(final.file) : null, last: notes });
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
    ...(headless ? localTools(deps) : []),
    {
      name: 'lab_say', title: 'Leave a note for the user',
      description: 'A short message that appears in the experiment\'s director chat in the app, marked as coming from you.',
      inputSchema: obj({ id: str('Experiment id'), text: str('The message') }, ['id', 'text']),
      run: async ({ id, text: t }) => { await call('lab:say', String(id), { text: t, via: deps.client() }); return text(headless ? 'saved to project' : 'shown in the app'); },
    },
  ];
}

function localTools({ call, addFootage, localFile, canGenerate }) {
  const id = str('Experiment id');
  return [
    {
      name: 'lab_stop', title: 'Stop the current job',
      description: 'Stop local generation for a project. A submitted provider task may still finish and incur charges.',
      inputSchema: obj({ id }, ['id']),
      run: async ({ id }) => ({ requested: await call('lab:stop', String(id)) }),
    },
    {
      name: 'lab_models', title: 'List media models', description: 'List the models accessible with the configured media key.',
      inputSchema: obj({}),
      run: () => {
        if (!canGenerate()) throw new Error('Set SKILLSLAB_API_KEY and SKILLSLAB_BASE_URL for media generation.');
        return call('media:models');
      },
    },
    {
      name: 'lab_add_footage', title: 'Use a local video',
      description: 'Probe a workspace video and return its ID for shots[].source = {footage,start,end} in seconds. Keep the source in the workspace.',
      inputSchema: obj({ id, file: str('Workspace-relative video path') }, ['id', 'file']),
      run: ({ id, file }) => addFootage(String(id), file),
    },
    {
      name: 'lab_assets', title: 'List library assets', description: 'List saved characters, settings and props with reference files.',
      inputSchema: obj({}), run: () => call('assets:list'),
    },
    {
      name: 'lab_cast', title: 'Cast a character from the library',
      description: 'After writing a plan, assign a library character to a character ID. Pass a workspace image instead to save the planned character and use that image as the main reference.',
      inputSchema: obj({ id, character: str('Character ID in the plan'), asset: str('Character asset ID from lab_assets'), file: str('Workspace-relative image instead of asset') }, ['id', 'character']),
      run: async ({ id, character, asset, file }) => {
        const p = await call('lab:get', String(id));
        if (!p.plan?.director.characters.some(x => x.id === character) || !/^[a-z0-9_-]+$/i.test(character)) throw new Error('Use an existing character ID with letters, digits, _ or -.');
        if (!!asset === !!file) throw new Error('Pass either asset or file.');
        if (await call('lab:running', p.id)) throw new Error('Wait for generation to finish before changing the cast.');
        if (file) {
          const src = localFile(file);
          if (!/\.(png|jpe?g|webp)$/i.test(src)) throw new Error('Use a PNG, JPEG or WebP reference.');
          const saved = await call('lab:castToAsset', p.id, { character });
          asset = saved.id;
          const updated = await call('assets:addRef', asset, { paths: [src] });
          await call('assets:setMain', asset, updated.refs.at(-1).file);
        }
        const cast = await call('lab:castFromAsset', p.id, { character, asset });
        return { character, asset, reference: cast.assets.characters[character] };
      },
    },
  ];
}
