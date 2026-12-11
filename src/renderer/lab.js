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
    cast: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21c0-4 4-6 8-6s8 2 8 6',
    people: 'M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8M2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5',
    layers: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
    min: 'M6 12h12',
    mem: 'M6 3h12v18l-6-4-6 4z',
    upload: 'M12 15V3M7 8l5-5 5 5M4 21h16',
    search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M21 21l-5-5',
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

  const STAGES = [['director', '导演', 'Direct'], ['cast', '角色', 'Cast'], ['shots', '分镜', 'Shots'], ['camera', '运镜', 'Camera'], ['lighting', '光效', 'Light'], ['sound', '声音', 'Sound'], ['generate', '生成', 'Make'], ['edit', '剪辑', 'Cut']];
  const ROLES = ['结构', '运镜', '光效', '声音', '风格', '节奏', '题材', '表演', '转场'];
  const ROLE_EN = { 结构: 'structure', 运镜: 'camera', 光效: 'light', 声音: 'sound', 风格: 'look', 节奏: 'pacing', 题材: 'genre', 表演: 'acting', 转场: 'transitions' };
  const roleName = (r) => tr(r, ROLE_EN[r] || r);
  const WHY_EN = { 补这一环: 'fills the gap', 配方同款: 'like recipe', 我常用: 'I use it', 同题材: 'same subject', 我的: 'mine', 合你口味: 'my taste', 这一环: 'this station' };
  const whyName = (w) => tr(w, WHY_EN[w] || w);
  const ROLE_CH = { 结构: '构', 运镜: '镜', 光效: '光', 声音: '声', 风格: '风', 节奏: '节', 题材: '题', 表演: '演', 转场: '转' };
  const CAM_WORDS = ['一镜到底', '环绕', '推', '拉', '摇', '移', '跟', '升', '降', '航拍', '手持', '甩', '变焦', '俯', '仰', '固定'];
  const camWord = (c) => CAM_WORDS.find((w) => String(c || '').includes(w)) || tr('运镜', 'move');
  const res = (p) => (p ? `sslab://res/${p}` : null);
  // Older projects stored previews/<id>.jpg only; its thumbnail sits at thumbs/<id>.webp.
  const thumbPath = (p) => String(p || '').replace(/^previews\/(.+)\.(jpg|png)$/, 'thumbs/$1.webp');
  const thumb = (pv) => (pv ? `sslab://pv/${pv.thumb || thumbPath(pv.image)}` : null);
  const ws = (p) => (p ? `sslab://ws/${p}?v=${Date.now() >> 14}` : null);

  let selectedId = localStorage.getItem('sslab.lab') || null;
  let renderVersion = 0;
  let selectionVersion = 0;
  const projects = new Map();
  function projectState(id) {
    if (!projects.has(id)) projects.set(id, {
      id, project: null, busy: {}, running: false, trace: [], live: null, job: null, lastEvent: 0,
      stage: null, shot: null, ins: {}, recs: {}, recFilter: {}, redoHint: {}, chatOpen: false, tab: 'chat', draft: '', overlayDrafts: {}, overlayCompare: {},
    });
    return projects.get(id);
  }
  // Creating or forking can finish after a more recent navigation.
  function navigationIntent(S) {
    const version = ++selectionVersion;
    const page = S.state.page;
    return () => selectionVersion === version && S.state.page === page;
  }
  function selectProject(S, id) {
    selectedId = id;
    selectionVersion++;
    if (id) localStorage.setItem('sslab.lab', id);
    else localStorage.removeItem('sslab.lab');
    if (S.state.page === 'lab') {
      S.put(S.$view);
      document.body.classList.remove('botopen');
    }
  }
  const visible = (S, id) => selectedId === id && S.state.page === 'lab';
  const projectToast = (S, id, ...args) => { if (visible(S, id)) S.toast(...args); };

  function est(e) {
    if (!e) return '';
    const a = [];
    if (e.motionShots) a.push(`${e.motionShots} ${tr('个代码镜头（使用 Claude 额度）', 'Remotion shots (uses Claude credits)')}`);
    if (e.images) a.push(`${e.images} ${tr('图', 'img')}`);
    if (e.videoSeconds) a.push(`${e.videoSeconds}s`);
    if (e.cost != null) a.push(`≈${e.cost}`);
    return a.join(' · ');
  }

  window.renderLab = renderLab;
  async function renderLab(S, id = selectedId) {
    if (!visible(S, id)) return;
    const version = ++renderVersion;
    const current = () => version === renderVersion && visible(S, id);
    const { h, put, api, $view } = S;
    if (!id) return renderStart(S, current);
    const L = projectState(id);
    let p;
    try { p = await api['lab:get'](id); } catch {
      if (!current()) return;
      selectProject(S, null);
      return renderLab(S);
    }
    if (!current()) return;
    const [running, ins, cont, list] = await Promise.all([
      api['lab:running'](id).catch(() => false), api['lab:insights'](id).catch(() => null),
      p.plan ? api['lab:continuity'](id).catch(() => []) : [], api['lab:list']().catch(() => []),
    ]);
    if (!current()) return;
    Object.assign(L, { project: p, running, ins: ins || {}, cont: cont || [] });
    const all = list.filter((x) => x.root === (p.root || p.id)).sort((a, b) => a.version - b.version);
    put($view, h('div', { class: `lab2 r${String(p.ratio || '16:9').replace(':', 'x')}` },
      topBar(S, p, all),
      p.importedScript ? h('small', { class: 'muted' }, tr('已导入剧本 · 禁止导演改写 · ', 'Imported script · Director edits locked · '), p.importedScript.filename) : null,
      briefRow(S, p),
      recipeRow(S, p),
      footageRow(S, p),
      pipeline(S, p),
      L.stage ? stagePanel(S, p) : null,
      filmstrip(S, p),
      L.shot != null ? shotPanel(S, p) : null,
      filmCard(S, p),
      bot(S, p)));
    const log = document.querySelector('.botpanel .bpbody');
    if (log && (L.tab || 'chat') === 'chat') log.scrollTop = log.scrollHeight;
  }

  // ---------- start ----------
  async function renderStart(S, current) {
    const { h, put, api, guard, $view } = S;
    const list = (await api['lab:list']().catch(() => [])) || [];
    if (!current()) return;
    const box = h('input', { class: 'bigbrief', placeholder: tr('想拍什么？', 'What will you make?'), 'aria-label': tr('想拍什么', 'Brief') });
    box.value = S.state.labDraft || '';
    let duration = S.state.labDuration || 60;
    let ratio = S.state.labRatio || '16:9';
    const pills = (vals, cur, set, ic, fmt) => h('span', { class: 'pillgroup' }, icon(ic, 15), vals.map((v) => h('button', { class: v === cur ? 'on' : '', onclick: (e) => { set(v); e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, fmt(v))));
    const pending = S.state.labPending || [];
    const go = () => guard(async () => {
      const brief = box.value.trim();
      if (!brief) return box.focus();
      const currentNavigation = navigationIntent(S);
      const p = await api['lab:create']({ brief, duration, ratio, ingredients: pending.map((x) => x.id) });
      if (!currentNavigation()) return;
      Object.assign(S.state, { labDraft: '', labPending: [] });
      selectProject(S, p.id);
      projectState(p.id).chatOpen = true;
      await renderLab(S);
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
        h('div', { class: 'row center' }, h('button', { class: 'chipbtn', onclick: () => guard(async () => {
          const active = navigationIntent(S);
          const p = await api['lab:importScript'](ratio);
          if (!p || !active()) return;
          selectProject(S, p.id); await renderLab(S, p.id);
        }) }, icon('upload', 15), tr('导入分镜 CSV', 'Import storyboard CSV')), h('button', { class: 'linkish', onclick: () => guard(() => api['lab:scriptTemplate']()) }, tr('下载模板', 'Save CSV template'))),
        h('small', { class: 'muted' }, tr('CSV 导入会锁定导演改写。可附首帧或素材，导入不触发生成。', 'CSV locks out director rewrites. Attach first frames or footage; importing does not generate media.')),
        h('div', { class: 'row center' }, h('button', { class: 'linkish footentry', onclick: () => openFootageStart(S) }, icon('film', 15), tr('用我拍的素材做片', 'Make a film from my footage'))),
        pending.length ? h('div', { class: 'tiles center' }, pending.map((x) => h('div', { class: 'tile sm' }, x.image ? h('img', { src: `sslab://pv/${thumbPath(x.image)}`, alt: '' }) : h('div', { class: 'ph' }), h('small', {}, x.title)))) : null),
      list.length ? h('div', { class: 'labgrid' }, list.map((x) => h('button', { class: 'labitem', onclick: () => { selectProject(S, x.id); renderLab(S); } },
        x.poster ? h('img', { src: ws(x.poster), alt: '' }) : h('div', { class: 'ph' }, icon('film', 22)),
        h('b', {}, x.title || x.brief.slice(0, 18) || x.id),
        h('small', { class: 'muted' }, `v${x.version || 1}`, x.final ? icon('play', 12) : null)))) : null));
    box.focus();
  }

  // ---------- top ----------
  function topBar(S, p, all) {
    const { h, guard } = S;
    const u = p.usage || {};
    return h('div', { class: 'lab2top' },
      h('button', { class: 'iconbtn', 'aria-label': tr('全部实验', 'All experiments'), onclick: () => { selectProject(S, null); renderLab(S); } }, icon('back', 18)),
      h('div', { class: 'grow' }),
      h('span', { class: 'usage', title: tr('已生成', 'Generated') }, icon('image', 14), String(u.images || 0), icon('video', 14), `${u.videoSeconds || 0}s`),
      all.map((x) => h('button', { class: `ver ${x.id === p.id ? 'on' : ''}`, title: x.id === p.id ? p.note || x.title : x.title, onclick: () => { selectProject(S, x.id); renderLab(S); } }, `v${x.version || 1}`)),
      h('button', { class: 'iconbtn dashed', 'aria-label': tr('分支一个实验', 'Branch'), title: tr('分支一个实验', 'Branch'), onclick: () => guard(() => forkProject(S, p.id)) }, icon('branch', 15)));
  }

  async function forkProject(S, id) {
    const current = navigationIntent(S);
    const c = await S.api['lab:fork'](id, '');
    if (!current()) return;
    selectProject(S, c.id);
    return renderLab(S);
  }

  function briefRow(S, p) {
    const L = projectState(p.id);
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
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const cycle = (i) => guard(async () => { const next = ROLES[(ROLES.indexOf(i.role) + 1) % ROLES.length]; L.project = await api['lab:setIngredient'](p.id, i.id, { role: next }); renderLab(S, p.id); });
    return h('div', { class: 'tiles' },
      (p.ingredients || []).map((i) => h('div', { class: 'tile' },
        i.preview?.image ? h('img', { src: thumb(i.preview), alt: '' }) : h('div', { class: 'ph' }, icon(i.kind === 'video' ? 'video' : 'lib', 22)),
        i.target === 'remotion' ? h('span', { class: 'role motion-role', title: tr('交给动画 Agent', 'Used by the animation agent') }, 'Remotion') : h('button', { class: 'role', title: tr(`借${i.role}（点一下换）`, `borrows ${roleName(i.role)} (click to change)`), onclick: () => cycle(i) }, tr(ROLE_CH[i.role] || '·', (ROLE_EN[i.role] || '·').slice(0, 1).toUpperCase())),
        h('button', { class: 'rm', 'aria-label': tr('移除', 'Remove'), onclick: () => guard(async () => { await api['lab:removeIngredient'](p.id, i.id); renderLab(S, p.id); }) }, icon('x', 12)),
        h('small', { title: i.title }, i.title))),
      h('button', { class: 'tile add', title: tr('从技能库加', 'From library'), 'aria-label': tr('从技能库加', 'From library'), onclick: () => openPicker(S, p) }, icon('plus', 24)),
      h('button', { class: 'tile add', title: tr('参考视频：学它的风格', 'Reference video: borrow its style'), 'aria-label': tr('加参考视频', 'Add a reference video'), onclick: () => guard(async () => { await api['lab:addVideo'](p.id); renderLab(S, p.id); }) }, icon('video', 22)),
      (p.footage || []).length ? null : h('button', { class: 'tile add', title: tr('我拍的素材：剪进片子', 'My footage: cut into the film'), 'aria-label': tr('加我拍的素材', 'Add my footage'), onclick: () => guard(async () => { L.project = await api['lab:addFootage'](p.id, {}); renderLab(S, p.id); if ((L.project.footage || []).length) lookThenPlan(S, p.id, ''); }) }, icon('film', 22)));
  }

  async function openPicker(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    let cat = await api['lib:catalog']();
    if (!visible(S, p.id)) return;
    const q = h('input', { type: 'search', placeholder: tr('搜', 'Search'), 'aria-label': tr('搜索', 'Search') });
    const target = h('select', { 'aria-label': tr('技能大类', 'Skill category') }, h('option', { value: 'all' }, tr('全部技能', 'All skills')), h('option', { value: 'director' }, tr('导演技能', 'Director skills')), h('option', { value: 'remotion' }, tr('Remotion 动画技能', 'Remotion animation skills')));
    const grid = h('div', { class: 'pickgrid' });
    const imp = h('button', { class: 'iconbtn', 'aria-label': tr('导入我的技能', 'Import my skills'), title: tr('导入我的技能', 'Import my skills'), onclick: () => guard(async () => {
      const ids = await api['skill:import']({});
      if (!ids?.length) return;
      cat = await api['lib:catalog']();
      for (const id of ids) L.project = await api['lab:addIngredient'](p.id, { id });
      projectToast(S, p.id, tr(`导入 ${ids.length} 个，正在分类`, `Imported ${ids.length}; filing them`));
      draw();
    }) }, icon('upload', 17));
    const dlg = h('dialog', { class: 'picker' }, h('div', { class: 'row' }, target, q, imp, h('button', { class: 'iconbtn', 'aria-label': tr('完成', 'Done'), onclick: () => dlg.close() }, icon('check', 18))), grid);
    const draw = () => {
      const n = q.value.trim().toLowerCase();
      const have = new Set((L.project.ingredients || []).map((i) => i.id));
      const list = cat.skills.filter((s) => s.installable !== false && (target.value === 'all' || target.value === s.target) && (!n || `${s.title || ''} ${s.name} ${s.blurb || ''}`.toLowerCase().includes(n)))
        .sort((a, b) => (b.preview ? 1 : 0) - (a.preview ? 1 : 0)).slice(0, 60);
      S.put(grid, list.map((s) => h('button', { class: `pick ${have.has(s.id) ? 'on' : ''}`, title: s.blurb || '', onclick: () => guard(async () => { L.project = await api[have.has(s.id) ? 'lab:removeIngredient' : 'lab:addIngredient'](p.id, have.has(s.id) ? s.id : { id: s.id }); draw(); }) },
        s.preview?.image ? h('img', { src: thumb(s.preview), alt: '' }) : h('div', { class: 'ph' }, s.pack === 'mine' ? icon('mem', 20) : null),
        h('b', {}, s.title || s.name), s.pack === 'mine' ? h('small', { class: 'muted' }, tr('我的', 'Mine')) : null)));
    };
    q.addEventListener('input', draw);
    target.addEventListener('change', draw);
    dlg.addEventListener('close', () => { dlg.remove(); renderLab(S, p.id); });
    document.body.append(dlg);
    draw();
    dlg.showModal();
    q.focus();
  }

  // ---------- my footage: videos the user shot, cut into the film ----------
  const mmss = (t) => `${Math.floor((t || 0) / 60)}:${String(Math.floor((t || 0) % 60)).padStart(2, '0')}`;
  const orient = (f) => (f.h > f.w * 1.1 ? tr('竖', 'tall') : f.w > f.h * 1.1 ? tr('横', 'wide') : tr('方', 'square'));
  const FOOT_STATE = { new: ['待看', 'Queued'], looking: ['在看', 'Looking'], done: ['看过', 'Seen'], failed: ['没看成', 'Failed'] };

  /** Skills worth offering for this footage and brief: editing skills first, then ones the words match. */
  function footageSkills(cat, brief) {
    const words = String(brief || '').toLowerCase().split(/[\s，。,.;；、]+/).filter((w) => w.length > 1);
    const seen = new Set();
    return cat.skills.filter((x) => x.installable !== false && !seen.has(x.id) && seen.add(x.id)).map((x) => {
      // Title and one-line blurb only: long descriptions mention rhythm and transitions everywhere.
      const text = `${x.title || ''} ${x.blurb || ''}`.toLowerCase();
      // Editing skills lean in, but only ones that also fit cutting real footage or the brief make the list.
      let n = (x.labels?.stage || []).includes('edit') ? 0.5 : 0;
      if (/vlog|旅行|旅拍|卡点|节奏|转场|剪辑|日常|travel|纪录|随拍/.test(text)) n += 1;
      for (const w of words) if (text.includes(w)) n += 1;
      return [n + (x.preview ? 0.2 : 0), x];
    }).filter(([n]) => n >= 1).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, x]) => x);
  }

  async function openFootageStart(S) {
    const { h, api, guard } = S;
    let items = [];
    let duration = 0;
    let ratio = 'auto';
    const chosen = new Map((S.state.labPending || []).map((x) => [x.id, x]));
    let cat = { skills: [] };
    api['lib:catalog']().then((c) => { cat = c; drawSkills(); }).catch(() => {});
    const need = h('textarea', { rows: 3, class: 'footneed', placeholder: tr('比如：巴黎旅行拍了很多，剪成一条 2 分钟的轻快 vlog，按时间走，结尾落在铁塔夜景', 'e.g. Lots of clips from Paris: a light 2-minute vlog, in order, ending on the tower at night'), 'aria-label': tr('想剪成什么', 'What to make') });
    need.value = S.state.footDraft || '';
    const list = h('div', { class: 'footlist' });
    const sum = h('small', { class: 'muted' });
    const skills = h('div', { class: 'footskills' });
    const durBox = h('span', { class: 'pillgroup' });
    const ratioBox = h('span', { class: 'pillgroup' });
    const start = h('button', { class: 'primary', disabled: true }, icon('send', 15), tr('开始', 'Start'));
    const pick = (folder) => guard(async () => {
      sum.textContent = tr('正在读取…', 'Reading…');
      const got = await api['lab:pickFootage']({ folder });
      const have = new Set(items.map((x) => x.path));
      items = [...items, ...got.filter((x) => !have.has(x.path))];
      draw();
    });
    const total = () => items.reduce((a, x) => a + (x.duration || 0), 0);
    const suggest = () => { const t = total(); return t <= 90 ? 30 : t <= 400 ? 60 : t <= 1200 ? 120 : 180; };
    const pills = (box, vals, cur, set, fmt) => S.put(box, vals.map((v) => h('button', { class: v === cur ? 'on' : '', onclick: () => { set(v); draw(); } }, fmt(v))));
    function drawSkills() {
      const rec = footageSkills(cat, need.value);
      const show = [...chosen.values(), ...rec.filter((x) => !chosen.has(x.id))].slice(0, 10);
      S.put(skills, show.length ? show.map((x) => h('button', { class: `chip ${chosen.has(x.id) ? 'on' : ''}`, title: x.blurb || '', onclick: () => { if (chosen.has(x.id)) chosen.delete(x.id); else chosen.set(x.id, { id: x.id, title: x.title || x.name }); drawSkills(); } }, chosen.has(x.id) ? icon('check', 12) : icon('plus', 12), x.title || x.name)) : h('small', { class: 'muted' }, tr('写下想要什么，这里会推荐技能', 'Say what you want; skills show up here')));
    }
    function draw() {
      const t = total();
      const tall = items.filter((x) => x.h > x.w * 1.1).length;
      sum.textContent = items.length ? tr(`${items.length} 段 · ${mmss(t)} · ${tall > items.length / 2 ? '多为竖拍' : '多为横拍'}`, `${items.length} clips · ${mmss(t)} · mostly ${tall > items.length / 2 ? 'tall' : 'wide'}`) : tr('还没选素材', 'No clips yet');
      S.put(list, items.map((x, i) => h('div', { class: 'footli' }, icon('video', 14), h('span', { class: 'grow', title: x.path }, x.name), h('small', { class: 'muted' }, `${mmss(x.duration)} · ${orient(x)}`),
        h('button', { class: 'iconbtn', 'aria-label': tr('移除', 'Remove'), onclick: () => { items.splice(i, 1); draw(); } }, icon('x', 12)))));
      const d = duration || suggest();
      pills(durBox, [30, 60, 120, 180, 300], d, (v) => { duration = v; }, (v) => (v >= 60 ? `${v / 60}m` : `${v}s`));
      pills(ratioBox, ['auto', '16:9', '9:16', '1:1'], ratio, (v) => { ratio = v; }, (v) => (v === 'auto' ? tr('跟素材', 'Match') : v));
      start.disabled = !items.length;
    }
    let tmr = null;
    need.addEventListener('input', () => { S.state.footDraft = need.value; clearTimeout(tmr); tmr = setTimeout(drawSkills, 300); });
    start.onclick = () => guard(async () => {
      const brief = need.value.trim() || tr('把这些素材剪成一条好看的片子', 'Cut these clips into a good film');
      start.disabled = true;
      const currentNavigation = navigationIntent(S);
      const p = await api['lab:create']({ brief, duration: duration || suggest(), ratio: ratio === 'auto' ? undefined : ratio, ingredients: [...chosen.keys()], footage: items.map((x) => x.path) });
      if (!currentNavigation()) return;
      Object.assign(S.state, { footDraft: '', labPending: [] });
      dlg.close();
      selectProject(S, p.id);
      projectState(p.id).chatOpen = true;
      S.setPage('lab');
      lookThenPlan(S, p.id, brief);
    });
    const dlg = h('dialog', { class: 'footstart' },
      h('div', { class: 'row' }, icon('film', 18), h('b', { class: 'grow' }, tr('用我拍的素材做片', 'Make a film from my footage')), h('button', { class: 'iconbtn', 'aria-label': tr('关闭', 'Close'), onclick: () => dlg.close() }, icon('x', 16))),
      h('p', { class: 'muted' }, tr('选一批你拍的视频，说想剪成什么。导演会先看一遍素材，再挑镜头、配乐、剪辑；素材留在原处，截取不花钱，只有缺的镜头才生成。也可以拿它来测试一个需求。', 'Pick the videos you shot and say what to make. The director looks through them first, then picks shots, scores and cuts. Files stay where they are; cutting is free, only missing shots are generated. Also a quick way to test a brief.')),
      h('div', { class: 'row' }, h('button', { onclick: () => pick(false) }, icon('video', 15), tr('选视频', 'Choose videos')), h('button', { onclick: () => pick(true) }, icon('folder', 15), tr('选文件夹', 'Choose a folder')), h('span', { class: 'grow' }), sum),
      list,
      need,
      h('div', { class: 'row' }, icon('clock', 15), durBox, icon('frame', 15), ratioBox),
      h('div', { class: 'footsk' }, h('small', { class: 'muted' }, tr('加些技能（可选）', 'Add skills (optional)')), skills),
      h('div', { class: 'row end' }, h('button', { onclick: () => dlg.close() }, tr('取消', 'Cancel')), start));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    draw();
    drawSkills();
    dlg.showModal();
  }
  window.labFootageStart = (S) => openFootageStart(S);

  /** Look at the footage, then hand the brief to the director. */
  async function lookThenPlan(S, id, brief) {
    projectToast(S, id, tr('导演在看素材…', 'The director is looking through the footage…'));
    try { await S.api['lab:analyzeFootage'](id); } catch (e) { projectToast(S, id, e.message, 'err'); }
    await renderLab(S, id).catch(() => {});
    if (brief) sendChat(S, id, brief);
  }

  function footageRow(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const ft = p.footage || [];
    if (!ft.length) return null;
    const used = new Map();
    for (const sh of p.plan?.shots || []) if (sh.source?.footage) used.set(sh.source.footage, [...(used.get(sh.source.footage) || []), sh.n]);
    const done = ft.filter((f) => f.status === 'done').length;
    const pending = ft.filter((f) => f.status !== 'done').length;
    const add = (folder) => guard(async () => { L.project = await api['lab:addFootage'](p.id, { folder }); renderLab(S, p.id); api['lab:analyzeFootage'](p.id).then(() => renderLab(S, p.id)).catch((e) => projectToast(S, p.id, e.message, 'err')); });
    return h('section', { class: 'footrow', 'aria-label': tr('我的素材', 'My footage') },
      h('div', { class: 'foothead' }, icon('film', 15), h('b', {}, tr('我的素材', 'My footage')),
        h('small', { class: 'muted' }, tr(`${ft.length} 段 · ${mmss(ft.reduce((a, f) => a + (f.duration || 0), 0))} · 看过 ${done}`, `${ft.length} clips · ${mmss(ft.reduce((a, f) => a + (f.duration || 0), 0))} · ${done} seen`)),
        h('span', { class: 'grow' }),
        pending ? h('button', { class: 'linkish', onclick: () => guard(async () => { await api['lab:analyzeFootage'](p.id); renderLab(S, p.id); }) }, tr(ft.some((f) => f.status === 'failed') ? '重看没看成的' : '接着看', ft.some((f) => f.status === 'failed') ? 'Retry failed' : 'Look now')) : null,
        h('button', { class: 'iconbtn', title: tr('加视频', 'Add videos'), 'aria-label': tr('加视频', 'Add videos'), onclick: () => add(false) }, icon('plus', 15)),
        h('button', { class: 'iconbtn', title: tr('加文件夹', 'Add a folder'), 'aria-label': tr('加文件夹', 'Add a folder'), onclick: () => add(true) }, icon('folder', 15))),
      h('div', { class: 'foottiles' }, ft.map((f) => {
        const pic = f.frames?.[Math.min(1, f.frames.length - 1)]?.file;
        const st = FOOT_STATE[f.status] || FOOT_STATE.new;
        const uses = used.get(f.id) || [];
        return h('div', { class: `foottile ${f.status}`, title: [f.name, f.desc?.summary, f.desc?.place, f.error].filter(Boolean).join('\n') },
          pic ? h('img', { src: ws(pic), alt: '' }) : h('div', { class: 'ph' }, icon('video', 18)),
          h('span', { class: 'tag' }, `${f.id} · ${mmss(f.duration)}`),
          h('span', { class: `fstate ${f.status}` }, tr(...st)),
          uses.length ? h('span', { class: 'fuse', title: tr(`用在第 ${uses.join('、')} 镜`, `Used in shot ${uses.join(', ')}`) }, `×${uses.length}`) : null,
          h('button', { class: 'rm', 'aria-label': tr('移除', 'Remove'), onclick: () => guard(async () => { await api['lab:removeFootage'](p.id, f.id); renderLab(S, p.id); }) }, icon('x', 12)),
          h('small', {}, f.desc?.place || f.desc?.summary || f.name));
      })));
  }

  /** In the shot panel: which stretch of which clip this shot is cut from. */
  function sourceRow(S, p, s) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const ft = p.footage || [];
    if (!ft.length) return null;
    const src = s.source || { footage: '', start: 0, end: 0 };
    const sel = h('select', { 'aria-label': tr('画面来源', 'Picture from') }, h('option', { value: '', selected: !src.footage }, tr('生成', 'Generated')), ft.map((f) => h('option', { value: f.id, selected: f.id === src.footage }, `${f.id} · ${f.desc?.place || f.name}`)));
    const num = (v) => h('input', { type: 'number', step: '0.1', min: '0', value: String(v ?? 0), class: 'secin' });
    const a = num(src.start);
    const b = num(src.end);
    const save = () => guard(async () => {
      const f = ft.find((x) => x.id === sel.value);
      const start = Number(a.value) || 0;
      const end = Number(b.value) || start + Number(s.seconds || 4);
      L.project = await api['lab:update'](p.id, { shot: { n: s.n, fields: { source: f ? { footage: f.id, start, end } : { footage: '', start: 0, end: 0 } } } });
      if (f) await api['lab:generate'](p.id, { what: 'footage' }).catch(() => {});
      renderLab(S, p.id);
    });
    for (const el of [sel, a, b]) el.addEventListener('change', save);
    return h('div', { class: 'row srcrow' }, icon('film', 14), h('small', { class: 'muted' }, tr('画面', 'Picture')), sel, src.footage ? [a, h('small', {}, '–'), b, h('small', { class: 'muted' }, 's')] : null);
  }

  // ---------- pipeline ----------
  function stageState(p, id) {
    const L = projectState(p.id);
    if (L.busy[id] || (L.busy.agent && !p.plan && id === 'director')) return 'run';
    if (id === 'generate' && L.running) return 'run';
    const s = (p.stages || {})[id];
    return s === 'done' ? 'done' : s === 'stale' || s === 'partial' ? 'warn' : 'todo';
  }
  function pipeline(S, p) {
    const L = projectState(p.id);
    const { h } = S;
    const states = STAGES.map(([id]) => stageState(p, id));
    const lastDone = states.lastIndexOf('done');
    return h('nav', { class: 'pipe', 'aria-label': tr('管线', 'Pipeline') },
      h('div', { class: 'rail' }), h('div', { class: 'rail fill', style: `width:calc((100% - 80px) * ${Math.max(0, lastDone) / (STAGES.length - 1)})` }),
      STAGES.map(([id, zh, en], i) => h('button', { class: `node ${states[i]} ${L.stage === id ? 'sel' : ''}`, 'aria-pressed': String(L.stage === id), title: L.ins[id] ? tr(L.ins[id].text, L.ins[id].en || L.ins[id].text) : '', onclick: () => { L.stage = L.stage === id ? null : id; renderLab(S, p.id); } },
        h('span', { class: 'dot' }, icon(id, 20)), L.ins[id] ? h('span', { class: 'ndot', 'aria-label': tr('有建议', 'Has a tip') }) : null, h('small', {}, tr(zh, en)))));
  }

  const STAGE_NAME = Object.fromEntries(STAGES.map(([id, zh, en]) => [id, [zh, en]]));
  const shotThumb = (S, p, s, label, cls = '') => {
    const L = projectState(p.id);
    const kf = p.assets.keyframes[s.n];
    return S.h('button', { class: `spshot ${cls}`, title: label, onclick: () => { L.shot = p.plan.shots.indexOf(s); renderLab(S, p.id); setTimeout(() => visible(S, p.id) && document.querySelector('.shotpanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50); } },
      S.h('span', { class: 'spthumb' }, kf ? S.h('img', { src: ws(kf), alt: '' }) : null, S.h('i', {}, String(s.n).padStart(2, '0'))),
      S.h('small', {}, label || '—'));
  };

  /** What this station decided, one chip per shot (or the director's acts). */
  function stageStrip(S, p, st) {
    const { h } = S;
    const shots = p.plan?.shots || [];
    if (!shots.length) return null;
    if (st === 'director') {
      const d = p.plan.director;
      const acts = d.acts || [];
      const tot = acts.reduce((a, x) => a + (Number(x.seconds) || 0), 0) || 1;
      return h('div', { class: 'spdir' },
        h('div', { class: 'acts' }, acts.map((a, i) => h('span', { class: `act a${i % 4}`, style: `flex:${Math.max(1, a.seconds || 1)}`, title: a.purpose || '' }, `${a.name} ${Math.round(a.seconds || 0)}s`))),
        h('div', { class: 'spfacts' },
          d.mood_curve ? h('span', {}, icon('fx', 13), d.mood_curve) : null,
          d.music?.bpm ? h('span', {}, icon('music', 13), `${d.music.bpm} BPM`) : null,
          (d.characters || []).length ? h('span', {}, icon('talk', 13), (d.characters || []).map((c) => c.name).join('、')) : null,
          h('span', { class: 'muted' }, `${tot}s`)));
    }
    const label = {
      shots: (s) => `${s.seconds}s ${s.shot_size || ''}`,
      camera: (s) => camWord(s.camera),
      lighting: (s) => String(s.lighting || '').split(/[，,。;；]/)[0].slice(0, 10),
      sound: (s) => [s.dialogue ? tr('对白', 'line') : '', s.sfx ? String(s.sfx).split(/[，,、;；]/)[0].slice(0, 6) : ''].filter(Boolean).join(' ') || '—',
      generate: (s) => { const c = p.assets.clips[s.n]; return c?.file ? (c.qa?.score != null ? `${c.qa.score}/5` : '✓') : p.assets.keyframes[s.n] ? tr('关键帧', 'key') : '—'; },
      edit: (s) => (s.transition || 'cut'),
    }[st];
    const full = { shots: (s) => s.what, camera: (s) => s.camera, lighting: (s) => s.lighting, sound: (s) => [s.dialogue, s.sfx, s.music_cue].filter(Boolean).join(' / '), generate: (s) => p.assets.clips[s.n]?.qa?.issues?.join('；') || '', edit: (s) => s.transition }[st];
    const flag = (s) => {
      if (st === 'camera' && /固定|static|locked/i.test(s.camera || '')) return 'flat';
      if (st === 'generate') { const c = p.assets.clips[s.n]; if (c?.qa?.score != null && c.qa.score <= 3) return 'flat'; if (c?.file) return 'okc'; }
      if (st === 'lighting' && !String(s.lighting || '').trim()) return 'flat';
      return '';
    };
    return h('div', { class: 'spstrip' }, shots.map((s) => { const b = shotThumb(S, p, s, label(s), flag(s)); b.title = full(s) || ''; return b; }));
  }

  function stagePanel(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const st = L.stage;
    const [zh, en] = STAGE_NAME[st];
    const planStage = ['director', 'cast', 'shots', 'camera', 'lighting', 'sound'].includes(st);
    const inp = h('input', { placeholder: tr('怎么改？', 'What to change?'), 'aria-label': tr('修改要求', 'Instruction') });
    inp.value = L.redoHint[st] || '';
    const run = () => guard(async () => { L.busy[st] = true; L.busySince = Date.now(); L.trace = []; L.redoHint[st] = ''; renderLab(S, p.id); try { await api['lab:plan'](p.id, { stage: st, instruction: inp.value }); } finally { L.busy[st] = false; renderLab(S, p.id); } });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) run(); });
    inp.addEventListener('input', () => { L.redoHint[st] = inp.value; });
    const gen = (what) => guard(async () => { await api['lab:generate'](p.id, { what }); renderLab(S, p.id); });
    const shots = p.plan?.shots || [];
    const sub = {
      director: p.plan ? `${(p.plan.director.acts || []).length} ${tr('幕', 'acts')}` : '',
      cast: p.plan ? `${(p.plan.director.characters || []).length} ${tr('个角色', 'characters')}` : '',
      shots: shots.length ? `${shots.length} ${tr('镜', 'shots')} · ${Math.round(shots.reduce((a, s) => a + (+s.seconds || 0), 0))}s` : '',
      camera: shots.length ? `${new Set(shots.map((s) => camWord(s.camera))).size} ${tr('种', 'kinds')}` : '',
      lighting: '', sound: shots.length ? `${shots.filter((s) => s.dialogue).length} ${tr('句对白', 'lines')}` : '',
      generate: shots.length ? `${Object.values(p.assets.clips).filter((c) => c.file).length}/${shots.length}` : '',
      edit: p.assets.final?.file ? '✓' : '',
    }[st];
    const actions = planStage && p.importedScript ? [] : planStage
      ? [h('label', { class: 'spinput' }, inp), h('button', { class: 'iconbtn dark', 'aria-label': tr('按这个重做', 'Redo this station'), title: tr('重做这一环', 'Redo this station'), disabled: !!L.busy[st], onclick: run }, icon('redo', 17))]
      : st === 'generate'
        ? [h('button', { class: 'chipbtn', disabled: L.running || !p.plan, onclick: () => gen('keyframes') }, icon('image', 14), tr('关键帧', 'Keyframes')), h('button', { class: 'chipbtn dark', disabled: L.running || !p.plan, onclick: () => gen('clips') }, icon('play', 14), tr('生成镜头', 'Make clips')), h('button', { class: 'chipbtn', disabled: L.running || !p.plan, onclick: () => gen('bgm') }, icon('music', 14), 'BGM')]
        // Re-cut only: uses the clips and BGM already made, never generates (or pays for) anything.
        : [h('button', { class: 'chipbtn dark', title: tr('只用已生成的镜头和 BGM 重新合成，不花钱', 'Re-cut from the clips and BGM already made; costs nothing'), disabled: L.running || !p.plan || !Object.values(p.assets.clips).some((c) => c.file), onclick: () => gen('edit') }, icon('edit', 14), tr('重新合成', 'Re-cut'))];
    const ins = L.ins[st];
    return h('section', { class: 'stagepanel sp2', 'aria-label': tr(zh, en) },
      h('div', { class: 'sphead' }, icon(st, 20), h('b', {}, tr(zh, en)), sub ? h('small', { class: 'muted' }, sub) : null, h('div', { class: 'grow' }), actions,
        h('button', { class: 'iconbtn ghostbtn', 'aria-label': tr('收起', 'Close'), onclick: () => { L.stage = null; renderLab(S, p.id); } }, icon('x', 15))),
      st === 'cast' ? castPanelBody(S, p) : st === 'edit' ? editPanelBody(S, p) : stageStrip(S, p, st),
      ins && st !== 'cast' ? h('div', { class: 'spins' }, h('span', { class: 'botmini', html: botSvg('talk', 22) }), h('span', {}, tr(ins.text, ins.en || ins.text))) : null,
      st === 'edit' ? null : recBlock(S, p, st));
  }

  // ---------- 角色 (cast) ----------
  const WARD_COLORS = ['#FFE9B8', '#DCE6F2', '#EFE9E1', '#E3EFE5', '#F3E1EC', '#E8E3F6'];
  function castPanelBody(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const d = p.plan?.director || {};
    const chars = d.characters || [];
    const shots = p.plan?.shots || [];
    const gen = (what) => guard(async () => { await api['lab:generate'](p.id, { what }); renderLab(S, p.id); });
    const edit = (c) => {
      const f = (k, label, rows = 2) => { const t = h('textarea', { rows, 'aria-label': label }); t.value = c[k] || ''; return [h('small', { class: 'muted' }, label), t]; };
      const [l1, idT] = f('identity', tr('外貌（不会变）', 'Fixed look'));
      const [l2, wT] = f('wardrobe', tr('默认服装', 'Default outfit'));
      const [l3, vT] = f('voice', tr('声音', 'Voice'), 1);
      const dlg = h('dialog', { class: 'labeldlg castdlg', 'aria-label': c.name },
        h('h3', {}, c.name), l1, idT, l2, wT, l3, vT,
        h('div', { class: 'row' }, h('div', { class: 'grow' }), h('button', { class: 'ghost', onclick: () => dlg.close() }, tr('取消', 'Cancel')),
          h('button', { class: 'primary', onclick: () => guard(async () => { L.project = await api['lab:castSet'](p.id, { character: c.id, patch: { identity: idT.value, wardrobe: wT.value, voice: vT.value } }); dlg.close(); renderLab(S, p.id); }) }, tr('保存', 'Save'))));
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    };
    const card = (c) => {
      const ref = p.assets.characters?.[c.id];
      const locked = !!p.locks?.characters?.[c.id];
      const kfs = shots.filter((s) => (s.characters || []).includes(c.id) && p.assets.keyframes[s.n]);
      const pickFrom = h('select', { 'aria-label': tr('从这一镜取定妆照', 'Use this shot as the reference') }, h('option', { value: '' }, tr('从某一镜取…', 'From a shot…')), kfs.map((s) => h('option', { value: s.n }, tr(`第 ${s.n} 镜`, `Shot ${s.n}`))));
      pickFrom.addEventListener('change', () => pickFrom.value && guard(async () => { L.project = await api['lab:castFromShot'](p.id, { character: c.id, n: Number(pickFrom.value) }); renderLab(S, p.id); }));
      return h('article', { class: 'castcard' },
        ref ? h('img', { src: ws(ref), alt: c.name }) : h('div', { class: 'ph castph' }, tr('还没有定妆照', 'No reference yet')),
        h('div', { class: 'castinfo' },
          h('div', { class: 'row' }, h('b', {}, c.name), h('small', { class: 'muted' }, c.role || ''), h('div', { class: 'grow' }),
            h('button', { class: `lockbtn ${locked ? 'on' : ''}`, 'aria-pressed': String(locked), title: tr('锁定后不会被重画', 'Locked references are never redrawn'), onclick: () => guard(async () => { L.project = await api['lab:castLock'](p.id, { character: c.id, locked: !locked }); renderLab(S, p.id); }) }, locked ? tr('已锁定', 'Locked') : tr('锁定', 'Lock'))),
          h('small', { class: 'castid', title: c.identity || c.look }, c.identity || c.look || tr('外貌还没写', 'No fixed look yet')),
          h('div', { class: 'chips' }, c.wardrobe ? h('span', { class: 'c', style: `background:${WARD_COLORS[0]}` }, c.wardrobe) : null, c.voice ? h('span', { class: 'c' }, tr(`声音：${c.voice}`, `Voice: ${c.voice}`)) : null),
          h('div', { class: 'row castacts' },
            h('button', { class: 'chipbtn sm', onclick: () => edit(c) }, tr('改设定', 'Edit')),
            kfs.length ? pickFrom : null,
            h('button', { class: 'chipbtn sm', disabled: L.running, onclick: () => guard(async () => { L.project = await api['lab:castRedraw'](p.id, { character: c.id }); gen('characters'); }) }, ref ? tr('重画', 'Redraw') : tr('画定妆照', 'Draw')),
            c.asset ? h('small', { class: 'okt' }, tr('已在资产库', 'In assets')) : h('button', { class: 'chipbtn sm', onclick: () => guard(async () => { await api['lab:castToAsset'](p.id, { character: c.id }); projectToast(S, p.id, tr('已存进资产库', 'Saved to assets')); renderLab(S, p.id); }) }, tr('存进资产库', 'Save to assets')))));
    };
    // The state grid: one row per character, one column per shot (outfit · emotion · in hand).
    const issues = L.cont || [];
    const bad = new Set(issues.map((i) => `${i.n}|${i.who}`));
    const wardIdx = {};
    const grid = shots.length && chars.length ? h('div', { class: 'stategrid', style: `grid-template-columns: 64px repeat(${shots.length}, minmax(64px, 1fr))` },
      h('span'), shots.map((s) => h('span', { class: 'sgh' }, String(s.n).padStart(2, '0'))),
      chars.flatMap((c) => [h('b', { class: 'sgn' }, c.name), shots.map((s) => {
        if (!(s.characters || []).includes(c.id)) return h('span', { class: 'sgc off' }, '—');
        const st = (s.state || []).find((x) => x.id === c.id) || {};
        const w = st.wardrobe || c.wardrobe || '';
        const key = `${c.id}|${w}`;
        if (!(key in wardIdx)) wardIdx[key] = Object.keys(wardIdx).filter((k) => k.startsWith(`${c.id}|`)).length;
        const txt = [w.split(/[，,、；;]/)[0].slice(0, 6), st.emotion?.slice(0, 4), st.holding ? tr(`拿${st.holding.slice(0, 4)}`, `+${st.holding.slice(0, 6)}`) : ''].filter(Boolean).join('·');
        return h('span', { class: `sgc ${bad.has(`${s.n}|${c.id}`) ? 'bad' : ''}`, style: `background:${WARD_COLORS[wardIdx[key] % WARD_COLORS.length]}`, title: [w, st.emotion, st.holding && tr(`手里：${st.holding}`, `holding ${st.holding}`), st.action, s.story].filter(Boolean).join('\n') }, txt || '·');
      })])) : null;
    const fix = issues.length ? h('div', { class: 'spins' }, h('span', { class: 'botmini', html: botSvg('talk', 22) }),
      h('span', { class: 'grow' }, issues.length > 1 ? tr(`${issues[0].text}（共 ${issues.length} 处）`, `${issues[0].en} (${issues.length} in all)`) : tr(issues[0].text, issues[0].en)),
      h('button', { class: 'chipbtn sm dark', disabled: !!L.busy.cast || !!p.importedScript, onclick: () => guard(async () => { L.busy.cast = true; L.busySince = Date.now(); L.trace = []; renderLab(S, p.id); try { L.project = await api['lab:fixContinuity'](p.id); } finally { L.busy.cast = false; renderLab(S, p.id); } }) }, L.busy.cast ? tr('修改中…', 'Fixing…') : tr('按设定修好', 'Fix it'))) : null;
    return h('div', { class: 'castbody' },
      h('div', { class: 'row' },
        h('button', { class: 'chipbtn sm', onclick: () => openAssetPicker(S, p) }, icon('people', 13), tr('从资产库选', 'From assets')),
        h('button', { class: 'chipbtn sm', onclick: () => openArchetypes(S, p, chars[0]?.id) }, icon('lib', 13), tr('从参考里选形象', 'Looks from references')),
        h('div', { class: 'grow' }),
        chars.some((c) => !p.assets.characters?.[c.id]) ? h('button', { class: 'chipbtn sm dark', disabled: L.running, onclick: () => gen('characters') }, icon('image', 13), tr(`画定妆照 · ${chars.filter((c) => !p.assets.characters?.[c.id]).length + (d.settings || []).filter((x) => !p.assets.settings?.[x.id]).length} 图`, 'Draw references')) : null),
      chars.length ? h('div', { class: 'castgrid' }, chars.map(card)) : h('p', { class: 'muted small' }, (p.castPicks || []).length ? tr(`已选 ${(p.castPicks || []).map((x) => x.name).join('、')}，规划时会用上`, `Picked ${(p.castPicks || []).map((x) => x.name).join(', ')}; planning will use them`) : tr('规划后这里会列出角色；也可以先从资产库选演员', 'Characters appear after planning; or pick actors from your assets first')),
      grid ? h('div', { class: 'stateblock' }, h('div', { class: 'row' }, h('b', {}, tr('每一镜的状态', 'State in each shot')), h('small', { class: 'muted' }, tr('服装 · 情绪 · 手里的东西', 'outfit · emotion · in hand'))), h('div', { class: 'stategridwrap' }, grid)) : null,
      fix);
  }

  async function openAssetPicker(S, p, character) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const list = (await api['assets:list']({ kind: 'character' })) || [];
    if (!visible(S, p.id)) return;
    const grid = h('div', { class: 'pickgrid' });
    const dlg = h('dialog', { class: 'picker' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, tr('从资产库选角色', 'Cast from your assets')), h('button', { class: 'iconbtn', 'aria-label': tr('关闭', 'Close'), onclick: () => dlg.close() }, icon('x', 16))), grid);
    S.put(grid, list.length ? list.map((a) => {
      const ref = (a.refs || []).find((r) => r.main) || (a.refs || [])[0];
      return h('button', { class: 'pick', title: a.identity || '', onclick: () => guard(async () => { L.project = await api['lab:castFromAsset'](p.id, { asset: a.id, character }); dlg.close(); projectToast(S, p.id, tr(`${a.name} 进组了`, `${a.name} is cast`)); }) },
        ref ? h('img', { src: ws(ref.file), alt: '' }) : h('div', { class: 'ph' }, icon('people', 20)), h('b', {}, a.name || tr('未命名', 'Untitled')), h('small', { class: 'muted' }, a.role || ''));
    }) : h('p', { class: 'muted small' }, tr('资产库里还没有角色：在实验里点「存进资产库」，或去「资产」页新建', 'No characters yet: save one from an experiment, or make one in Assets')));
    dlg.addEventListener('close', () => { dlg.remove(); renderLab(S, p.id); });
    document.body.append(dlg);
    dlg.showModal();
  }

  async function openArchetypes(S, p, character) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const chars = p.plan?.director?.characters || [];
    let target = character || chars[0]?.id;
    const q = h('input', { type: 'search', placeholder: tr('搜形象，例如：店员、吉祥物', 'Search looks, e.g. clerk, mascot'), 'aria-label': tr('搜索', 'Search') });
    const who = h('select', { 'aria-label': tr('给谁用', 'For whom') }, chars.map((c) => h('option', { value: c.id, selected: c.id === target }, tr(`给 ${c.name}`, `For ${c.name}`))));
    who.addEventListener('change', () => { target = who.value; draw(); });
    const grid = h('div', { class: 'archgrid' });
    const dlg = h('dialog', { class: 'picker' }, h('div', { class: 'row' }, q, chars.length ? who : null, h('button', { class: 'iconbtn', 'aria-label': tr('关闭', 'Close'), onclick: () => dlg.close() }, icon('x', 16))), grid);
    const draw = () => guard(async () => {
      const items = await api['lab:archetypes'](p.id, { q: q.value, character: target, limit: 24 });
      S.put(grid, items.length ? items.map((a) => h('div', { class: 'arch' },
        a.thumb ? h('img', { src: `sslab://pv/${a.thumb}`, alt: '', loading: 'lazy' }) : h('div', { class: 'ph' }, icon('people', 18)),
        h('div', { class: 'archtxt' }, h('b', {}, a.archetype), h('small', { class: 'muted' }, [a.medium, a.title].filter(Boolean).join(' · ')), h('small', {}, a.identity), h('small', { class: 'muted' }, a.wardrobe)),
        chars.length ? h('button', { class: 'chipbtn sm dark', onclick: () => guard(async () => { L.project = await api['lab:applyArchetype'](p.id, { character: target, key: a.key }); dlg.close(); projectToast(S, p.id, tr('换上了这个形象', 'Look applied')); }) }, tr('用这个形象', 'Use this look')) : null)) : h('p', { class: 'muted small' }, tr('没有找到', 'Nothing found')));
    });
    q.addEventListener('input', () => { clearTimeout(q._t); q._t = setTimeout(draw, 250); });
    dlg.addEventListener('close', () => { dlg.remove(); renderLab(S, p.id); });
    document.body.append(dlg);
    dlg.showModal();
    draw();
  }

  // ---------- 剪辑 (cut) ----------
  function editPanelBody(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const tl = p.assets.final?.timeline;
    const prefs = { beats: true, exposure: true, trimHead: true, levels: true, ...(p.editPrefs || {}) };
    const toggle = (k, zh, en, tip) => h('button', { class: `fchip ${prefs[k] ? 'on' : ''}`, 'aria-pressed': String(!!prefs[k]), title: tip, onclick: () => guard(async () => { L.project = await api['lab:update'](p.id, { editPrefs: { [k]: !prefs[k] } }); renderLab(S, p.id); }) }, tr(zh, en));
    const m = tl?.music;
    const segs = tl?.segs || [];
    const tot = tl?.total || 1;
    const lane = segs.length ? h('div', { class: 'cutlane' },
      h('div', { class: 'cutsegs' }, segs.map((x) => h('span', { style: `flex:${Math.max(0.2, x.dur)}`, title: `${x.dur}s` }, String(x.n).padStart(2, '0')))),
      m?.beats?.length ? h('div', { class: 'cutbeats' }, m.beats.map((b, i) => h('i', { class: i % 4 === 0 ? 'bar' : '', style: `left:${(b / tot) * 100}%` }))) : null) : null;
    const note = !tl ? tr('还没有成片：镜头齐了就能合成', 'No film yet: cut once the clips are ready')
      : !m ? tr('没有 BGM，按计划时长剪', 'No BGM: cut to the planned lengths')
      : m.synced ? tr(`BGM ${m.bpm} BPM · ${m.onBeat}/${m.cuts} 个切点落在拍上，结尾停在小节线`, `BGM ${m.bpm} BPM · ${m.onBeat}/${m.cuts} cuts on the beat, ending on a bar`)
      : tr(`BGM 没有明显节拍，没卡点（${m.bpm} BPM）`, `The BGM has no clear beat; not cut to it (${m.bpm} BPM)`);
    return h('div', { class: 'editbody' },
      h('div', { class: 'row' }, toggle('beats', '卡点', 'Cut to the beat', tr('切点落在拍上，结尾停在小节线；有对白的镜头不缩短', 'Cuts on beats, end on a bar; dialogue shots never shortened')),
        toggle('exposure', '亮度统一', 'Match brightness', tr('每镜亮度向全片中位数靠拢，最多 ±0.35 档', 'Each shot toward the film median, up to ±0.35 stop')),
        toggle('trimHead', '去掉起帧', 'Trim settling frames', tr('生成视频开头 0.2 秒常有停顿，有余量时剪掉', 'Generated clips often settle for 0.2 s; trimmed when there is room')),
        toggle('levels', '原声分档', 'Level the sound', tr('有对白的镜头保持清楚，只有环境声的压到音乐下面', 'Speech stays forward; ambience sits under the music'))),
      lane,
      h('small', { class: 'muted' }, note),
      segs.length ? h('div', { class: 'cutshots' }, segs.map((x) => h('div', { class: 'cutshot' },
        h('b', {}, String(x.n).padStart(2, '0')), h('small', {}, `${x.dur}s`),
        h('small', { class: x.exposure ? 'okt' : 'muted' }, tr(`亮度 ${x.exposure > 0 ? '+' : ''}${x.exposure || 0}`, `exp ${x.exposure || 0}`)),
        h('small', { class: 'muted' }, tr(`原声 ${x.gain > 0 ? '+' : ''}${x.gain || 0} dB`, `sound ${x.gain || 0} dB`))))) : null,
      tl?.segs ? h('div', { class: 'row' }, h('button', { class: 'chipbtn sm', onclick: () => guard(async () => { const f = await api['lab:exportProject'](p.id); if (f) projectToast(S, p.id, tr('已导出工程', 'Project exported')); }) }, icon('download', 13), tr('导出工程（Final Cut / DaVinci）', 'Export project (Final Cut / DaVinci)'))) : null);
  }

  // ---------- drawer: 资产 ----------
  function assetsTab(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const d = p.plan?.director || {};
    const shots = p.plan?.shots || [];
    const row = (title, n, act, items) => h('div', { class: 'agroup' }, h('div', { class: 'row' }, h('b', {}, title), h('small', { class: 'muted' }, n), h('div', { class: 'grow' }), act), items);
    const thumbs = (list) => h('div', { class: 'athumbs' }, list);
    const chars = (d.characters || []).map((c) => {
      const ref = p.assets.characters?.[c.id];
      return h('div', { class: 'acard' }, ref ? h('img', { src: ws(ref), alt: c.name }) : h('div', { class: 'ph' }, icon('people', 18)),
        h('div', { class: 'row' }, h('b', {}, c.name), p.locks?.characters?.[c.id] ? h('span', { class: 'tagdark' }, tr('锁定', 'Locked')) : null, h('div', { class: 'grow' }),
          c.asset ? h('small', { class: 'okt' }, tr('已在资产库', 'In assets')) : h('button', { class: 'chipbtn sm dark', onclick: () => guard(async () => { await api['lab:castToAsset'](p.id, { character: c.id }); projectToast(S, p.id, tr('已存进资产库', 'Saved')); renderLab(S, p.id); }) }, tr('存进资产库', 'Save'))));
    });
    const sets = (d.settings || []).map((x) => h('div', { class: 'acard' }, p.assets.settings?.[x.id] ? h('img', { src: ws(p.assets.settings[x.id]), alt: x.name }) : h('div', { class: 'ph' }, icon('frame', 18)),
      h('div', { class: 'row' }, h('b', {}, x.name), h('div', { class: 'grow' }), x.asset ? h('small', { class: 'okt' }, tr('已在资产库', 'In assets')) : h('button', { class: 'chipbtn sm', onclick: () => guard(async () => { await api['lab:settingToAsset'](p.id, { setting: x.id }); renderLab(S, p.id); }) }, tr('存进资产库', 'Save')))));
    const kfs = shots.filter((s) => p.assets.keyframes[s.n]).map((s) => h('button', { class: 'athumb', title: tr(`第 ${s.n} 镜`, `Shot ${s.n}`), onclick: () => { L.shot = shots.indexOf(s); renderLab(S, p.id); } }, h('img', { src: ws(p.assets.keyframes[s.n]), alt: '' }), h('i', {}, String(s.n).padStart(2, '0'))));
    const clips = shots.filter((s) => p.assets.clips[s.n]?.file).map((s) => h('button', { class: 'athumb', title: tr(`第 ${s.n} 镜`, `Shot ${s.n}`), onclick: () => { L.shot = shots.indexOf(s); renderLab(S, p.id); } }, p.assets.keyframes[s.n] ? h('img', { src: ws(p.assets.keyframes[s.n]), alt: '' }) : h('div', { class: 'ph' }), h('span', { class: 'pm' }, icon('play', 10)), h('i', {}, String(s.n).padStart(2, '0'))));
    return h('div', { class: 'assetstab' },
      row(tr('角色', 'Characters'), String((d.characters || []).length), h('button', { class: 'chipbtn sm', onclick: () => openAssetPicker(S, p) }, tr('从资产库选', 'From assets')), chars.length ? h('div', { class: 'agrid' }, chars) : h('p', { class: 'muted small' }, tr('还没有角色', 'No characters yet'))),
      sets.length ? row(tr('场景', 'Settings'), String(sets.length), null, h('div', { class: 'agrid' }, sets)) : null,
      row(tr('关键帧', 'Keyframes'), `${kfs.length}/${shots.length}`, null, kfs.length ? thumbs(kfs) : h('p', { class: 'muted small' }, '—')),
      row(tr('镜头', 'Clips'), `${clips.length}/${shots.length}`, null, clips.length ? thumbs(clips) : h('p', { class: 'muted small' }, '—')),
      row(tr('声音 · 成片', 'Sound · film'), [p.assets.bgm?.file ? 'BGM' : '', p.assets.final?.file ? tr('成片', 'film') : ''].filter(Boolean).join(' · ') || '—',
        h('button', { class: 'chipbtn sm', onclick: () => api['lab:reveal'](p.id) }, icon('folder', 12), tr('文件夹', 'Folder')),
        h('div', { class: 'row' },
          p.assets.bgm?.file ? h('audio', { src: ws(p.assets.bgm.file), controls: true, preload: 'none' }) : null,
          p.assets.final?.file ? h('button', { class: 'chipbtn sm dark', onclick: () => guard(async () => { if (await api['lab:export'](p.id)) projectToast(S, p.id, tr('已导出', 'Exported')); }) }, icon('download', 12), tr('导出成片', 'Export film')) : null)));
  }

  /** Library skills for this station; fetched once per recipe/plan state. */
  function recBlock(S, p, st) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const sig = `${p.id}|${st}|${(p.ingredients || []).map((i) => i.id).join(',')}|${p.updated}`;
    const box = h('div', { class: 'sprecs' });
    const filters = [['all', tr('全部', 'All')], ['配方同款', tr('配方同款', 'Like recipe')], ['我常用', tr('我常用', 'I use')], ['我的', tr('我的', 'Mine')], ['合你口味', tr('合口味', 'My taste')]];
    const draw = (data) => {
      if (!data) {
        S.put(box, h('div', { class: 'sprechead' }, h('b', {}, tr('推荐', 'Suggested'))), h('div', { class: 'recgrid' }, Array.from({ length: 5 }, () => h('div', { class: 'rec ghost shimmer' }))));
        return;
      }
      const f = L.recFilter[st] || 'all';
      const avail = filters.filter(([k]) => k === 'all' || data.items.some((x) => x.tags.includes(k)));
      const items = data.items.filter((x) => f === 'all' || x.tags.includes(f)).slice(0, 10);
      const added = new Set((L.project?.ingredients || []).map((i) => i.id));
      S.put(box,
        h('div', { class: 'sprechead' }, h('b', {}, tr('推荐给这一环', 'For this station')), h('div', { class: 'grow' }),
          avail.length > 1 ? avail.map(([k, label]) => h('button', { class: `fchip ${f === k ? 'on' : ''}`, 'aria-pressed': String(f === k), onclick: () => { L.recFilter[st] = k; draw(data); } }, label)) : null),
        items.length ? h('div', { class: 'recgrid' }, items.map((x) => h('div', { class: `rec ${added.has(x.id) ? 'in' : ''}`, title: x.blurb },
          h('div', { class: 'recpic' }, x.preview?.image ? h('img', { src: thumb(x.preview), alt: '', loading: 'lazy' }) : h('div', { class: 'ph' }, icon(st, 22)),
            h('span', { class: 'why' }, whyName(x.why)), x.preview?.video && window.sslabPreview?.canFull() ? h('span', { class: 'pm' }, icon('play', 10)) : null),
          h('div', { class: 'recrow' }, h('b', {}, x.title),
            added.has(x.id) ? h('span', { class: 'iconbtn sm okbtn', 'aria-label': tr('已加入', 'Added') }, icon('check', 14))
              : h('button', { class: 'iconbtn sm dark', 'aria-label': tr(`用在这一环：${x.title}`, `Use here: ${x.title}`), title: tr('用在这一环', 'Use here'), onclick: () => guard(async () => {
                L.project = await api['lab:addIngredient'](p.id, { id: x.id, role: data.role });
                if (['director', 'shots', 'camera', 'lighting', 'sound'].includes(st)) L.redoHint[st] = [L.redoHint[st], tr(`用上「${x.title}」`, `use "${x.title}"`)].filter(Boolean).join(tr('，', ', '));
                renderLab(S, p.id);
              }) }, icon('plus', 15)))))) : h('p', { class: 'muted small' }, tr('这一环暂时没有合适的', 'Nothing fits yet')));
    };
    const cached = L.recs[st];
    if (cached && cached.sig === sig) draw(cached.data);
    else {
      draw(cached?.data || null);
      api['lab:recommend'](p.id, { stage: st, limit: 20 }).then((data) => { L.recs[st] = { sig, data }; if (box.isConnected) draw(data); }).catch(() => S.put(box, null));
    }
    return box;
  }

  // ---------- filmstrip ----------
  function filmstrip(S, p) {
    const L = projectState(p.id);
    const { h } = S;
    if (!p.plan) {
      return h('div', { class: 'strip empty' }, Array.from({ length: 6 }, (_, i) => h('div', { class: `ghost ${L.busy.agent ? 'shimmer' : ''}` }, h('span', {}, String(i + 1).padStart(2, '0')))));
    }
    return h('div', { class: 'strip' }, p.plan.shots.map((s, idx) => {
      const clip = p.assets.clips[s.n];
      const kf = p.assets.keyframes[s.n];
      const qa = clip?.qa;
      const dot = clip?.status === 'running' ? 'run' : clip?.status === 'failed' ? 'bad' : clip?.file ? (qa && qa.score != null && qa.score <= 3 ? 'warn' : 'ok') : kf ? 'kf' : '';
      return h('button', { class: `shot ${L.shot === idx ? 'sel' : ''}`, onclick: () => { L.shot = L.shot === idx ? null : idx; renderLab(S, p.id); } },
        h('div', { class: 'thumb' },
          kf ? h('img', { src: ws(kf), alt: '' }) : h('div', { class: 'ph' }, icon('image', 20)),
          clip?.file ? h('span', { class: 'playmark' }, icon('play', 12)) : null,
          h('span', { class: 'tag' }, `${String(s.n).padStart(2, '0')} · ${s.seconds}s`),
          s.source?.footage ? h('span', { class: 'owntag', title: tr(`取自素材 ${s.source.footage} ${s.source.start}–${s.source.end}s`, `From footage ${s.source.footage} ${s.source.start}–${s.source.end}s`) }, icon('film', 11)) : null,
          dot ? h('span', { class: `sdot ${dot}`, title: qa?.issues?.join('；') || '' }) : null),
        h('div', { class: 'meta' },
          h('span', { title: s.camera }, icon('camera', 13), camWord(s.camera)),
          s.dialogue ? h('span', { class: 'talk', title: s.dialogue }, icon('talk', 13)) : null,
          s.sfx ? h('span', { class: 'fx', title: s.sfx }, icon('fx', 13)) : null,
          s.overlay || L.overlayDrafts[s.n] ? h('span', { class: `overlay-badge ${overlayStatus(L, s, clip).key}`, title: overlayStatus(L, s, clip).label }, icon('layers', 13), 'Remotion') : null));
    }));
  }

  const OVERLAY_FIELDS = ['brief', 'text', 'placement', 'start', 'end', 'style', 'animation'];
  const sameOverlay = (a, b) => !!a && !!b && OVERLAY_FIELDS.every(k => a[k] === b[k]);
  function overlayStatus(L, s, clip) {
    if (L.overlayDrafts[s.n]) return { key: 'draft', label: tr('未保存', 'Unsaved') };
    if (L.running && L.job?.items?.[`clip:${s.n}`]?.status === 'running') return { key: 'running', label: tr('生成中', 'Generating') };
    if (sameOverlay(s.overlay, clip?.overlayError?.spec)) return { key: 'failed', label: tr('失败，可重试', 'Failed, retry'), error: clip.overlayError.message };
    if (sameOverlay(s.overlay, clip?.overlay?.spec) && !clip.stale) return { key: 'done', label: tr('已合成', 'Composited') };
    return { key: 'pending', label: tr('待生成', 'Not generated') };
  }

  function overlayEditor(S, p, s, clip) {
    const { h, api, guard } = S;
    const L = projectState(p.id);
    const initial = L.overlayDrafts[s.n] || s.overlay;
    const locked = L.running || !!L.busy.overlay;
    if (!initial) return h('button', { class: 'chipbtn overlay-add', disabled: locked, onclick: () => {
      L.overlayDrafts[s.n] = { brief: '', text: '', placement: 'auto', start: 0, end: s.seconds, style: '', animation: '' };
      renderLab(S, p.id);
    } }, icon('plus', 14), tr('添加 Remotion 图层', 'Add Remotion layer'));
    const draft = { ...initial };
    const status = overlayStatus(L, s, clip);
    const form = h('form', { class: 'overlay-editor', 'aria-label': tr('Remotion 图层', 'Remotion layer') });
    const controls = h('fieldset', { disabled: locked });
    const markDraft = () => {
      L.overlayDrafts[s.n] = { ...draft };
      const badge = form.querySelector('.overlay-status');
      if (badge) { badge.className = 'overlay-status draft'; badge.textContent = tr('未保存', 'Unsaved'); }
    };
    const input = (k, label, placeholder, rows = 2) => {
      const el = h('textarea', { rows, 'aria-label': label, placeholder, maxlength: k === 'brief' ? 4000 : 2000 });
      el.value = draft[k];
      el.addEventListener('input', () => { draft[k] = el.value; markDraft(); });
      return h('label', {}, h('span', {}, label), el);
    };
    const placement = h('select', { 'aria-label': tr('图层位置', 'Layer placement') }, [
      ['auto', '自动避让', 'Auto'], ['top-left', '左上', 'Top left'], ['top-center', '顶部居中', 'Top center'], ['top-right', '右上', 'Top right'],
      ['center-left', '左侧居中', 'Center left'], ['center', '画面中心', 'Center'], ['center-right', '右侧居中', 'Center right'],
      ['bottom-left', '左下', 'Bottom left'], ['bottom-center', '底部居中', 'Bottom center'], ['bottom-right', '右下', 'Bottom right'],
    ].map(([value, zh, en]) => h('option', { value }, tr(zh, en))));
    placement.value = draft.placement;
    placement.addEventListener('change', () => { draft.placement = placement.value; markDraft(); });
    const time = (k, label) => {
      const el = h('input', { type: 'number', min: 0, max: s.seconds, step: 'any', required: true, 'aria-label': label });
      el.value = draft[k];
      el.addEventListener('input', () => { draft[k] = Number(el.value); markDraft(); });
      return h('label', {}, h('span', {}, label), el);
    };
    const save = async () => {
      L.project = await api['lab:update'](p.id, { shot: { n: s.n, fields: { overlay: { ...draft } } } });
      delete L.overlayDrafts[s.n];
      L.overlayCompare[s.n] = 'composite';
    };
    const submit = generate => guard(async () => {
      if (L.running || L.busy.overlay || !form.reportValidity()) return;
      L.busy.overlay = true;
      controls.disabled = true;
      try {
        await save();
        if (generate && visible(S, p.id)) {
          const e = await api['lab:estimate'](p.id, { what: 'clips', shots: [s.n] });
          if (visible(S, p.id) && confirm(`${tr('生成这一镜的图层', 'Generate this overlay')}? ${est(e)}`)) await api['lab:generate'](p.id, { what: 'clips', shots: [s.n] });
        }
      } finally { L.busy.overlay = false; await renderLab(S, p.id); }
    });
    form.addEventListener('submit', e => { e.preventDefault(); submit(false); });
    S.put(controls,
      h('legend', {}, icon('layers', 15), 'Remotion', h('span', { class: `overlay-status ${status.key}`, role: 'status' }, status.label)),
      h('p', { class: 'muted' }, tr('在底片上附加透明动画，保留原画面与声音。使用项目中同一个 Remotion agent。', 'Adds transparent animation over the base and keeps its sound. Uses the existing project Remotion agent.')),
      input('brief', tr('动画内容', 'Animation brief'), tr('想强调什么、添加哪些图形', 'What to emphasize and which graphics to add')),
      input('text', tr('显示文字', 'On-screen text'), tr('准确文案；纯图形可留空', 'Exact wording; leave blank for graphics only'), 1),
      h('div', { class: 'overlay-grid' }, h('label', {}, h('span', {}, tr('图层位置', 'Layer placement')), placement), time('start', tr('开始（秒）', 'Start (seconds)')), time('end', tr('结束（秒）', 'End (seconds)'))),
      h('small', { class: 'muted' }, tr(`时间相对本镜头，范围 0–${s.seconds} 秒。`, `Times are relative to this shot, from 0 to ${s.seconds} seconds.`)),
      input('style', tr('视觉风格', 'Visual style'), tr('配色、字体与需要避让的区域；可留空', 'Colors, typography and areas to keep clear; optional'), 1),
      input('animation', tr('动效要求', 'Motion direction'), tr('入场、运动与退场；可交给动画 agent', 'Entrance, motion and exit; optional'), 1),
      status.error ? h('p', { class: 'overlay-error', role: 'alert' }, status.error) : null,
      h('div', { class: 'row' },
        h('button', { class: 'chipbtn', type: 'submit' }, tr('保存需求', 'Save brief')),
        h('button', { class: 'chipbtn dark', type: 'button', onclick: () => submit(true) }, icon('play', 14), tr(clip?.overlay ? '更新图层' : '生成图层', clip?.overlay ? 'Update layer' : 'Generate layer')),
        h('div', { class: 'grow' }),
        h('button', { class: 'chipbtn', type: 'button', onclick: () => guard(async () => {
          if (s.overlay) await api['lab:update'](p.id, { shot: { n: s.n, fields: { overlay: null } } });
          delete L.overlayDrafts[s.n];
          delete L.overlayCompare[s.n];
          await renderLab(S, p.id);
        }) }, tr(s.overlay ? '移除图层' : '取消', s.overlay ? 'Remove layer' : 'Cancel'))));
    form.append(controls);
    return form;
  }

  function shotPanel(S, p) {
    const L = projectState(p.id);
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
    const gen = (what) => guard(async () => {
      const request = { what, shots: [s.n] };
      if (what === 'regenerateClip') {
        const cost = await api['lab:estimate'](p.id, request);
        if (!visible(S, p.id) || !confirm(`${tr('重新生成这一镜？成功后才替换原视频。', 'Regenerate this shot? The original stays until the new video is ready.')} ${est(cost)}`)) return;
      }
      await api['lab:generate'](p.id, request);
      renderLab(S, p.id);
    });
    const removeClip = scope => guard(async () => {
      if (!confirm(scope === 'frame-and-video' ? tr('移除这一镜的关键帧和视频？保留角色、场景参考图和图层需求，当前成片需重新剪辑。不删除磁盘文件。', 'Remove this shot’s keyframe and video? Cast and setting references, the layer brief and files stay. The film will need a new edit.') : tr('从本镜移除视频？保留关键帧和图层需求，当前成片需重新剪辑。不删除磁盘文件。', 'Remove this video from the shot? The keyframe, layer brief and files stay. The film will need a new edit.'))) return;
      await api['lab:removeClip'](p.id, s.n, scope);
      delete L.overlayCompare[s.n];
      await renderLab(S, p.id);
    });
    const basePreview = L.overlayCompare[s.n] === 'base' && clip?.base?.file;
    const preview = basePreview ? clip.base.file : clip?.file;
    const compare = clip?.base?.file ? h('div', { class: 'row overlay-compare', role: 'group', 'aria-label': tr('预览对比', 'Preview comparison') },
      [['composite', '合成结果', 'Composite'], ['base', '原片', 'Original']].map(([value, zh, en]) => h('button', { class: `chipbtn ${!!basePreview === (value === 'base') ? 'dark' : ''}`, 'aria-pressed': String(!!basePreview === (value === 'base')), onclick: () => { L.overlayCompare[s.n] = value; renderLab(S, p.id); } }, tr(zh, en)))) : null;
    return h('div', { class: 'shotpanel' },
      h('div', { class: 'media' },
        preview ? h('video', { src: ws(preview), poster: kf ? ws(kf) : null, controls: true, 'aria-label': basePreview ? tr('原片', 'Original') : tr('分镜预览', 'Shot preview') }) : kf ? h('img', { src: ws(kf), alt: '' }) : h('div', { class: 'ph' }, icon('image', 28)),
        compare,
        clip?.qa && clip.qa.score != null ? h('div', { class: `qa ${clip.qa.score <= 3 ? 'low' : ''}` }, h('b', {}, `${clip.qa.score}/5`), (clip.qa.issues || []).slice(0, 2).map((x) => h('span', {}, x))) : null),
      h('div', { class: 'fields' },
        h('details', { class: 'base-details', open: !s.overlay && !L.overlayDrafts[s.n] },
          h('summary', {}, icon('film', 14), tr('底片需求', 'Base shot details')),
          sourceRow(S, p, s),
          p.importedScript && s.first_frame ? h('small', {}, tr('首帧画面：', 'Opening frame: '), s.first_frame) : null,
          p.importedScript && s.sound_direction ? h('small', {}, tr('对白与声音：', 'Dialogue and sound: '), s.sound_direction) : null,
          field('what', 'image', 3), field('camera', 'camera'), field('lighting', 'lighting'),
          field('dialogue', 'talk', 1), field('sfx', 'fx', 1), field('music_cue', 'music', 1)),
        overlayEditor(S, p, s, clip),
        h('div', { class: 'row' },
          s.executor === 'remotion' && !s.source?.footage ? h('small', { class: 'muted' }, 'Remotion') : h('button', { class: 'chipbtn', disabled: L.running, onclick: () => gen('keyframes') }, icon('image', 14), tr('关键帧', 'Keyframe')),
          h('button', { class: 'chipbtn dark', disabled: L.running, onclick: () => gen(clip?.file ? 'regenerateClip' : 'clips') }, icon(clip?.file ? 'redo' : 'play', 14), clip?.file ? tr('重新生成视频', 'Regenerate video') : tr('生成视频', 'Generate video')),
          clip?.file ? h('button', { class: 'chipbtn', disabled: L.running, onclick: () => removeClip('video') }, tr('仅移除视频', 'Remove video only')) : null,
          kf ? h('button', { class: 'chipbtn', disabled: L.running, onclick: () => removeClip('frame-and-video') }, tr('移除关键帧及视频', 'Remove keyframe and video')) : null,
          h('div', { class: 'grow' }),
          h('button', { class: 'iconbtn', 'aria-label': tr('收起', 'Close'), onclick: () => { L.shot = null; renderLab(S, p.id); } }, icon('x', 16)))));
  }

  // ---------- film ----------
  function filmCard(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    if (!p.plan) return null;
    const fin = p.assets.final;
    const tl = fin?.timeline;
    const lane = (ic, spans, cls) => h('div', { class: 'lane2' }, h('span', { class: 'lico' }, icon(ic, 14)),
      h('div', { class: 'bar' }, tl ? (spans || []).map((x) => h('span', { class: cls, style: `left:${(x.start / tl.total) * 100}%;width:${((x.end - x.start) / tl.total) * 100}%` })) : null));
    const make = () => guard(async () => {
      const e = await api['lab:estimate'](p.id, { what: 'all' });
      if (!visible(S, p.id)) return;
      if ((e.images || e.videoSeconds || e.motionShots) && !confirm(`${tr('将生成', 'Will generate')} ${est(e)}`)) return;
      await api['lab:generate'](p.id, { what: 'all' });
      projectToast(S, p.id, tr('开始出片', 'Making the film'));
      renderLab(S, p.id);
    });
    const firstKf = p.assets.keyframes[p.plan.shots[0]?.n];
    return h('div', { class: `filmcard ${fin?.file ? '' : 'nofilm'}` },
      h('div', { class: 'player' }, fin?.file ? h('video', { src: ws(fin.file), poster: firstKf ? ws(firstKf) : null, controls: true })
        : h('div', { class: 'ph' }, firstKf ? h('img', { src: ws(firstKf), alt: '' }) : null, h('span', { class: 'pmark' }, icon('film', 30)))),
      h('div', { class: 'side' },
        tl ? [lane('film', tl.shots, 'v'), lane('talk', tl.dialogue, 'd'), lane('fx', tl.sfx, 'f'), lane('music', tl.bgm, 'b')] : null,
        h('div', { class: 'row' },
          L.running
            ? h('button', { class: 'chipbtn', onclick: () => guard(async () => { await api['lab:stop'](p.id); renderLab(S, p.id); }) }, icon('stop', 14), tr('停', 'Stop'))
            : h('button', { class: 'chipbtn dark big', onclick: make }, icon('generate', 16), tr('出片', 'Make film')),
          fin?.file ? h('button', { class: 'iconbtn', 'aria-label': tr('导出', 'Export'), title: tr('导出', 'Export'), onclick: () => guard(async () => { if (await api['lab:export'](p.id)) projectToast(S, p.id, tr('已导出', 'Exported')); }) }, icon('download', 17)) : null,
          h('button', { class: 'iconbtn', 'aria-label': tr('打开文件夹', 'Show folder'), title: tr('打开文件夹', 'Show folder'), onclick: () => api['lab:reveal'](p.id) }, icon('folder', 17)))));
  }

  // ---------- guide bot ----------
  async function sendChat(S, id, text, choice) {
    const L = projectState(id);
    const request = Symbol();
    L.busy.agent = request;
    L.busySince = Date.now();
    L.trace = [];
    L.live = null;
    if (L.project) { L.project.chat.push({ role: 'user', text: choice || text }); renderLab(S, id).catch(() => {}); }
    try { await S.api['lab:chat'](id, { text, choice }); } catch (e) { projectToast(S, id, e.message, 'err'); }
    if (L.busy.agent !== request) return;
    L.busy.agent = false;
    renderLab(S, id);
  }

  /** The next step, judged from the project's state: what the folded bot says, with up to three actions. */
  function guide(S, p) {
    const L = projectState(p.id);
    const { api, guard } = S;
    const run = (what, shots) => () => guard(async () => { await api['lab:generate'](p.id, { what, shots }); renderLab(S, p.id); });
    const last = [...(p.chat || [])].reverse().find((m) => m.role === 'agent');
    const isLast = last && last === p.chat[p.chat.length - 1];
    const stop = { label: tr('停止', 'Stop'), ic: 'stop', fn: () => S.api['lab:cancel'](p.id) };
    if (L.busy.agent || Object.values(L.busy).some(Boolean)) return { say: liveLine(L), typing: !L.live?.chars, mood: 'think', acts: [stop, { label: tr('看过程', 'Details'), ic: 'talk', fn: () => { L.chatOpen = true; L.tab = 'chat'; renderLab(S, p.id); } }] };
    if (L.running) return { say: jobLine(L), mood: 'think', acts: [{ label: tr('停止', 'Stop'), ic: 'stop', fn: () => S.api['lab:stop'](p.id) }, { label: tr('看过程', 'Details'), ic: 'talk', fn: () => { L.chatOpen = true; L.tab = 'chat'; renderLab(S, p.id); } }] };
    if (isLast && last.ask) return { mood: 'talk', say: last.ask.question, acts: last.ask.options.map((o) => ({ label: o.label, title: o.why, ic: 'check', fn: () => sendChat(S, p.id, o.label, o.label) })) };
    if (isLast && last.proposals?.length) return { mood: 'talk', say: last.text, acts: last.proposals.slice(0, 2).map((pr, i) => ({ label: pr.label.length > 12 ? pr.label.slice(0, 12) + '…' : pr.label, title: `${pr.label} · ${est(pr.estimate)}`, ic: pr.what === 'keyframes' ? 'image' : pr.what === 'edit' ? 'edit' : 'play', dark: i === 0, fn: run(pr.what, pr.shots) })) };
    if (!p.ingredients?.length && !p.plan) return { say: tr('挑 1–3 个参考？', 'Pick 1–3 references?'), acts: [{ label: tr('去挑', 'Pick'), ic: 'plus', dark: true, fn: () => openPicker(S, p) }, { label: tr('直接排', 'Just plan'), ic: 'director', fn: () => sendChat(S, p.id, tr('开始规划', 'Start planning')) }] };
    if (!p.plan) return { say: tr('我来排分镜？', 'Shall I plan the shots?'), acts: [{ label: tr('开始', 'Start'), ic: 'director', dark: true, fn: () => sendChat(S, p.id, tr('开始规划', 'Start planning')) }] };
    const shots = p.plan.shots;
    const noKf = shots.filter((s) => !p.assets.keyframes[s.n]).map((s) => s.n);
    const noClip = shots.filter((s) => !p.assets.clips[s.n]?.file).map((s) => s.n);
    const weak = shots.filter((s) => p.assets.clips[s.n]?.qa?.score != null && p.assets.clips[s.n].qa.score <= 3).map((s) => s.n);
    if (noKf.length === shots.length) return { say: tr('先看看关键帧？', 'Keyframes first?'), acts: [{ label: tr('出关键帧', 'Keyframes'), ic: 'image', dark: true, fn: run('keyframes') }, { label: tr('直接出片', 'Make film'), ic: 'generate', fn: run('all') }] };
    if (noClip.length) return { say: tr(`还差 ${noClip.length} 镜`, `${noClip.length} shots to go`), acts: [{ label: tr('生成镜头', 'Make clips'), ic: 'play', dark: true, fn: run('clips') }, { label: tr('出片', 'Make film'), ic: 'generate', fn: run('all') }] };
    if (weak.length && !p.assets.final?.file) return { say: tr(`第 ${weak.join('、')} 镜不太对`, `Shots ${weak.join(', ')} look off`), acts: [{ label: tr('怎么改', 'How to fix'), ic: 'talk', dark: true, fn: () => { L.chatOpen = true; sendChat(S, p.id, tr(`第 ${weak.join('、')} 镜质检分低，怎么改？`, `Shots ${weak.join(', ')} scored low; how to fix?`)); } }, { label: tr('先合成', 'Cut anyway'), ic: 'edit', fn: run('all') }] };
    if (!p.assets.final?.file) return { say: tr('镜头齐了，合成？', 'All shots ready. Cut?'), acts: [{ label: tr('合成', 'Cut'), ic: 'edit', dark: true, fn: run('all') }] };
    return { mood: 'done', say: tr('成片好了', 'Your film is ready'), acts: [{ label: tr('播放', 'Play'), ic: 'play', dark: true, fn: () => { const v = document.querySelector('.filmcard video'); if (v) { v.scrollIntoView({ behavior: 'smooth' }); v.play(); } } }, { label: tr('分支', 'Branch'), ic: 'branch', fn: () => guard(() => forkProject(S, p.id)) }] };
  }

  /** One line for what the director is doing now (folded bubble, header). */
  function liveLine(L) {
    const r = L.trace.find((x) => x.status === 'running');
    const lv = L.live;
    const base = r ? `${stepName(r.step)}${r.detail ? '：' + r.detail : ''}` : tr('想一想', 'Thinking');
    if (lv?.stalled) return tr(`${base} · ${secs(lv.waitMs)} 没有新内容，可能卡住了`, `${base} · nothing new for ${secs(lv.waitMs)}`);
    if (lv?.text) return lv.text;
    if (lv?.thinking) return tr(`思考：${lv.thinking}`, `Thinking: ${lv.thinking}`);
    if (lv && !lv.chars) return tr(`${base} · 等模型开口 ${secs(lv.ms)}`, `${base} · waiting for the model ${secs(lv.ms)}`);
    return base;
  }
  const ITEM = (k) => {
    const [kind, n] = String(k).split(':');
    return { ref: tr(`参考图 ${n}`, `Reference ${n}`), kf: tr(`关键帧 ${n}`, `Keyframe ${n}`), clip: tr(`第 ${n} 镜`, `Shot ${n}`), qa: tr(`质检 ${n}`, `QA ${n}`) }[kind] || (k === 'bgm' ? 'BGM' : k === 'edit' ? tr('剪辑合成', 'Cut') : k === 'ffmpeg' ? tr('下载 ffmpeg', 'Get ffmpeg') : k);
  };
  const NOTE = (n) => ({ queued: tr('排队中', 'queued'), pending: tr('排队中', 'queued'), submitted: tr('已提交', 'submitted'), running: tr('生成中', 'rendering'), processing: tr('生成中', 'rendering'), in_progress: tr('生成中', 'rendering'), succeeded: tr('下载中', 'downloading'), downloading: tr('第一次用，下载中', 'first use, downloading') }[n] || n || '');
  function jobLine(L) {
    const items = Object.entries(L.job?.items || {});
    const run = items.filter(([, x]) => x.status === 'running');
    const done = items.filter(([, x]) => x.status === 'done').length;
    const bad = items.filter(([, x]) => x.status === 'failed').length;
    const cur = run.slice(0, 2).map(([k, x]) => `${ITEM(k)}${x.note ? ' ' + NOTE(x.note) : ''}`).join('、');
    const head = L.running ? tr('生成中', 'Making') : tr('这轮生成', 'Last run');
    return tr(`${head} · 完成 ${done}${bad ? ` · 失败 ${bad}` : ''}${cur ? ` · ${cur}` : ''}`, `${head} · ${done} done${bad ? ` · ${bad} failed` : ''}${cur ? ` · ${cur}` : ''}`);
  }

  /** The live box under the trace: latest thinking, the reply as it is written, counters, stop. */
  function liveBox(S, L) {
    const { h, api } = S;
    const lv = L.live;
    const kids = [];
    if (lv?.thinking) kids.push(h('div', { class: 'lthink' }, icon('fx', 12), h('span', {}, lv.thinking)));
    if (lv?.kind === 'agent' && lv.text) kids.push(h('p', { class: 'atext typing-on' }, lv.text));
    const meta = !lv ? tr('连接模型…', 'Connecting…')
      : lv.stalled ? tr(`${secs(lv.waitMs)} 没有新内容，可能卡住了：可以停止后重试`, `Nothing new for ${secs(lv.waitMs)}; it may be stuck. Stop and retry?`)
      : lv.chars ? tr(`已收到 ${lv.chars >= 1000 ? (lv.chars / 1000).toFixed(1) + 'k' : lv.chars} 字 · ${secs(lv.ms)}`, `${lv.chars} chars · ${secs(lv.ms)}`)
      : tr(`等模型开口 · ${secs(lv.ms)}`, `Waiting for the model · ${secs(lv.ms)}`);
    kids.push(h('div', { class: `lmeta ${lv?.stalled ? 'stall' : ''}` }, h('span', { class: 'grow' }, meta),
      h('button', { class: 'chipbtn sm', onclick: () => api['lab:cancel'](L.id) }, icon('stop', 12), tr('停止', 'Stop'))));
    return h('div', { class: 'livebox' }, kids);
  }

  /** Generation in progress: one row per item with its state, elapsed time and any error. */
  function jobCard(S, p) {
    const L = projectState(p.id);
    const { h, api } = S;
    const items = Object.entries(L.job?.items || {});
    return h('div', { class: 'jobcard' },
      h('div', { class: 'jhead' }, icon('generate', 14), h('b', { class: 'grow' }, jobLine(L)),
        L.running ? h('button', { class: 'chipbtn sm', onclick: () => api['lab:stop'](p.id) }, icon('stop', 12), tr('停止', 'Stop')) : null),
      items.length ? h('div', { class: 'trace' }, items.map(([k, x]) => h('div', { class: `tr ${x.status}` },
        h('span', { class: 'tdot' }, x.status === 'done' ? icon('check', 11) : x.status === 'failed' ? icon('x', 11) : null),
        h('b', {}, ITEM(k)),
        h('span', { class: 'tdet', title: x.error || '' }, x.status === 'failed' ? (x.error || tr('失败', 'failed')) : x.status === 'running' ? NOTE(x.note) || tr('进行中', 'working') : tr('好了', 'done')),
        h('small', { class: x.status === 'running' ? 'ttick' : '', 'data-t0': x.t0 }, x.status === 'running' ? secs(Date.now() - x.t0) : secs((x.t1 || x.t0) - x.t0))))) : h('p', { class: 'muted small' }, tr('准备中…', 'Starting…')));
  }

  const STEP = { read: ['读配方', 'Recipe'], memory: ['我的偏好', 'My taste'], think: ['理解', 'Thinking'], director: ['导演', 'Director'], cast: ['角色', 'Cast'], search: ['联网搜索', 'Web search'], answer: ['回答', 'Answering'], shots: ['分镜', 'Shots'], camera: ['运镜', 'Camera'], lighting: ['光效', 'Light'], sound: ['声音', 'Sound'] };
  const stepName = (k) => tr(...(STEP[k] || [k, k]));
  const secs = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}m${Math.round((ms % 60000) / 1000)}s` : `${Math.max(0, Math.round(ms / 1000))}s`);

  /** The director's steps for one turn: done ✓, running (live timer), failed ✕. */
  function traceRows(S, rows, live) {
    const { h } = S;
    return h('div', { class: 'trace' }, rows.map((r) => h('div', { class: `tr ${r.status}` },
      h('span', { class: 'tdot' }, r.status === 'done' ? icon('check', 11) : r.status === 'failed' ? icon('x', 11) : null),
      h('b', {}, stepName(r.step)),
      h('span', { class: 'tdet', title: r.detail || '' }, r.detail || (r.status === 'running' ? '…' : '')),
      h('small', { class: live && r.status === 'running' ? 'ttick' : '', 'data-t0': r.t0 || '' }, r.status === 'running' ? (live && r.t0 ? secs(Date.now() - r.t0) : '') : secs(r.ms || 0)))));
  }

  function planCard(S, p, full) {
    const L = projectState(p.id);
    const { h } = S;
    const d = p.plan.director;
    const shots = p.plan.shots;
    const tot = Math.round(shots.reduce((a, s) => a + (+s.seconds || 0), 0));
    const acts = d.acts || [];
    return h('div', { class: `plancard ${full ? 'full' : ''}` },
      h('div', { class: 'pchead' }, h('b', {}, d.title ? `《${d.title}》` : tr('规划', 'Plan')), h('small', {}, [`${tot}s`, `${shots.length} ${tr('镜', 'shots')}`, d.music?.bpm ? `${d.music.bpm} BPM` : ''].filter(Boolean).join(' · '))),
      d.logline ? h('p', { class: 'logline' }, d.logline) : null,
      acts.length ? h('div', { class: 'acts' }, acts.map((a, i) => h('span', { class: `act a${i % 4}`, style: `flex:${Math.max(1, a.seconds || 1)}`, title: a.purpose || '' }, `${a.name} ${Math.round(a.seconds || 0)}s`))) : null,
      h('div', { class: 'pcfacts' },
        d.mood_curve ? h('span', { title: tr('情绪曲线', 'Mood') }, icon('fx', 13), d.mood_curve) : null,
        full && (d.base_style || d.style_anchor) ? h('span', { title: tr('底片风格', 'Base look') }, icon('image', 13), d.base_style || d.style_anchor) : null,
        full && d.motion_style ? h('span', { title: tr('动画风格', 'Motion style') }, icon('layers', 13), d.motion_style) : null,
        full && d.music?.brief ? h('span', { title: 'BGM' }, icon('music', 13), d.music.brief) : null),
      (d.characters || []).length || (d.settings || []).length ? h('div', { class: 'cast' },
        (d.characters || []).map((c) => h('span', { class: 'who', title: `${c.name}：${c.look}` }, h('i', {}, String(c.name || '?').slice(0, 1)), full ? c.name : null)),
        (d.settings || []).map((x) => h('span', { class: 'where', title: `${x.name}：${x.look}` }, icon('frame', 12), full ? x.name : null))) : null,
      (p.ingredients || []).length ? h('div', { class: 'contrib' }, (p.ingredients || []).slice(0, 4).map((i) => h('span', { title: i.title },
        i.preview?.image ? h('img', { src: thumb(i.preview), alt: '' }) : h('span', { class: 'phs' }), tr(`借${i.role}`, `borrows ${roleName(i.role)}`)))) : null,
      d.notes ? h('details', { class: 'notes', open: !!full }, h('summary', {}, tr('配方怎么用的', 'How the recipe is used')), h('p', {}, d.notes)) : null,
      full ? h('div', { class: 'shotlist' }, shots.map((s, i) => h('button', { class: 'srow', onclick: () => { L.shot = i; renderLab(S, p.id); } },
        h('i', {}, String(s.n).padStart(2, '0')), h('span', { class: 'mono' }, `${s.seconds}s`), h('span', {}, s.shot_size || ''), h('span', { class: 'grow', title: s.what }, s.what),
        h('span', { class: 'cw' }, camWord(s.camera)), s.dialogue ? icon('talk', 12) : null, s.sfx ? icon('fx', 12) : null))) : null);
  }

  function agentMsg(S, p, m, { latest, last, planned }) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const run = (what, shots) => () => guard(async () => { await api['lab:generate'](p.id, { what, shots }); renderLab(S, p.id); });
    const rows = m.trace || [];
    const total = rows.reduce((a, r) => a + (r.ms || 0), 0);
    return h('div', { class: `amsg ${m.error ? 'err' : ''}` },
      rows.length ? (latest ? traceRows(S, rows) : h('details', { class: 'tfold' }, h('summary', {}, icon('check', 11), tr(`${rows.length} 步 · ${secs(total)}`, `${rows.length} steps · ${secs(total)}`)), traceRows(S, rows))) : null,
      m.text ? h('p', { class: 'atext' }, m.text) : null,
      m.sources?.length ? h('div', { class: 'srcs' }, h('small', { class: 'muted' }, icon('search', 11), tr(`搜了：${(m.searched || []).join('；')}`, `Searched: ${(m.searched || []).join('; ')}`)),
        h('div', { class: 'srclist' }, m.sources.map((x, i) => h('a', { href: x.url, title: x.url }, `${i + 1}. ${x.title}`)))) : null,
      (m.done?.length || m.learned?.length) ? h('div', { class: 'chips' },
        (m.done || []).map((x) => h('span', { class: 'c ok' }, icon('check', 11), x)),
        (m.learned || []).map((l) => h('span', { class: `c ${l.state === '待定' ? 'maybe' : l.state === '已作废' ? 'gone' : 'keep'}`, title: tr('记进需求账本', 'Kept in the ledger') }, l.state === '待定' ? '?' : l.state === '已作废' ? '✕' : '+', ' ', l.text))) : null,
      planned && p.plan ? planCard(S, p, false) : null,
      last && m.ask ? h('div', { class: 'askcard' }, h('b', {}, m.ask.question), h('div', { class: 'opts' }, m.ask.options.map((o) => h('button', { class: 'opt', onclick: () => sendChat(S, p.id, o.label, o.label) }, h('b', {}, o.label), o.why ? h('small', {}, o.why) : null)))) : null,
      last && m.proposals?.length ? h('div', { class: 'props' }, m.proposals.slice(0, 3).map((pr, i) => h('button', { class: `chipbtn ${i === 0 ? 'dark' : ''}`, disabled: L.running, title: pr.label, onclick: run(pr.what, pr.shots) },
        icon(pr.what === 'keyframes' ? 'image' : pr.what === 'edit' ? 'edit' : pr.what === 'bgm' ? 'music' : 'play', 14), pr.label, est(pr.estimate) ? h('small', {}, est(pr.estimate)) : null))) : null);
  }

  function chatTab(S, p) {
    const L = projectState(p.id);
    const { h } = S;
    const chat = (p.chat || []).slice(-24);
    const agentIdx = chat.map((m, i) => (m.role === 'agent' ? i : -1)).filter((i) => i >= 0);
    const lastAgent = agentIdx[agentIdx.length - 1];
    const lastPlanned = [...agentIdx].reverse().find((i) => chat[i].planned);
    const body = chat.map((m, i) => (m.role === 'user'
      ? h('div', { class: 'umsg' }, m.text)
      : agentMsg(S, p, m, { latest: i === lastAgent, last: i === chat.length - 1, planned: i === lastPlanned })));
    if (L.busy.agent || Object.values(L.busy).some(Boolean)) body.push(h('div', { class: 'amsg live' }, L.trace.length ? traceRows(S, L.trace, true) : null, liveBox(S, L)));
    if (L.running || (L.job && Date.now() - (L.job.t1 || Date.now()) < 8000)) body.push(jobCard(S, p));
    if (!body.length) body.push(h('div', { class: 'bpempty' }, h('span', { class: 'botmini', html: botSvg('idle', 40) }), h('p', {}, tr('说想拍的，我来排导演、分镜、运镜、光和声音', 'Say what to make; I plan direction, shots, camera, light and sound'))));
    return body;
  }

  function memTab(S, p) {
    const { h, api, guard } = S;
    const ledger = (p.ledger || []);
    const box = h('div', { class: 'memtab' },
      h('small', { class: 'mlabel' }, tr('这个实验', 'This experiment')),
      ledger.length ? ledger.map((l) => h('div', { class: `lrow ${l.state === '待定' ? 'maybe' : l.state === '已作废' ? 'gone' : 'keep'}` }, h('i'), h('span', {}, l.text))) : h('p', { class: 'muted small' }, tr('还没有', 'Nothing yet')),
      h('small', { class: 'mlabel' }, tr('我的导演 · 跨实验', 'My director · across experiments')));
    const pbox = h('div', { class: 'pbrief' }, h('div', { class: 'typing3' }, h('i'), h('i'), h('i')));
    box.append(pbox, h('button', { class: 'chipbtn', onclick: () => window.openPersona(S) }, icon('lib', 14), tr('打开我的导演', 'Open my director')));
    api['persona:get']().then((v) => {
      S.put(pbox,
        h('label', { class: 'ptoggle' }, h('span', {}, tr('越用越懂我', 'Learn from me')), (() => { const c = h('input', { type: 'checkbox' }); c.checked = v.enabled; c.addEventListener('change', () => guard(async () => { await api['persona:set']({ enabled: c.checked }); })); return c; })()),
        v.taste.length ? h('div', { class: 'chips' }, v.taste.slice(0, 8).map((x) => h('span', { class: `c taste s${Math.ceil(x.strength * 3)}`, title: `×${x.n}` }, x.text))) : h('p', { class: 'muted small' }, tr('还在观察你的习惯', 'Still learning your habits')),
        v.lessons.length ? h('div', { class: 'lessons' }, v.lessons.slice(0, 3).map((x) => h('div', {}, icon('fx', 12), x.text))) : null);
    }).catch(() => S.put(pbox, null));
    return box;
  }

  function botPanel(S, p) {
    const L = projectState(p.id);
    const { h } = S;
    const g = guide(S, p);
    const busy = L.busy.agent || Object.values(L.busy).some(Boolean);
    const runRow = L.trace.find((x) => x.status === 'running');
    const tab = L.tab || 'chat';
    const input = h('input', { placeholder: tr('例如：第 3 镜换推镜', 'e.g. make shot 3 a push-in'), 'aria-label': tr('给导演', 'To the director') });
    input.value = L.draft || '';
    input.addEventListener('input', () => { L.draft = input.value; });
    const send = () => { const t = input.value.trim(); if (!t || L.busy.agent) return; input.value = ''; L.draft = ''; L.tab = 'chat'; sendChat(S, p.id, t); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } });
    const tabs = [['chat', 'talk', tr('对话', 'Chat')], ['plan', 'film', tr('计划', 'Plan')], ['assets', 'layers', tr('资产', 'Assets')], ['mem', 'mem', tr('记住的', 'Memory')]];
    const body = h('div', { class: 'bpbody', role: 'tabpanel' },
      tab === 'chat' ? chatTab(S, p) : tab === 'plan' ? (p.plan ? planCard(S, p, true) : h('p', { class: 'muted small' }, tr('还没有规划', 'No plan yet'))) : tab === 'assets' ? assetsTab(S, p) : memTab(S, p));
    const panel = h('aside', { class: 'botpanel', 'aria-label': tr('导演', 'Director') },
      h('header', { class: 'bphead' },
        h('span', { class: `botface sm ${g.mood || 'idle'}`, html: botSvg(busy ? 'think' : g.mood) }),
        h('div', { class: 'bpwho' }, h('b', {}, tr('导演', 'Director')),
          h('small', { class: busy || L.running ? 'live' : '' }, busy ? h('span', {}, `${runRow ? stepName(runRow.step) : tr('想', 'Thinking')} · `, h('span', { class: 'ttick', 'data-t0': L.busySince || runRow?.t0 || '' }, '')) : L.running ? jobLine(L) : g.say)),
        h('div', { class: 'bptabs', role: 'tablist' }, tabs.map(([id, ic, label]) => h('button', { role: 'tab', 'aria-selected': String(tab === id), 'aria-label': label, title: label, class: tab === id ? 'on' : '', onclick: () => { L.tab = id; renderLab(S, p.id); } }, icon(ic, 17)))),
        h('button', { class: 'iconbtn ghostbtn', 'aria-label': tr('收起', 'Close'), onclick: () => { L.chatOpen = false; renderLab(S, p.id); } }, icon('min', 16))),
      body,
      h('footer', { class: 'bpfoot' }, h('label', { class: 'bpinput' }, input), h('button', { class: 'iconbtn dark', 'aria-label': tr('发送', 'Send'), disabled: !!L.busy.agent, onclick: send }, icon('send', 16))));
    if (L.focusInput) { L.focusInput = false; setTimeout(() => input.focus(), 0); }
    return panel;
  }

  function bot(S, p) {
    const L = projectState(p.id);
    const { h } = S;
    document.body.classList.toggle('botopen', !!L.chatOpen);
    if (L.chatOpen) return botPanel(S, p);
    const g = guide(S, p);
    const bubble = h('div', { class: 'bubble' },
      h('div', { class: `say ${g.typing ? 'typing' : ''}` }, g.say),
      g.acts.length ? h('div', { class: 'acts' }, g.acts.map((a) => h('button', { class: `chipbtn ${a.dark ? 'dark' : ''}`, title: a.title || '', onclick: a.fn }, icon(a.ic, 14), a.label))) : null);
    return h('div', { class: 'botdock' },
      bubble,
      h('button', { class: `botface ${g.mood || 'idle'}`, 'aria-label': tr('打开导演对话', 'Open the director'), title: tr('点我说话', 'Talk to me'), html: botSvg(g.mood), onclick: () => { L.chatOpen = true; L.focusInput = true; renderLab(S, p.id); } }));
  }

  // ---------- 我的导演 (personal agent) ----------
  window.openPersona = async function openPersona(S) {
    const { h, api, guard } = S;
    document.querySelector('dialog.persona')?.remove();
    const dlg = h('dialog', { class: 'persona', 'aria-label': tr('我的导演', 'My director') });
    const FEED_IC = { learn: 'check', up: 'check', pick: 'check', add: 'plus', qa: 'fx', film: 'film', reflect: 'redo' };
    const draw = (v) => {
      const list = (items, empty) => (items.length ? items.map((x) => h('div', { class: 'mrow' }, h('span', { class: 'grow' }, x.text),
        h('span', { class: 'bar', title: `×${x.n}` }, h('span', { style: `width:${Math.round(x.strength * 100)}%` })), h('small', {}, `×${x.n}`),
        h('button', { class: 'iconbtn sm ghostbtn', 'aria-label': tr(`忘掉：${x.text}`, `Forget: ${x.text}`), onclick: () => guard(async () => draw(await api['persona:forget'](x.id))) }, icon('x', 12)))) : h('p', { class: 'muted small' }, empty));
      const toggle = h('input', { type: 'checkbox' });
      toggle.checked = v.enabled;
      toggle.addEventListener('change', () => guard(async () => draw(await api['persona:set']({ enabled: toggle.checked }))));
      S.put(dlg,
        h('section', { class: 'pside' },
          h('span', { class: 'botface big done', html: botSvg('done', 58) }),
          h('h2', {}, tr('我的导演', 'My director')),
          h('div', { class: 'pstats' }, [[v.stats.experiments || 0, tr('实验', 'runs')], [v.stats.learned || 0, tr('学到', 'learned')], [v.stats.films || 0, tr('成片', 'films')]].map(([n, l]) => h('div', {}, h('b', {}, String(n)), h('small', {}, l)))),
          h('div', { class: 'grow' }),
          h('label', { class: 'ptoggle dark' }, h('span', {}, tr('越用越懂我', 'Learn from me')), toggle),
          h('button', { class: 'pbtn', disabled: v.reflecting, onclick: () => guard(async () => { draw({ ...v, reflecting: true }); draw(await api['persona:reflect']()); }) }, icon('redo', 14), v.reflecting ? tr('整理中…', 'Tidying…') : tr('现在整理', 'Tidy now')),
          h('button', { class: 'pbtn ghost', onclick: () => confirm(tr('全部忘掉？', 'Forget everything?')) && guard(async () => draw(await api['persona:forget']('all'))) }, tr('全部忘掉', 'Forget all'))),
        h('section', { class: 'pmid' },
          h('div', { class: 'pcard' }, h('div', { class: 'phead' }, icon('talk', 16), h('b', {}, tr('口味', 'Taste'))), list(v.taste, tr('多做几个实验，我会记住你反复要求的', 'Make a few films; I keep what you ask for repeatedly'))),
          h('div', { class: 'pcard' }, h('div', { class: 'phead' }, icon('fx', 16), h('b', {}, tr('经验', 'Lessons')), h('small', { class: 'muted' }, tr('从生成结果里学', 'from results'))), list(v.lessons, tr('还没有踩过坑', 'No lessons yet'))),
          v.skills.length ? h('div', { class: 'pcard' }, h('div', { class: 'phead' }, icon('lib', 16), h('b', {}, tr('常用技能', 'Go-to skills'))), h('div', { class: 'chips' }, v.skills.map((x) => h('span', { class: 'c keep' }, `${x.title} ×${x.n}`)))) : null),
        h('section', { class: 'pfeed' }, h('div', { class: 'row' }, h('b', {}, tr('刚学到', 'Recently')), h('div', { class: 'grow' }), h('button', { class: 'iconbtn sm ghostbtn', 'aria-label': tr('关闭', 'Close'), onclick: () => dlg.close() }, icon('x', 15))),
          v.feed.length ? v.feed.slice(0, 14).map((f) => h('div', { class: 'frow' }, h('span', { class: 'fic' }, icon(FEED_IC[f.icon] || 'check', 13)), h('span', {}, f.text, h('small', {}, ago(f.at))))) : h('p', { class: 'muted small' }, tr('还没有', 'Nothing yet'))));
    };
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    draw(await api['persona:get']());
    window.personaRefresh = async () => { if (dlg.isConnected) draw(await api['persona:get']()); };
  };
  function ago(iso) {
    const m = (Date.now() - Date.parse(iso)) / 60000;
    if (m < 2) return tr('刚刚', 'just now');
    if (m < 60) return tr(`${Math.round(m)} 分钟前`, `${Math.round(m)} min ago`);
    if (m < 1440) return tr(`${Math.round(m / 60)} 小时前`, `${Math.round(m / 60)} h ago`);
    return tr(`${Math.round(m / 1440)} 天前`, `${Math.round(m / 1440)} d ago`);
  }

  // Live updates from the main process.
  window.labOnEvent = function (S, e) {
    if (e.type !== 'lab' || !e.id) return;
    const L = projectState(e.id);
    const active = visible(S, e.id);
    if (e.stage === 'job') {
      if (e.status === 'running') { L.running = true; L.job = { t0: Date.now(), items: {} }; }
      else {
        L.running = false;
        if (L.job) {
          L.job.t1 = Date.now();
          // Nothing is still running once the job has ended.
          for (const it of Object.values(L.job.items)) if (it.status === 'running') Object.assign(it, { status: e.status === 'failed' ? 'failed' : 'done', t1: Date.now(), error: e.status === 'failed' ? it.error || tr('没完成', 'did not finish') : '' });
        }
        if (active && e.status === 'failed') S.toast(e.error || 'failed', 'err');
      }
    }
    if ((e.stage === 'generate' || e.stage === 'edit') && (e.item || e.stage === 'edit')) {
      L.job ||= { t0: Date.now(), items: {} };
      const k = e.item || 'edit';
      const it = (L.job.items[k] ||= { t0: Date.now() });
      Object.assign(it, { status: e.status, note: e.note || (e.status === 'running' ? it.note : ''), error: e.error || '' });
      if (e.status !== 'running') it.t1 = Date.now();
    }
    if (e.stage === 'live') { L.live = e.done ? null : e; if (active) refreshLive(S, L); return; }
    if (active && e.stage === 'agent' && e.status === 'stopped') S.toast(tr('已停止', 'Stopped'));
    if (e.stage === 'trace') {
      const row = L.trace.find((r) => r.step === e.step);
      if (row) Object.assign(row, { status: e.status, detail: e.detail || row.detail, ms: e.ms });
      else L.trace.push({ step: e.step, status: e.status, detail: e.detail, ms: e.ms, t0: Date.now() });
    }
    if (!active) return;
    const a = document.activeElement;
    // Typing to the director: redraw anyway and put the cursor back (the draft is kept in L.draft).
    if (a && a.closest && a.closest('.bpinput')) L.focusInput = true;
    else if (a && a.closest && a.closest('.lab2') && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName)) {
      // Don't yank the field the user is typing in; refresh only the live parts.
      if (e.stage === 'trace' || e.stage === 'generate') return refreshLive(S, L);
      if (!a.dataset.labDeferred) {
        a.dataset.labDeferred = '1';
        a.addEventListener('blur', () => { delete a.dataset.labDeferred; setTimeout(() => renderLab(S, e.id).catch(() => {}), 50); }, { once: true });
      }
      return;
    }
    const now = Date.now();
    if (e.stage === 'trace' || e.stage === 'generate') refreshLive(S, L);
    // Throttle full redraws, but never drop the last one.
    if (now - L.lastEvent < 800 && e.stage !== 'job') {
      if (!L.trail) L.trail = setTimeout(() => { L.trail = null; L.lastEvent = Date.now(); renderLab(S, e.id).catch(() => {}); }, 800);
      return;
    }
    L.lastEvent = now;
    renderLab(S, e.id).catch(() => {});
  };
  // Swap just the live trace in the open drawer, keeping the input as it is.
  function refreshLive(S, L) {
    const live = document.querySelector('.botpanel .amsg.live');
    if (live) S.put(live, L.trace.length ? traceRows(S, L.trace, true) : null, liveBox(S, L));
    const jc = document.querySelector('.botpanel .jobcard');
    if (jc && L.project) jc.replaceWith(jobCard(S, L.project));
    const say = document.querySelector('.botdock .bubble .say');
    if (say && L.running && L.project) say.textContent = jobLine(L);
    if (say && (L.busy.agent || Object.values(L.busy).some(Boolean))) { say.textContent = liveLine(L); say.classList.toggle('typing', !L.live?.chars); }
    const st = document.querySelector('.botpanel .bpwho small.live');
    if (st && L.live?.stalled) st.classList.add('stall');
  }
  // Running timers tick without a re-render.
  setInterval(() => {
    document.querySelectorAll('.ttick[data-t0]').forEach((el) => { const t0 = Number(el.dataset.t0); if (t0) el.textContent = secs(Date.now() - t0); });
  }, 500);
  window.personaOnEvent = () => { if (window.personaRefresh) window.personaRefresh().catch(() => {}); };

  // From the home page: a new experiment with this brief, straight into the Lab.
  window.labStart = async function (S, brief) {
    const currentNavigation = navigationIntent(S);
    const p = await S.api['lab:create']({ brief, duration: S.state.labDuration || 60, ratio: S.state.labRatio || '16:9', ingredients: (S.state.labPending || []).map((x) => x.id) });
    if (!currentNavigation()) return;
    S.state.labPending = [];
    selectProject(S, p.id);
    projectState(p.id).chatOpen = true;
    S.setPage('lab');
    sendChat(S, p.id, brief);
  };

  // From the library: put a skill into the current experiment, or into the next one.
  window.labAdd = async function (S, skill) {
    if (selectedId) {
      await S.api['lab:addIngredient'](selectedId, { id: skill.id });
      return tr('已放进实验台', 'Added to the Lab');
    }
    S.state.labPending = [...(S.state.labPending || []).filter((x) => x.id !== skill.id), { id: skill.id, title: skill.title || skill.name, image: skill.preview?.thumb || skill.preview?.image }];
    return tr('已放进下一个实验', 'Added to the next experiment');
  };
})();
