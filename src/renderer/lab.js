/* Lab (实验台): a recipe of videos + skills → an icon pipeline (director → shots → camera →
   lighting → sound → generate → edit) → a filmstrip → the film. Few words: icons carry the
   meaning, details open on click, and a small guide bot always shows the one next step.
   Helpers come from app.js through window.renderLab(S). */
(function () {
  const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
  const P = {
    director: 'M4 10h16v10H4zM4 10l2-5 14 3-1 2M8 6l2 3M13 7l2 3',
    shots: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    camera: 'M23 7l-7 5 7 5zM1 5h15v14H1z',
    lighting: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M6 6L5 5M19 19l-1-1M6 18l-1 1M19 5l-1 1M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
    sound: 'M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h-2',
    generate: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
    edit: 'M6 9a3 3 0 1 0 0-6a3 3 0 1 0 0 6M6 21a3 3 0 1 0 0-6a3 3 0 1 0 0 6M8 8l12 12M8 16L20 4',
    plus: 'M12 5v14M5 12h14',
    film: 'M2 6h20v12H2zM7 6v12M12 6v12M17 6v12',
    talk: 'M21 12a8 8 0 0 1-12 7l-6 2 2-6a8 8 0 1 1 16-3z',
    fx: 'M2 12h3l3-7 4 14 3-9 2 2h5',
    music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0M21 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15 9a1.5 1.5 0 1 0 0-.01',
    play: 'M7 4l13 8-13 8z',
    redo: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
    check: 'M5 12l5 5L20 7',
    branch: 'M6 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4M6 17a2 2 0 1 0 0 4a2 2 0 1 0 0-4M18 6a2 2 0 1 0 0 4a2 2 0 1 0 0-4M6 7v10M18 10c0 4-6 3-12 7',
    download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
    folder: 'M3 6h6l2 2h10v11H3z',
    clock: 'M12 5a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 9v4l2 2M9 2h6',
    frame: 'M2 6h20v12H2z',
    back: 'M15 5l-7 7 7 7',
    stop: 'M6 6h12v12H6z',
    video: 'M23 7l-7 5 7 5zM1 5h15v14H1z',
    send: 'M4 12l16-8-6 16-2-7z',
    x: 'M6 6l12 12M18 6L6 18',
    lib: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  };
  const icon = (name, size = 16, cls = '') => {
    const s = document.createElement('span');
    s.className = `ico ${cls}`;
    s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || ''}"/></svg>`;
    return s;
  };
  // The guide bot: a one-eyed camera. The eye is the logo's lens; the antenna is its REC light.
  // mood → [iris x, iris y, lid path (white, covers part of the eye)]
  const MOODS = {
    idle: [32, 35, ''],
    think: [36, 31, 'M18 31q14-9 28 0V20H18z'],
    talk: [32, 35, ''],
    done: [32, 33, 'M17 50V37q15-10 30 0v13z'],
  };
  const botSvg = (mood = 'idle', size = 44) => {
    const [ix, iy, lid] = MOODS[mood] || MOODS.idle;
    return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><path d="M46 14l4-6" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle class="rec" cx="51" cy="7" r="3.2" fill="#FF5A36"/><rect x="8" y="14" width="48" height="42" rx="17" fill="#fff"/><circle cx="32" cy="35" r="13" fill="#0A0A0A"/><g class="iris"><circle cx="${ix}" cy="${iy}" r="7.5" fill="#FF5A36"/><circle cx="${ix - 3}" cy="${iy - 3}" r="2.6" fill="#fff"/></g>${lid ? `<path d="${lid}" fill="#fff"/>` : ''}${mood === 'talk' ? '<path class="waves" d="M3 30q-2 5 0 10M60 30q2 5 0 10" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>' : ''}</svg>`;
  };
  window.sslabBot = botSvg;

  const STAGES = [['director', '导演', 'Direct'], ['shots', '分镜', 'Shots'], ['camera', '运镜', 'Camera'], ['lighting', '光效', 'Light'], ['sound', '声音', 'Sound'], ['generate', '生成', 'Make'], ['edit', '剪辑', 'Cut']];
  const ROLES = ['结构', '运镜', '光效', '声音', '风格', '节奏', '题材', '表演', '转场'];
  const ROLE_CH = { 结构: '构', 运镜: '镜', 光效: '光', 声音: '声', 风格: '风', 节奏: '节', 题材: '题', 表演: '演', 转场: '转' };
  const CAM_WORDS = ['一镜到底', '环绕', '推', '拉', '摇', '移', '跟', '升', '降', '航拍', '手持', '甩', '变焦', '俯', '仰', '固定'];
  const camWord = (c) => CAM_WORDS.find((w) => String(c || '').includes(w)) || tr('运镜', 'move');
  const res = (p) => (p ? `sslab://res/${p}` : null);
  const ws = (p) => (p ? `sslab://ws/${p}?v=${Date.now() >> 14}` : null);

  const L = { id: localStorage.getItem('sslab.lab') || null, project: null, busy: {}, running: false, stage: null, shot: null, chatOpen: false, lastEvent: 0 };

  function est(e) {
    if (!e) return '';
    const a = [];
    if (e.images) a.push(`${e.images} ${tr('图', 'img')}`);
    if (e.videoSeconds) a.push(`${e.videoSeconds}s`);
    if (e.cost != null) a.push(`≈${e.cost}`);
    return a.join(' · ');
  }

  window.renderLab = async function renderLab(S) {
    const { h, put, api, $view } = S;
    if (!L.id) return renderStart(S);
    let p;
    try { p = await api['lab:get'](L.id); } catch { L.id = null; localStorage.removeItem('sslab.lab'); return renderStart(S); }
    L.project = p;
    L.running = await api['lab:running'](p.id).catch(() => false);
    const all = (await api['lab:list']().catch(() => [])).filter((x) => x.root === (p.root || p.id)).sort((a, b) => a.version - b.version);
    put($view, h('div', { class: `lab2 r${String(p.ratio || '16:9').replace(':', 'x')}` },
      topBar(S, p, all),
      briefRow(S, p),
      recipeRow(S, p),
      pipeline(S, p),
      L.stage && ['director', 'shots', 'camera', 'lighting', 'sound'].includes(L.stage) ? stagePanel(S, p) : null,
      filmstrip(S, p),
      L.shot != null ? shotPanel(S, p) : null,
      filmCard(S, p),
      bot(S, p)));
    const log = document.querySelector('.botchat .log');
    if (log) log.scrollTop = log.scrollHeight;
  };

  // ---------- start ----------
  async function renderStart(S) {
    const { h, put, api, guard, $view } = S;
    const list = (await api['lab:list']().catch(() => [])) || [];
    const box = h('input', { class: 'bigbrief', placeholder: tr('想拍什么？', 'What will you make?'), 'aria-label': tr('想拍什么', 'Brief') });
    box.value = S.state.labDraft || '';
    let duration = S.state.labDuration || 60;
    let ratio = S.state.labRatio || '16:9';
    const pills = (vals, cur, set, ic, fmt) => h('span', { class: 'pillgroup' }, icon(ic, 15), vals.map((v) => h('button', { class: v === cur ? 'on' : '', onclick: (e) => { set(v); e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, fmt(v))));
    const pending = S.state.labPending || [];
    const go = () => guard(async () => {
      const brief = box.value.trim();
      if (!brief) return box.focus();
      const p = await api['lab:create']({ brief, duration, ratio, ingredients: pending.map((x) => x.id) });
      Object.assign(S.state, { labDraft: '', labPending: [] });
      L.id = p.id;
      localStorage.setItem('sslab.lab', p.id);
      await window.renderLab(S);
      sendChat(S, p.id, brief);
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) go(); });
    put($view, h('div', { class: 'lab2 start' },
      h('div', { class: 'starthero' },
        h('div', { class: 'botface big', html: botSvg('talk', 58) }),
        h('div', { class: 'row' }, box, h('button', { class: 'gobtn', 'aria-label': tr('开始', 'Start'), onclick: go }, icon('send', 18))),
        h('div', { class: 'row center' },
          pills([15, 30, 60, 120], duration, (v) => { duration = v; S.state.labDuration = v; }, 'clock', (v) => (v >= 60 ? `${v / 60}m` : `${v}s`)),
          pills(['16:9', '9:16', '1:1'], ratio, (v) => { ratio = v; S.state.labRatio = v; }, 'frame', (v) => v)),
        pending.length ? h('div', { class: 'tiles center' }, pending.map((x) => h('div', { class: 'tile sm' }, x.image ? h('img', { src: res(x.image), alt: '' }) : h('div', { class: 'ph' }), h('small', {}, x.title)))) : null),
      list.length ? h('div', { class: 'labgrid' }, list.map((x) => h('button', { class: 'labitem', onclick: () => { L.id = x.id; localStorage.setItem('sslab.lab', x.id); window.renderLab(S); } },
        x.poster ? h('img', { src: ws(x.poster), alt: '' }) : h('div', { class: 'ph' }, icon('film', 22)),
        h('b', {}, x.title || x.brief.slice(0, 18) || x.id),
        h('small', { class: 'muted' }, `v${x.version || 1}`, x.final ? icon('play', 12) : null)))) : null));
    box.focus();
  }

  // ---------- top ----------
  function topBar(S, p, all) {
    const { h, api, guard } = S;
    const u = p.usage || {};
    return h('div', { class: 'lab2top' },
      h('button', { class: 'iconbtn', 'aria-label': tr('全部实验', 'All experiments'), onclick: () => { L.id = null; localStorage.removeItem('sslab.lab'); renderStart(S); } }, icon('back', 18)),
      h('div', { class: 'grow' }),
      h('span', { class: 'usage', title: tr('已生成', 'Generated') }, icon('image', 14), String(u.images || 0), icon('video', 14), `${u.videoSeconds || 0}s`),
      all.map((x) => h('button', { class: `ver ${x.id === p.id ? 'on' : ''}`, title: x.id === p.id ? p.note || x.title : x.title, onclick: () => { L.id = x.id; localStorage.setItem('sslab.lab', x.id); L.shot = null; window.renderLab(S); } }, `v${x.version || 1}`)),
      h('button', { class: 'iconbtn dashed', 'aria-label': tr('分支一个实验', 'Branch'), title: tr('分支一个实验', 'Branch'), onclick: () => guard(async () => { const c = await api['lab:fork'](p.id, ''); L.id = c.id; localStorage.setItem('sslab.lab', c.id); window.renderLab(S); }) }, icon('branch', 15)));
  }

  function briefRow(S, p) {
    const { h, api, guard } = S;
    const brief = h('input', { class: 'bigbrief', value: p.brief, placeholder: tr('想拍什么？', 'What will you make?'), 'aria-label': tr('想拍什么', 'Brief') });
    brief.addEventListener('change', () => guard(async () => { L.project = await api['lab:update'](p.id, { brief: brief.value }); }));
    const sel = (vals, cur, key, ic, fmt) => {
      const s = h('select', { 'aria-label': key }, vals.map((v) => h('option', { value: v, selected: v === cur }, fmt(v))));
      s.addEventListener('change', () => guard(async () => { L.project = await api['lab:update'](p.id, { [key]: key === 'duration' ? Number(s.value) : s.value }); }));
      return h('label', { class: 'pillsel' }, icon(ic, 15), s);
    };
    return h('div', { class: 'row briefrow' }, brief,
      sel([15, 30, 45, 60, 90, 120, 180, 240], p.duration, 'duration', 'clock', (v) => `${v}s`),
      sel(['16:9', '9:16', '1:1'], p.ratio, 'ratio', 'frame', (v) => v));
  }

  function recipeRow(S, p) {
    const { h, api, guard } = S;
    const cycle = (i) => guard(async () => { const next = ROLES[(ROLES.indexOf(i.role) + 1) % ROLES.length]; L.project = await api['lab:setIngredient'](p.id, i.id, { role: next }); window.renderLab(S); });
    return h('div', { class: 'tiles' },
      (p.ingredients || []).map((i) => h('div', { class: 'tile' },
        i.preview?.image ? h('img', { src: res(i.preview.image), alt: '' }) : h('div', { class: 'ph' }, icon(i.kind === 'video' ? 'video' : 'lib', 22)),
        h('button', { class: 'role', title: tr(`借${i.role}（点一下换）`, `borrows ${i.role} (click to change)`), onclick: () => cycle(i) }, ROLE_CH[i.role] || '·'),
        h('button', { class: 'rm', 'aria-label': tr('移除', 'Remove'), onclick: () => guard(async () => { await api['lab:removeIngredient'](p.id, i.id); window.renderLab(S); }) }, icon('x', 12)),
        h('small', { title: i.title }, i.title))),
      h('button', { class: 'tile add', title: tr('从技能库加', 'From library'), 'aria-label': tr('从技能库加', 'From library'), onclick: () => openPicker(S, p) }, icon('plus', 24)),
      h('button', { class: 'tile add', title: tr('我的视频', 'My video'), 'aria-label': tr('加我的视频', 'Add my video'), onclick: () => guard(async () => { await api['lab:addVideo'](p.id); window.renderLab(S); }) }, icon('video', 22)));
  }

  async function openPicker(S, p) {
    const { h, api, guard } = S;
    const cat = await api['lib:catalog']();
    const q = h('input', { type: 'search', placeholder: tr('搜', 'Search'), 'aria-label': tr('搜索', 'Search') });
    const grid = h('div', { class: 'pickgrid' });
    const dlg = h('dialog', { class: 'picker' }, h('div', { class: 'row' }, q, h('button', { class: 'iconbtn', 'aria-label': tr('完成', 'Done'), onclick: () => dlg.close() }, icon('check', 18))), grid);
    const draw = () => {
      const n = q.value.trim().toLowerCase();
      const have = new Set((L.project.ingredients || []).map((i) => i.id));
      const list = cat.skills.filter((s) => s.installable !== false && (!n || `${s.title || ''} ${s.name} ${s.blurb || ''}`.toLowerCase().includes(n)))
        .sort((a, b) => (b.preview ? 1 : 0) - (a.preview ? 1 : 0)).slice(0, 60);
      S.put(grid, list.map((s) => h('button', { class: `pick ${have.has(s.id) ? 'on' : ''}`, title: s.blurb || '', onclick: () => guard(async () => { L.project = await api[have.has(s.id) ? 'lab:removeIngredient' : 'lab:addIngredient'](p.id, have.has(s.id) ? s.id : { id: s.id }); draw(); }) },
        s.preview?.image ? h('img', { src: res(s.preview.image), alt: '' }) : h('div', { class: 'ph' }),
        h('b', {}, s.title || s.name))));
    };
    q.addEventListener('input', draw);
    dlg.addEventListener('close', () => { dlg.remove(); window.renderLab(S); });
    document.body.append(dlg);
    draw();
    dlg.showModal();
    q.focus();
  }

  // ---------- pipeline ----------
  function stageState(p, id) {
    if (L.busy[id] || (L.busy.agent && !p.plan && id === 'director')) return 'run';
    if (id === 'generate' && L.running) return 'run';
    const s = (p.stages || {})[id];
    return s === 'done' ? 'done' : s === 'stale' || s === 'partial' ? 'warn' : 'todo';
  }
  function pipeline(S, p) {
    const { h } = S;
    const states = STAGES.map(([id]) => stageState(p, id));
    const lastDone = states.lastIndexOf('done');
    return h('nav', { class: 'pipe', 'aria-label': tr('管线', 'Pipeline') },
      h('div', { class: 'rail' }), h('div', { class: 'rail fill', style: `width:calc((100% - 80px) * ${Math.max(0, lastDone) / (STAGES.length - 1)})` }),
      STAGES.map(([id, zh, en], i) => h('button', { class: `node ${states[i]} ${L.stage === id ? 'sel' : ''}`, onclick: () => { L.stage = L.stage === id ? null : id; if (id === 'generate' || id === 'edit') { L.stage = null; document.querySelector('.filmcard')?.scrollIntoView({ behavior: 'smooth' }); } window.renderLab(S); } },
        h('span', { class: 'dot' }, icon(id, 20)), h('small', {}, tr(zh, en)))));
  }

  function stagePanel(S, p) {
    const { h, api, guard } = S;
    const inp = h('input', { placeholder: tr('怎么改？（可留空）', 'What to change? (optional)'), 'aria-label': tr('修改要求', 'Instruction') });
    const run = () => guard(async () => { const st = L.stage; L.busy[st] = true; L.stage = null; window.renderLab(S); try { await api['lab:plan'](p.id, { stage: st, instruction: inp.value }); } finally { L.busy[st] = false; window.renderLab(S); } });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) run(); });
    const d = p.plan?.director;
    return h('div', { class: 'stagepanel' },
      L.stage === 'director' && d ? h('div', { class: 'dline' }, h('b', {}, d.title), h('span', {}, d.mood_curve), h('span', { class: 'muted' }, icon('music', 13), `${d.music?.bpm || ''} BPM`)) : null,
      h('div', { class: 'row' }, inp, h('button', { class: 'iconbtn dark', 'aria-label': tr('重做', 'Redo'), onclick: run }, icon('redo', 17))));
  }

  // ---------- filmstrip ----------
  function filmstrip(S, p) {
    const { h } = S;
    if (!p.plan) {
      return h('div', { class: 'strip empty' }, Array.from({ length: 6 }, (_, i) => h('div', { class: `ghost ${L.busy.agent ? 'shimmer' : ''}` }, h('span', {}, String(i + 1).padStart(2, '0')))));
    }
    return h('div', { class: 'strip' }, p.plan.shots.map((s, idx) => {
      const clip = p.assets.clips[s.n];
      const kf = p.assets.keyframes[s.n];
      const qa = clip?.qa;
      const dot = clip?.status === 'running' ? 'run' : clip?.status === 'failed' ? 'bad' : clip?.file ? (qa && qa.score != null && qa.score <= 3 ? 'warn' : 'ok') : kf ? 'kf' : '';
      return h('button', { class: `shot ${L.shot === idx ? 'sel' : ''}`, onclick: () => { L.shot = L.shot === idx ? null : idx; window.renderLab(S); } },
        h('div', { class: 'thumb' },
          kf ? h('img', { src: ws(kf), alt: '' }) : h('div', { class: 'ph' }, icon('image', 20)),
          clip?.file ? h('span', { class: 'playmark' }, icon('play', 12)) : null,
          h('span', { class: 'tag' }, `${String(s.n).padStart(2, '0')} · ${s.seconds}s`),
          dot ? h('span', { class: `sdot ${dot}`, title: qa?.issues?.join('；') || '' }) : null),
        h('div', { class: 'meta' },
          h('span', { title: s.camera }, icon('camera', 13), camWord(s.camera)),
          s.dialogue ? h('span', { class: 'talk', title: s.dialogue }, icon('talk', 13)) : null,
          s.sfx ? h('span', { class: 'fx', title: s.sfx }, icon('fx', 13)) : null));
    }));
  }

  function shotPanel(S, p) {
    const { h, api, guard } = S;
    const s = p.plan?.shots[L.shot];
    if (!s) return null;
    const clip = p.assets.clips[s.n];
    const kf = p.assets.keyframes[s.n];
    const field = (k, ic, rows = 2) => {
      const ta = h('textarea', { rows, 'aria-label': k, title: k });
      ta.value = s[k] || '';
      ta.addEventListener('change', () => guard(async () => { L.project = await api['lab:update'](p.id, { shot: { n: s.n, fields: { [k]: ta.value } } }); }));
      return h('label', { class: 'f' }, icon(ic, 15), ta);
    };
    const gen = (what) => guard(async () => { await api['lab:generate'](p.id, { what, shots: [s.n] }); L.running = true; window.renderLab(S); });
    return h('div', { class: 'shotpanel' },
      h('div', { class: 'media' },
        clip?.file ? h('video', { src: ws(clip.file), poster: kf ? ws(kf) : null, controls: true }) : kf ? h('img', { src: ws(kf), alt: '' }) : h('div', { class: 'ph' }, icon('image', 28)),
        clip?.qa && clip.qa.score != null ? h('div', { class: `qa ${clip.qa.score <= 3 ? 'low' : ''}` }, h('b', {}, `${clip.qa.score}/5`), (clip.qa.issues || []).slice(0, 2).map((x) => h('span', {}, x))) : null),
      h('div', { class: 'fields' },
        field('what', 'image', 3), field('camera', 'camera'), field('lighting', 'lighting'),
        field('dialogue', 'talk', 1), field('sfx', 'fx', 1), field('music_cue', 'music', 1),
        h('div', { class: 'row' },
          h('button', { class: 'chipbtn', disabled: L.running, onclick: () => gen('keyframes') }, icon('image', 14), tr('关键帧', 'Keyframe')),
          h('button', { class: 'chipbtn dark', disabled: L.running, onclick: () => gen('clips') }, icon('play', 14), tr('生成', 'Make')),
          h('div', { class: 'grow' }),
          h('button', { class: 'iconbtn', 'aria-label': tr('收起', 'Close'), onclick: () => { L.shot = null; window.renderLab(S); } }, icon('x', 16)))));
  }

  // ---------- film ----------
  function filmCard(S, p) {
    const { h, api, guard, toast } = S;
    if (!p.plan) return null;
    const fin = p.assets.final;
    const tl = fin?.timeline;
    const lane = (ic, spans, cls) => h('div', { class: 'lane2' }, h('span', { class: 'lico' }, icon(ic, 14)),
      h('div', { class: 'bar' }, tl ? (spans || []).map((x) => h('span', { class: cls, style: `left:${(x.start / tl.total) * 100}%;width:${((x.end - x.start) / tl.total) * 100}%` })) : null));
    const make = () => guard(async () => {
      const e = await api['lab:estimate'](p.id, { what: 'all' });
      if ((e.images || e.videoSeconds) && !confirm(`${tr('将生成', 'Will generate')} ${est(e)}`)) return;
      await api['lab:generate'](p.id, { what: 'all' });
      L.running = true;
      toast(tr('开始出片', 'Making the film'));
      window.renderLab(S);
    });
    const firstKf = p.assets.keyframes[p.plan.shots[0]?.n];
    return h('div', { class: `filmcard ${fin?.file ? '' : 'nofilm'}` },
      h('div', { class: 'player' }, fin?.file ? h('video', { src: ws(fin.file), poster: firstKf ? ws(firstKf) : null, controls: true })
        : h('div', { class: 'ph' }, firstKf ? h('img', { src: ws(firstKf), alt: '' }) : null, h('span', { class: 'pmark' }, icon('film', 30)))),
      h('div', { class: 'side' },
        tl ? [lane('film', tl.shots, 'v'), lane('talk', tl.dialogue, 'd'), lane('fx', tl.sfx, 'f'), lane('music', tl.bgm, 'b')] : null,
        h('div', { class: 'row' },
          L.running
            ? h('button', { class: 'chipbtn', onclick: () => guard(async () => { await api['lab:stop'](p.id); L.running = false; window.renderLab(S); }) }, icon('stop', 14), tr('停', 'Stop'))
            : h('button', { class: 'chipbtn dark big', onclick: make }, icon('generate', 16), tr('出片', 'Make film')),
          fin?.file ? h('button', { class: 'iconbtn', 'aria-label': tr('导出', 'Export'), title: tr('导出', 'Export'), onclick: () => guard(async () => { if (await api['lab:export'](p.id)) toast(tr('已导出', 'Exported')); }) }, icon('download', 17)) : null,
          h('button', { class: 'iconbtn', 'aria-label': tr('打开文件夹', 'Show folder'), title: tr('打开文件夹', 'Show folder'), onclick: () => api['lab:reveal'](p.id) }, icon('folder', 17)))));
  }

  // ---------- guide bot ----------
  async function sendChat(S, id, text, choice) {
    L.busy.agent = true;
    if (L.project && L.project.id === id) { L.project.chat.push({ role: 'user', text: choice || text }); window.renderLab(S).catch(() => {}); }
    try { await S.api['lab:chat'](id, { text, choice }); } catch (e) { S.toast(e.message, 'err'); }
    L.busy.agent = false;
    if (L.id === id) window.renderLab(S);
  }
  const short = (t, n = 26) => { const x = String(t || '').split(/(?<=[。！？!?])/)[0]; return x.length > n ? x.slice(0, n) + '…' : x; };

  /** One short line and up to three actions: the next step, judged from the project's state. */
  function guide(S, p) {
    const { api, guard } = S;
    const run = (what, shots) => () => guard(async () => { await api['lab:generate'](p.id, { what, shots }); L.running = true; window.renderLab(S); });
    const last = [...(p.chat || [])].reverse().find((m) => m.role === 'agent');
    const isLast = last && last === p.chat[p.chat.length - 1];
    if (L.busy.agent) return { say: tr('想一想…', 'Thinking…'), typing: true, mood: 'think', acts: [] };
    if (L.running) {
      const done = Object.values(p.assets.clips).filter((c) => c.file).length;
      return { say: tr(`生成中 · ${done}/${p.plan?.shots.length || 0} 镜`, `Making · ${done}/${p.plan?.shots.length || 0}`), mood: 'think', acts: [] };
    }
    if (isLast && last.ask) return { mood: 'talk', say: last.ask.question, acts: last.ask.options.map((o) => ({ label: o.label, title: o.why, ic: 'check', fn: () => sendChat(S, p.id, o.label, o.label) })) };
    if (isLast && last.proposals?.length) return { mood: 'talk', say: short(last.text), acts: last.proposals.slice(0, 2).map((pr, i) => ({ label: pr.label.length > 10 ? pr.label.slice(0, 10) + '…' : pr.label, title: `${pr.label} · ${est(pr.estimate)}`, ic: pr.what === 'keyframes' ? 'image' : pr.what === 'edit' ? 'edit' : 'play', dark: i === 0, fn: run(pr.what, pr.shots) })) };
    if (!p.ingredients?.length && !p.plan) return { say: tr('挑 1–3 个参考？', 'Pick 1–3 references?'), acts: [{ label: tr('去挑', 'Pick'), ic: 'plus', dark: true, fn: () => openPicker(S, p) }, { label: tr('直接排', 'Just plan'), ic: 'director', fn: () => sendChat(S, p.id, tr('开始规划', 'Start planning')) }] };
    if (!p.plan) return { say: tr('我来排分镜？', 'Shall I plan the shots?'), acts: [{ label: tr('开始', 'Start'), ic: 'director', dark: true, fn: () => sendChat(S, p.id, tr('开始规划', 'Start planning')) }] };
    const shots = p.plan.shots;
    const noKf = shots.filter((s) => !p.assets.keyframes[s.n]).map((s) => s.n);
    const noClip = shots.filter((s) => !p.assets.clips[s.n]?.file).map((s) => s.n);
    const weak = shots.filter((s) => p.assets.clips[s.n]?.qa?.score != null && p.assets.clips[s.n].qa.score <= 3).map((s) => s.n);
    if (noKf.length === shots.length) return { say: tr('先看看关键帧？', 'Keyframes first?'), acts: [{ label: tr('出关键帧', 'Keyframes'), ic: 'image', dark: true, fn: run('keyframes') }, { label: tr('直接出片', 'Make film'), ic: 'generate', fn: run('all') }] };
    if (noClip.length) return { say: tr(`还差 ${noClip.length} 镜`, `${noClip.length} shots to go`), acts: [{ label: tr('生成镜头', 'Make clips'), ic: 'play', dark: true, fn: run('clips') }, { label: tr('出片', 'Make film'), ic: 'generate', fn: run('all') }] };
    if (weak.length && !p.assets.final?.file) return { say: tr(`第 ${weak.join('、')} 镜不太对`, `Shots ${weak.join(', ')} look off`), acts: [{ label: tr('怎么改', 'How to fix'), ic: 'talk', dark: true, fn: () => sendChat(S, p.id, tr(`第 ${weak.join('、')} 镜质检分低，怎么改？`, `Shots ${weak.join(', ')} scored low; how to fix?`)) }, { label: tr('先合成', 'Cut anyway'), ic: 'edit', fn: run('all') }] };
    if (!p.assets.final?.file) return { say: tr('镜头齐了，合成？', 'All shots ready. Cut?'), acts: [{ label: tr('合成', 'Cut'), ic: 'edit', dark: true, fn: run('all') }] };
    return { mood: 'done', say: tr('成片好了', 'Your film is ready'), acts: [{ label: tr('播放', 'Play'), ic: 'play', dark: true, fn: () => { const v = document.querySelector('.filmcard video'); if (v) { v.scrollIntoView({ behavior: 'smooth' }); v.play(); } } }, { label: tr('分支', 'Branch'), ic: 'branch', fn: () => guard(async () => { const c = await api['lab:fork'](p.id, ''); L.id = c.id; localStorage.setItem('sslab.lab', c.id); window.renderLab(S); }) }] };
  }

  function bot(S, p) {
    const { h } = S;
    const g = guide(S, p);
    const bubble = h('div', { class: 'bubble' },
      h('div', { class: `say ${g.typing ? 'typing' : ''}` }, g.say),
      g.acts.length ? h('div', { class: 'acts' }, g.acts.map((a) => h('button', { class: `chipbtn ${a.dark ? 'dark' : ''}`, title: a.title || '', onclick: a.fn }, icon(a.ic, 14), a.label))) : null);
    return h('div', { class: 'botdock' },
      L.chatOpen ? chatPanel(S, p) : bubble,
      h('button', { class: `botface ${g.mood || 'idle'}`, 'aria-label': tr('和导演助手说话', 'Talk to the director bot'), title: tr('点我说话', 'Talk to me'), html: botSvg(g.mood), onclick: () => { L.chatOpen = !L.chatOpen; window.renderLab(S); } }));
  }

  function chatPanel(S, p) {
    const { h } = S;
    const input = h('input', { placeholder: tr('直接说，例如：第 3 镜换推镜', 'e.g. make shot 3 a push-in'), 'aria-label': tr('给导演助手', 'To the bot') });
    const send = () => { const t = input.value.trim(); if (!t || L.busy.agent) return; input.value = ''; sendChat(S, p.id, t); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } });
    setTimeout(() => input.focus(), 0);
    const kept = (p.ledger || []).filter((l) => l.state !== '已作废');
    return h('div', { class: 'botchat' },
      h('div', { class: 'log' },
        (p.chat || []).slice(-14).map((m) => h('div', { class: `msg ${m.role === 'user' ? 'me' : 'ai'} ${m.error ? 'err' : ''}` }, m.text,
          m.done?.length ? h('small', {}, icon('check', 11), m.done.join(' · ')) : null)),
        L.busy.agent ? h('div', { class: 'msg ai typing' }, '…') : null),
      kept.length ? h('details', { class: 'kept' }, h('summary', {}, icon('check', 12), tr(`记住 ${kept.length} 条`, `${kept.length} notes kept`)), kept.map((l) => h('div', { class: l.state === '待定' ? 'assumed' : '' }, l.text))) : null,
      h('div', { class: 'row' }, input, h('button', { class: 'iconbtn dark', 'aria-label': tr('发送', 'Send'), onclick: send }, icon('send', 16))));
  }

  // Live updates from the main process.
  window.labOnEvent = function (S, e) {
    if (e.type !== 'lab' || e.id !== L.id || S.state.page !== 'lab') return;
    if (e.stage === 'job') { L.running = false; if (e.status === 'failed') S.toast(e.error || 'failed', 'err'); }
    const a = document.activeElement;
    if (a && a.closest && a.closest('.lab2') && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName)) {
      if (!L.deferred) {
        L.deferred = true;
        a.addEventListener('blur', () => { L.deferred = false; setTimeout(() => window.renderLab(S).catch(() => {}), 50); }, { once: true });
      }
      return;
    }
    const now = Date.now();
    if (now - L.lastEvent < 800 && e.stage !== 'job') return;
    L.lastEvent = now;
    window.renderLab(S).catch(() => {});
  };

  // From the home page: a new experiment with this brief, straight into the Lab.
  window.labStart = async function (S, brief) {
    const p = await S.api['lab:create']({ brief, duration: S.state.labDuration || 60, ratio: S.state.labRatio || '16:9', ingredients: (S.state.labPending || []).map((x) => x.id) });
    S.state.labPending = [];
    L.id = p.id;
    localStorage.setItem('sslab.lab', p.id);
    S.setPage('lab');
    sendChat(S, p.id, brief);
  };

  // From the library: put a skill into the current experiment, or into the next one.
  window.labAdd = async function (S, skill) {
    if (L.id) {
      await S.api['lab:addIngredient'](L.id, { id: skill.id });
      return tr('已放进实验台', 'Added to the Lab');
    }
    S.state.labPending = [...(S.state.labPending || []).filter((x) => x.id !== skill.id), { id: skill.id, title: skill.title || skill.name, image: skill.preview?.image }];
    return tr('已放进下一个实验', 'Added to the next experiment');
  };
})();
