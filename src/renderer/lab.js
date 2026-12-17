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
    up: 'M12 19V5M5 12l7-7 7 7',
    down: 'M12 5v14M5 12l7 7 7-7',
    target: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 1v4M12 19v4M1 12h4M19 12h4',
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
      stage: null, shot: null, ins: {}, recs: {}, pick: {}, moreOpen: {}, recQ: {}, redoHint: {}, chatOpen: false, tab: 'chat', draft: '', overlayDrafts: {}, overlayCompare: {},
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
  let openingDirector = null;

  function restoreDirectorButton(S, projectId) {
    if (visible(S, projectId))
      S.$view.querySelector('[data-testid="lab-directorx"]')?.focus({ preventScroll: true });
  }

  const openedStages = new Set();
  /** "光头老人 · 镜头 02" for a stage selection (see stage-steps.mjs pointerLabel). */
  function pointerText(sel) {
    if (!sel?.sceneId) return '';
    const what = sel.object?.name || (sel.camera?.name ? `${tr('机位', 'Camera')} ${sel.camera.name}` : '');
    const shot = sel.shot?.name || '';
    return [what, shot || (!what ? sel.sceneName : '')].filter(Boolean).join(' · ');
  }
  /** The selection that goes with the next message: only while the stage is open and the chip is not dismissed. */
  const pointing = (L) => (document.body.classList.contains('stage-open') && L.stageSel?.sceneId && !L.selOff ? L.stageSel : undefined);
  function selChip(S, id) {
    const L = projectState(id);
    const sel = pointing(L);
    if (!sel) return S.h('div', { class: 'bpsel', hidden: true, 'data-sel-for': id });
    return S.h('div', { class: 'bpsel', 'data-sel-for': id, title: tr('发消息时会带上导演台里选中的这个，「它」「这里」都指它', 'Sent with your next message: "it" and "here" mean this') },
      icon('target', 13), S.h('span', {}, `@${pointerText(sel)}`),
      S.h('button', { class: 'bpselx', 'aria-label': tr('不带上', 'Leave out'), onclick: () => { L.selOff = true; const c = document.querySelector(`.botpanel [data-sel-for="${CSS.escape(id)}"]`); if (c) c.replaceWith(selChip(S, id)); } }, icon('x', 11)));
  }
  async function openDirector(S, projectId) {
    if (openingDirector) return;
    const app = document.getElementById('app');
    const status = S.h('div', { class: 'director-loading', role: 'status' },
      tr('正在打开 3D 导演台…', 'Opening the 3D director…'));
    const request = { projectId, restoreFocus: false };
    openingDirector = request;
    // Keep this Lab's DOM, including drafts and scroll positions, underneath the native editor.
    app.inert = true;
    document.body.append(status);
    try {
      await S.api['lab:openDirectorX'](projectId);
      // The first time in this window, a replicated case opens on the segment built last.
      const built = projectState(projectId).project?.three?.built?.sceneId;
      if (built && !openedStages.has(projectId)) await S.api['lab:openScene'](projectId, built).catch(() => {});
      openedStages.add(projectId);
      S.$view.querySelectorAll('video, audio').forEach(media => media.pause());
      // The stage leaves the right column to this experiment's director chat: one director for both.
      document.body.classList.add('stage-open');
      if (S.state.lab3dCheck === projectId) S.state.lab3dCheck = null;
      if (S.state.lab3dWorld === projectId) S.state.lab3dWorld = null;
      projectState(projectId).chatOpen = true;
      renderLab(S, projectId).catch(() => {});
    } catch (error) {
      request.restoreFocus = true;
      throw error;
    } finally {
      status.remove();
      app.inert = false;
      openingDirector = null;
      if (request.restoreFocus) restoreDirectorButton(S, projectId);
    }
  }

  function est(e) {
    if (!e) return '';
    const a = [];
    if (e.soundtrack) a.push(tr('配乐与音效（Code2Anything API 另计，最多 3 轮）', 'Soundtrack (up to 3 billed Code2Anything turns)'));
    if (e.autoDownloadSounds) a.push(tr('缺少音源时自动下载（全套约 54 MB）', 'Missing sounds download automatically (about 54 MB for both packs)'));
    if (e.uploadPreview) a.push(tr('上传带原声的预览片至复审模型', 'Upload preview with original audio for review'));
    if (e.textToSfx) a.push(tr('可调用一次 ElevenLabs 音效 API', 'May use one paid ElevenLabs SFX call'));
    if (e.motionShots) a.push(`${e.motionShots} ${tr('个代码镜头（Code2Anything API 费用另计）', 'Remotion shots (Code2Anything API billed separately)')}`);
    if (e.images) a.push(`${e.images} ${tr('图', 'img')}`);
    if (e.videoSeconds) a.push(`${e.videoSeconds}s`);
    if (e.cost != null) a.push(`≈${e.cost}`);
    return a.join(' · ');
  }

  async function startGeneration(S, p, what, shots) {
    const L = projectState(p.id);
    await L.musicSaving;
    if (['soundtrack', 'bgm', 'all'].includes(what)) {
      const e = await S.api['lab:estimate'](p.id, { what, shots });
      if (!visible(S, p.id)) return;
      if ((e.soundtrack || e.videoSeconds || e.images || e.motionShots) && !confirm(`${tr('将生成', 'Will generate')} ${est(e)}`)) return;
    }
    await S.api['lab:generate'](p.id, { what, shots });
    if (what === 'all') projectToast(S, p.id, tr('开始出片', 'Making the film'));
    renderLab(S, p.id);
  }

  function musicControls(S, p) {
    const { h, api, guard } = S;
    const L = projectState(p.id);
    const byPicture = p.musicMode === 'code2anything';
    const forbidden = p.plan?.director?.forbidVideoModel;
    const save = (patch) => guard(async () => {
      const pending = api['lab:update'](p.id, patch);
      L.musicSaving = pending;
      try {
        await pending;
        if (patch.musicMode) await renderLab(S, p.id);
      } finally {
        if (L.musicSaving === pending) L.musicSaving = null;
      }
    });
    const mode = (id, label, selected) => h('button', {
      class: `fchip${selected ? ' on' : ''}`, 'aria-pressed': String(selected), 'data-music-mode': id,
      disabled: L.running, onclick: () => !selected && save({ musicMode: id }),
    }, label);
    const note = byPicture
      ? tr('出片时先剪画面，再按切点和提示创作音乐与音效。跳过独立 BGM，保留镜头原声。', 'Make film scores the finished cut using your direction. Skips separate BGM and keeps clip audio.')
      : forbidden ? tr('此项目禁用了视频模型，不生成新 BGM。可选 Code2Anything 配乐。', 'Video models are disabled. Select Code2Anything to compose music.')
      : tr('按原流程用视频模型生成独立 BGM，剪辑时混入。已有 BGM 会复用。', 'Use the video model to create a separate music bed for the edit. Existing BGM is reused.');
    return h('div', { class: 'spsec music-mode' },
      h('div', { class: 'row', role: 'group', 'aria-label': tr('配乐方式', 'Music mode') },
        h('small', { class: 'sptitle' }, tr('配乐方式', 'Music mode')),
        mode('video', tr('原流程 · 视频模型 BGM', 'Original · Video BGM'), !byPicture),
        mode('code2anything', tr('Code2Anything · 按画面配乐', 'Code2Anything · Score to picture'), byPicture)),
      h('small', { class: 'muted' }, note),
      byPicture ? h('textarea', { rows: 2, maxlength: 2000, disabled: L.running, 'aria-label': tr('配乐提示', 'Soundtrack prompt'),
        placeholder: tr('配乐提示（可选）。例如：电钢琴轻铺底，卡片落定时加轻响，Logo 前留白半秒。', 'Optional direction: soft electric piano, a click when each card lands, half a second of silence before the logo.'),
        onchange: e => save({ soundtrackPrompt: e.target.value }),
      }, p.soundtrackPrompt || '') : null,
      byPicture ? h('small', { class: 'muted' }, tr('整片在本地分析。作曲模型读取分镜和时间数据，不直接接收原视频。', 'The film is analyzed locally. The composer receives shot descriptions and timing data, not the original video.')) : null);
  }

  window.renderLab = renderLab;
  // lab3d.js (the 3D ways in) uses these.
  window.labHost = { icon, tr, renderLab: (S, id) => renderLab(S, id), selectProject, projectState, navigationIntent, sendChat: (...a) => sendChat(...a), build3d: (...a) => build3d(...a), buildWorld: (...a) => buildWorld(...a), openDirector: (S, id) => openDirector(S, id) };
  async function renderLab(S, id = selectedId) {
    if (!visible(S, id)) return;
    const version = ++renderVersion;
    const current = () => version === renderVersion && visible(S, id);
    const { h, put, api, $view } = S;
    if (!id) return S.state.lab3d && window.renderLab3D ? window.renderLab3D(S, current) : renderStart(S, current);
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
    if (S.state.lab3dCheck === id && window.renderLab3DCheck) return window.renderLab3DCheck(S, p, L, current);
    if (S.state.lab3dWorld === id && window.renderLab3DWorld) return window.renderLab3DWorld(S, p, L, current);
    const all = list.filter((x) => x.root === (p.root || p.id)).sort((a, b) => a.version - b.version);
    // A film cut from the user's own footage has its own bench: footage, then the cut.
    if (p.mode === 'cut') {
      put($view, h('div', { class: `lab2 cutmode r${String(p.ratio || '16:9').replace(':', 'x')}` }, topBar(S, p, all), briefRow(S, p), footageRow(S, p), cutPanel(S, p)));
      return;
    }
    put($view, h('div', { class: `lab2 r${String(p.ratio || '16:9').replace(':', 'x')}` },
      topBar(S, p, all),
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
        h('div', { class: 'row center' }, h('button', { class: 'linkish footentry', onclick: () => openFootageStart(S) }, icon('film', 15), tr('用我拍的素材做片', 'Make a film from my footage')),
          h('button', { class: 'linkish footentry', 'data-testid': 'lab-3d-entry', onclick: () => { S.state.lab3d = { view: 'start' }; renderLab(S, null); } }, icon('layers', 15), tr('用 3D 拍：复刻长视频或搭一个世界', 'Shoot in 3D: replicate a long video or build a world'))),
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
      h('button', { class: 'btn lab-director-button', 'data-testid': 'lab-directorx',
        onclick: () => guard(() => openDirector(S, p.id)) },
      icon('camera', 16), tr('打开 3D 导演台','Open 3D director')),
      p.three?.mode === 'world' || p.world ? h('button', { class: 'btn lab-world-button', 'data-testid': 'lab-world3d', title: tr('世界总览：地点、人物、镜头', 'World: places, people, shots'),
        onclick: () => { S.state.lab3dWorld = p.id; renderLab(S, p.id); } }, icon('layers', 15), tr('世界', 'World')) : null,
      p.three || p.check ? checkButton(S, p) : null,
      h('div', { class: 'grow' }),
      h('span', { class: 'usage', title: tr('已生成', 'Generated') }, icon('image', 14), String(u.images || 0), icon('video', 14), `${u.videoSeconds || 0}s`),
      all.map((x) => h('button', { class: `ver ${x.id === p.id ? 'on' : ''}`, title: x.id === p.id ? p.note || x.title : x.title, onclick: () => { selectProject(S, x.id); renderLab(S); } }, `v${x.version || 1}`)),
      h('button', { class: 'iconbtn dashed', 'aria-label': tr('分支一个实验', 'Branch'), title: tr('分支一个实验', 'Branch'), onclick: () => guard(() => forkProject(S, p.id)) }, icon('branch', 15)));
  }

  // 预演检查 (lab3d.js): a dot says whether the stage passed; red with the number of open issues.
  function checkButton(S, p) {
    const { h } = S;
    const c = p.check;
    const open = c ? c.scenes.flatMap((sc) => [...sc.issues, ...sc.shots.flatMap((x) => x.issues)]).filter((x) => x.severity === 'block' && !(c.accepted || {})[x.id]).length : null;
    return h('button', { class: 'btn lab-check-button', 'data-testid': 'lab-check3d', title: tr('出片前在 3D 里查一遍：穿模、出画、相机、时长', 'Check the 3D stage before making the film'),
      onclick: () => { S.state.lab3dCheck = p.id; renderLab(S, p.id); } },
    h('span', { class: `dot ${open == null ? '' : open ? 'bad' : 'ok'}` }), tr('预演检查', 'Pre-shoot check'), open ? h('b', {}, String(open)) : null);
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
      sel([...new Set([15, 30, 45, 60, 90, 120, 180, 240, 300, Number(p.duration) || 60])].sort((a, b) => a - b), p.duration, 'duration', 'clock', (v) => `${v}s`),
      sel(['16:9', '9:16', '1:1'], p.ratio, 'ratio', 'frame', (v) => v));
  }

  function recipeRow(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const cycle = (i) => guard(async () => { const next = ROLES[(ROLES.indexOf(i.role) + 1) % ROLES.length]; L.project = await api['lab:setIngredient'](p.id, i.id, { role: next }); renderLab(S, p.id); });
    return h('div', { class: 'tiles' },
      (p.ingredients || []).map((i) => h('div', { class: 'tile' },
        i.preview?.image ? h('img', { src: thumb(i.preview), alt: '' }) : h('div', { class: 'ph' }, icon(i.kind === 'video' ? 'video' : 'lib', 22)),
        i.target === 'remotion' ? h('span', { class: 'role motion-role', title: tr('交给 Code2Anything', 'Used by Code2Anything') }, 'Code2Anything') : h('button', { class: 'role', title: tr(`借${i.role}（点一下换）`, `borrows ${roleName(i.role)} (click to change)`), onclick: () => cycle(i) }, tr(ROLE_CH[i.role] || '·', (ROLE_EN[i.role] || '·').slice(0, 1).toUpperCase())),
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
    const target = h('select', { 'aria-label': tr('技能大类', 'Skill category') }, h('option', { value: 'all' }, tr('全部技能', 'All skills')), h('option', { value: 'director' }, tr('导演技能', 'Director skills')), h('option', { value: 'remotion' }, tr('Code2Anything 技能', 'Code2Anything skills')));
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
  // How tight the pauses are cut (speech.mjs TIGHTEN): label, then what it does.
  const TIGHT = {
    natural: [['自然', 'Natural'], ['停顿超过半秒才剪，留呼吸感', 'Only pauses over half a second go; keeps some air']],
    tight: [['紧凑', 'Tight'], ['停顿超过 0.3 秒就剪，口播常用', 'Pauses over 0.3 s go; the usual for talking to camera']],
    max: [['极致', 'Fast'], ['几乎不留停顿，短视频节奏', 'Almost no pauses; short-video pace']],
  };
  const CUT_STEP = { listen: ['在听写素材', 'Transcribing'], pick: ['在挑句子和画面', 'Picking sentences and pictures'], tighten: ['在剪气口', 'Cutting pauses'], render: ['在剪', 'Cutting'], package: ['在加包装', 'Packaging'], done: ['剪好了', 'Done'], failed: ['没剪成', 'Failed'] };

  async function openFootageStart(S) {
    const { h, api, guard } = S;
    let items = [];
    let duration = 0;
    let ratio = 'auto';
    let pkg = S.state.footPkg || 'talk';
    let tighten = S.state.footTighten || 'tight';
    let packages = [];
    api['lab:packages']().then((list) => { packages = list || []; drawPack(); }).catch(() => {});
    const need = h('textarea', { rows: 3, class: 'footneed', placeholder: tr('比如：一段 8 分钟的口播，剪成 2 分钟，留干货，重说的只留最后一遍；或者：巴黎旅行素材剪成 1 分钟 vlog，结尾落在铁塔夜景', 'e.g. An 8-minute talk to camera cut to 2 minutes, only the substance, last take of each retake; or: Paris clips into a 1-minute vlog ending on the tower at night'), 'aria-label': tr('想剪成什么', 'What to make') });
    need.value = S.state.footDraft || '';
    const list = h('div', { class: 'footlist' });
    const sum = h('small', { class: 'muted' });
    const packBox = h('div', { class: 'footskills' });
    const tightBox = h('span', { class: 'pillgroup' });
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
    function drawPack() {
      S.put(packBox, packages.map((x) => h('button', { class: `chip ${x.id === pkg ? 'on' : ''}`, title: tr(...x.blurb), onclick: () => { pkg = x.id; S.state.footPkg = pkg; drawPack(); } }, x.id === pkg ? icon('check', 12) : null, tr(...x.name))));
      pills(tightBox, Object.keys(TIGHT), tighten, (v) => { tighten = v; S.state.footTighten = v; drawPack(); }, (v) => tr(...TIGHT[v][0]));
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
    need.addEventListener('input', () => { S.state.footDraft = need.value; });
    start.onclick = () => guard(async () => {
      const brief = need.value.trim() || tr('把这些素材剪成一条好看的片子：留下有内容的部分，重说的只留最后一遍', 'Cut these clips into a good film: keep what has substance, the last take of any retake');
      start.disabled = true;
      const currentNavigation = navigationIntent(S);
      const p = await api['lab:create']({ brief, duration: duration || suggest(), ratio: ratio === 'auto' ? undefined : ratio, footage: items.map((x) => x.path), mode: 'cut', cut: { pkg, tighten } });
      if (!currentNavigation()) return;
      Object.assign(S.state, { footDraft: '' });
      dlg.close();
      selectProject(S, p.id);
      S.setPage('lab');
      lookThenCut(S, p.id);
    });
    const dlg = h('dialog', { class: 'footstart' },
      h('div', { class: 'row' }, icon('film', 18), h('b', { class: 'grow' }, tr('用我拍的素材做片', 'Make a film from my footage')), h('button', { class: 'iconbtn', 'aria-label': tr('关闭', 'Close'), onclick: () => dlg.close() }, icon('x', 16))),
      h('p', { class: 'muted' }, tr('选一批你拍的视频，说想剪成什么。AI 先听写、看一遍素材，按句子挑内容；再按声音剪掉气口和语气词，最后套上包装（字幕、片名、章节、配乐）。素材留在原处，不生成任何画面。', 'Pick the videos you shot and say what to make. AI transcribes and looks through them and picks the content sentence by sentence; the pauses and filler are cut by the sound, then a package goes on top (captions, title, chapters, music). Files stay where they are; nothing is generated.')),
      h('div', { class: 'row' }, h('button', { onclick: () => pick(false) }, icon('video', 15), tr('选视频', 'Choose videos')), h('button', { onclick: () => pick(true) }, icon('folder', 15), tr('选文件夹', 'Choose a folder')), h('span', { class: 'grow' }), sum),
      list,
      need,
      h('div', { class: 'row' }, icon('clock', 15), durBox, icon('frame', 15), ratioBox),
      h('div', { class: 'row' }, h('small', { class: 'muted footlbl' }, tr('包装', 'Package')), packBox),
      h('div', { class: 'row' }, h('small', { class: 'muted footlbl' }, tr('气口', 'Pauses')), tightBox),
      h('div', { class: 'row end' }, h('button', { onclick: () => dlg.close() }, tr('取消', 'Cancel')), start));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    draw();
    drawPack();
    dlg.showModal();
  }
  window.labFootageStart = (S) => openFootageStart(S);

  /** Listen to and look at the footage, then make the cut. */
  async function lookThenCut(S, id) {
    projectToast(S, id, tr('在听写、看素材…', 'Transcribing and looking through the footage…'));
    try { await S.api['lab:analyzeFootage'](id); } catch (e) { projectToast(S, id, e.message, 'err'); }
    try { await S.api['lab:cut'](id, {}); } catch (e) { projectToast(S, id, e.message, 'err'); }
    await renderLab(S, id).catch(() => {});
  }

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

  // ---------- the cut bench: footage cut into a film (project.mode === 'cut') ----------
  function cutPanel(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const c = p.cut || {};
    const pick = c.pick;
    const fin = p.assets.final?.kind === 'cut' ? p.assets.final : null;
    const lines = new Map();
    for (const f of p.footage || []) for (const l of f.lines || []) lines.set(l.id, { ...l, clipName: f.name });
    const moments = [];
    for (const f of p.footage || []) for (const m of f.desc?.moments || []) moments.push({ id: `${f.id}@${Math.round(m.t * 10) / 10}`, what: m.what });
    const set = (patch) => guard(async () => { L.project = await api['lab:cutSet'](p.id, patch); renderLab(S, p.id); });
    const run = (opts = {}) => guard(async () => { await api['lab:cut'](p.id, opts); L.running = true; L.cutStep = { step: opts.repick || !pick ? 'pick' : 'tighten' }; renderLab(S, p.id); });
    const looking = (p.footage || []).some((f) => f.status !== 'done' && f.status !== 'failed');
    const step = L.running ? L.cutStep : null;
    const stepText = step ? `${tr(...(CUT_STEP[step.step] || CUT_STEP.render))}${step.detail && step.step !== 'tighten' ? ` · ${step.detail}` : ''}…` : looking ? tr('在听写、看素材…', 'Transcribing and looking…') : '';
    // Header: what came in, what went out.
    const raw = (p.footage || []).reduce((a, f) => a + (f.lines || []).reduce((b, l) => b + l.e - l.s, 0), 0);
    const kept = pick ? pick.cut.filter((x) => x.line).length : 0;
    const head = h('div', { class: 'cuthead' }, icon('edit', 16), h('b', {}, tr('剪辑台', 'Cut')),
      fin ? h('small', { class: 'muted' }, tr(`说话 ${mmss(raw)} → 成片 ${mmss(fin.timeline.total)}`, `talk ${mmss(raw)} → film ${mmss(fin.timeline.total)}`)) : null,
      pick ? h('small', { class: 'muted' }, tr(`留 ${kept} 句 · 去掉 ${(pick.dropped || []).length} 句`, `${kept} kept · ${(pick.dropped || []).length} dropped`)) : null,
      h('span', { class: 'grow' }),
      stepText ? h('small', { class: 'cutstep' }, h('span', { class: 'spin' }), stepText) : null,
      L.running
        ? h('button', { class: 'chipbtn', onclick: () => guard(async () => { await api['lab:stop'](p.id); renderLab(S, p.id); }) }, icon('stop', 14), tr('停', 'Stop'))
        : h('button', { class: 'chipbtn dark big', disabled: looking, onclick: () => run({}) }, icon('edit', 15), fin ? tr('按现在的重新剪', 'Cut again') : tr('开始剪', 'Cut')));
    // Settings: pauses, package, music, title.
    const packBox = h('span', { class: 'pillgroup wrap' });
    (L.packages ? Promise.resolve(L.packages) : api['lab:packages']().then((x) => (L.packages = x))).then((list) => S.put(packBox, (list || []).map((x) => h('button', { class: x.id === c.pkg ? 'on' : '', title: tr(...x.blurb), onclick: () => set({ pkg: x.id }) }, tr(...x.name))))).catch(() => {});
    const title = h('input', { class: 'cuttitle', value: pick?.title || '', placeholder: tr('片名', 'Title'), 'aria-label': tr('片名', 'Title'), disabled: !pick });
    title.addEventListener('change', () => set({ title: title.value }));
    const ask = h('input', { class: 'cutask', placeholder: tr('想怎么改？比如：再短一点，只留讲方法的部分', 'What to change? e.g. shorter, only the how-to parts'), 'aria-label': tr('修改要求', 'Change request') });
    ask.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && ask.value.trim() && !L.running) run({ repick: true, instruction: ask.value.trim() }); });
    const settings = h('div', { class: 'cutset' },
      h('div', { class: 'row' }, h('small', { class: 'lbl' }, tr('气口', 'Pauses')), h('span', { class: 'pillgroup' }, Object.keys(TIGHT).map((k) => h('button', { class: k === (c.tighten || 'tight') ? 'on' : '', title: tr(...TIGHT[k][1]), onclick: () => set({ tighten: k }) }, tr(...TIGHT[k][0]))))),
      h('div', { class: 'row' }, h('small', { class: 'lbl' }, tr('包装', 'Package')), packBox),
      h('div', { class: 'row' }, h('small', { class: 'lbl' }, tr('配乐', 'Music')),
        c.music ? [h('span', { class: 'chip on', title: c.music.path }, icon('music', 12), c.music.name), h('button', { class: 'iconbtn', 'aria-label': tr('不要配乐', 'No music'), onclick: () => set({ music: null }) }, icon('x', 12))]
          : h('button', { class: 'chipbtn', onclick: () => guard(async () => { L.project = await api['lab:cutMusic'](p.id); renderLab(S, p.id); }) }, icon('music', 14), tr('选一首', 'Choose a track'))),
      h('div', { class: 'row' }, h('small', { class: 'lbl' }, tr('片名', 'Title')), title),
      h('div', { class: 'row' }, h('small', { class: 'lbl' }, tr('重新挑', 'Re-pick')), ask,
        h('button', { class: 'chipbtn', disabled: L.running || looking, onclick: () => run({ repick: true, instruction: ask.value.trim() }) }, icon('redo', 14), tr('让 AI 重新挑', 'Pick again'))));
    const player = h('div', { class: 'cutplayer' },
      fin ? h('video', { src: ws(fin.file), controls: true, preload: 'metadata' }) : h('div', { class: 'ph' }, h('span', { class: 'pmark' }, icon('film', 30))),
      fin ? h('div', { class: 'row' },
        h('button', { class: 'chipbtn', onclick: () => guard(async () => { if (await api['lab:export'](p.id)) projectToast(S, p.id, tr('已导出（字幕 .srt 在旁边）', 'Exported (with an .srt next to it)')); }) }, icon('download', 14), tr('导出', 'Export')),
        h('button', { class: 'iconbtn', 'aria-label': tr('打开文件夹', 'Show folder'), title: tr('打开文件夹', 'Show folder'), onclick: () => api['lab:reveal'](p.id) }, icon('folder', 16)),
        fin.burned === false ? h('small', { class: 'muted' }, tr('字幕在字幕轨里（这台电脑的 ffmpeg 不支持烧字幕）', 'Captions are on a subtitle track (this ffmpeg cannot burn them in)')) : null) : null);
    // The paper edit, sentence by sentence: tick to keep, click the words to correct them.
    const coverSel = (it) => {
      const sel = h('select', { class: 'cover', 'aria-label': tr('盖上画面', 'Cover with') }, h('option', { value: '' }, tr('不盖画面', 'No cover')), moments.map((m) => h('option', { value: m.id, selected: m.id === it.cover }, `${m.id} ${m.what}`.slice(0, 40))));
      sel.addEventListener('change', () => set({ cover: { line: it.line, moment: sel.value } }));
      return sel;
    };
    const move = (key, dir) => h('button', { class: 'iconbtn sm', 'aria-label': dir < 0 ? tr('上移', 'Up') : tr('下移', 'Down'), disabled: L.running, onclick: () => set({ move: { key, dir } }) }, icon(dir < 0 ? 'up' : 'down', 12));
    const textOf = (l) => (c.fixes || {})[l.id] ?? l.text;
    const words = (l) => {
      const span = h('span', { class: `ltext ${(c.fixes || {})[l.id] ? 'fixed' : ''}`, title: tr('点一下改字幕', 'Click to correct'), tabindex: 0 }, textOf(l));
      const edit = () => {
        const inp = h('input', { class: 'ledit', value: textOf(l), 'aria-label': tr('字幕', 'Caption') });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) inp.blur(); if (e.key === 'Escape') { inp.value = textOf(l); inp.blur(); } });
        inp.addEventListener('blur', () => { if (inp.value.trim() !== textOf(l)) set({ fix: { line: l.id, text: inp.value.trim() === l.text ? '' : inp.value } }); else span.replaceWith(words(l)); });
        span.replaceWith(inp);
        inp.focus();
      };
      span.onclick = edit;
      span.onkeydown = (e) => { if (e.key === 'Enter') edit(); };
      return span;
    };
    const rows = [];
    for (const it of pick?.cut || []) {
      const ch = (pick.chapters || []).find((x) => x.before === (it.line || it.broll));
      if (ch) rows.push(h('div', { class: 'cutchap' }, ch.text));
      if (it.line) {
        const l = lines.get(it.line);
        if (!l) continue;
        rows.push(h('div', { class: 'cutline on' },
          h('input', { type: 'checkbox', checked: true, 'aria-label': tr('保留这句', 'Keep'), disabled: L.running, onchange: () => set({ keep: { line: l.id, on: false } }) }),
          h('small', { class: 'tc', title: l.clipName }, `${l.clip} ${mmss(l.s)}`), words(l), coverSel(it), move(it.line, -1), move(it.line, 1)));
      } else if (it.broll) {
        const m = moments.find((x) => x.id === it.broll);
        rows.push(h('div', { class: 'cutline broll' }, icon('film', 13), h('small', { class: 'tc' }, `${it.broll} · ${it.seconds}s`), h('span', { class: 'ltext' }, m?.what || tr('空镜', 'B-roll')),
          h('button', { class: 'iconbtn sm', 'aria-label': tr('去掉', 'Remove'), disabled: L.running, onclick: () => set({ removeBroll: it.broll }) }, icon('x', 12)), move(it.broll, -1), move(it.broll, 1)));
      }
    }
    const dropped = (pick?.dropped || []).map((d) => ({ d, l: lines.get(d.line) })).filter((x) => x.l);
    const unused = pick ? [...lines.values()].filter((l) => !pick.cut.some((x) => x.line === l.id) && !dropped.some((x) => x.l.id === l.id)) : [];
    const off = [...dropped, ...unused.map((l) => ({ d: { why: tr('没用上', 'Unused') }, l }))];
    const deaf = (p.footage || []).filter((f) => f.speechError);
    const list = h('div', { class: 'cutlist' },
      pick ? null : h('p', { class: 'muted' }, looking ? tr('素材还在听写，好了以后会自动开始剪。', 'Still transcribing; the cut starts by itself when done.') : tr('点「开始剪」：AI 按你的需求挑句子和画面，再剪气口、加包装。', 'Press Cut: AI picks sentences and pictures for your brief, then the pauses are cut and the package goes on.')),
      pick?.outline ? h('p', { class: 'muted small' }, pick.outline) : null,
      rows,
      off.length ? h('details', { class: 'cutoff', open: !!L.cutOffOpen, ontoggle: (e) => { L.cutOffOpen = e.currentTarget.open; } },
        h('summary', {}, tr(`没用上的 ${off.length} 句`, `${off.length} sentences not used`)),
        off.map(({ d, l }) => h('div', { class: 'cutline' },
          h('input', { type: 'checkbox', checked: false, 'aria-label': tr('用上这句', 'Use'), disabled: L.running, onchange: () => set({ keep: { line: l.id, on: true } }) }),
          h('small', { class: 'tc', title: l.clipName }, `${l.clip} ${mmss(l.s)}`), h('span', { class: 'ltext' }, textOf(l)), h('small', { class: 'why' }, d.why)))) : null,
      deaf.length ? h('p', { class: 'muted small' }, tr(`${deaf.map((f) => f.id).join('、')} 没听写成（${deaf[0].speechError.slice(0, 60)}），只按停顿剪。`, `${deaf.map((f) => f.id).join(', ')} not transcribed (${deaf[0].speechError.slice(0, 60)}); cut by pauses only.`)) : null);
    return h('section', { class: 'cutp', 'aria-label': tr('剪辑台', 'Cut') }, head, h('div', { class: 'cutbody' }, h('div', { class: 'cutleft' }, player, settings), list));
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


  /**
   * "Now": what this station decided. The director's acts; otherwise one line of text per shot
   * (the filmstrip below already shows the pictures). Shots the station's tip is about are marked.
   */
  function stageNow(S, p, st) {
    const L = projectState(p.id);
    const { h } = S;
    const shots = p.plan?.shots || [];
    if (!shots.length) return h('p', { class: 'muted small spempty' }, tr('还没有规划：在下面的对话里说想拍什么', 'Nothing planned yet: say what to make in the chat below'));
    if (st === 'director') {
      const d = p.plan.director;
      const acts = d.acts || [];
      const tot = acts.reduce((a, x) => a + (Number(x.seconds) || 0), 0) || 1;
      return h('div', { class: 'spdir' },
        h('div', { class: 'acts' }, acts.map((a, i) => h('span', { class: `act a${i % 4}`, style: `flex:${Math.max(1, a.seconds || 1)}`, title: a.purpose || '' }, `${a.name} ${Math.round(a.seconds || 0)}s`))),
        h('div', { class: 'spfacts' },
          d.logline ? h('span', { class: 'wide' }, d.logline) : null,
          d.mood_curve ? h('span', {}, icon('fx', 13), d.mood_curve) : null,
          d.music?.bpm ? h('span', {}, icon('music', 13), `${d.music.bpm} BPM`) : null,
          (d.characters || []).length ? h('span', {}, icon('talk', 13), (d.characters || []).map((c) => c.name).join('、')) : null,
          h('span', { class: 'muted' }, `${tot}s`)));
    }
    const hit = new Set(L.ins[st]?.shots || []);
    const clipLine = (s) => {
      const c = p.assets.clips[s.n];
      if (c?.status === 'running') return [tr('生成中', 'Making'), 'run'];
      if (c?.status === 'failed') return [tr('失败', 'Failed'), 'bad'];
      if (c?.file) return [c.qa?.score != null ? tr(`已生成 · 质检 ${c.qa.score}/5${c.qa.issues?.length ? ` · ${c.qa.issues[0]}` : ''}`, `Made · QA ${c.qa.score}/5${c.qa.issues?.length ? ` · ${c.qa.issues[0]}` : ''}`) : tr('已生成', 'Made'), c.qa?.score != null && c.qa.score <= 3 ? 'bad' : 'ok'];
      return p.assets.keyframes[s.n] ? [tr('有关键帧，还没出镜头', 'Keyframe only'), ''] : [tr('还没生成', 'Not made'), 'muted'];
    };
    const line = {
      shots: (s) => [`${s.shot_size || ''} · ${s.what || ''}`],
      camera: (s) => [s.camera || tr('（没写）', '(empty)')],
      lighting: (s) => [s.lighting || tr('（没写）', '(empty)')],
      sound: (s) => [[s.dialogue ? `「${s.dialogue}」` : '', s.sfx || ''].filter(Boolean).join('  ') || tr('（没有声音）', '(silent)')],
      generate: clipLine,
    }[st] || ((s) => [s.what || '']);
    return h('div', { class: 'spnow' }, shots.map((s) => {
      const [text, tone = ''] = line(s);
      return h('button', { class: `nrow ${hit.has(s.n) ? 'hit' : ''} ${tone}`, title: text, onclick: () => { L.shot = shots.indexOf(s); renderLab(S, p.id); setTimeout(() => visible(S, p.id) && document.querySelector('.shotpanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50); } },
        h('b', {}, String(s.n).padStart(2, '0')), h('span', { class: 'v' }, text), h('small', {}, `${s.seconds}s`));
    }));
  }

  const PLAN_ST = ['director', 'cast', 'shots', 'camera', 'lighting', 'sound'];
  const WHY_GROUP = { 补这一环: ['对症', 'Answers the tip'], 配方同款: ['跟配方同类', 'Like your recipe'], 我常用: ['你常用', 'You use these'], 合你口味: ['合你口味', 'Your taste'], 我的: ['你的技能', 'Yours'], 同题材: ['题材相近', 'Close to this film'], 这一环: ['适合这一环', 'For this station'] };
  const picks = (L, st) => (L.pick[st] ||= new Map());

  /** A skill's small picture; plays its clip on hover when one can be loaded. */
  function skillPic(S, x, st, cls) {
    const { h } = S;
    const box = h('span', { class: cls }, x.preview?.image ? h('img', { src: thumb(x.preview), alt: '', loading: 'lazy' }) : h('span', { class: 'ph' }, icon(st, 16)));
    if (x.preview?.video && window.sslabPreview?.canFull()) {
      let v = null;
      box.addEventListener('mouseenter', () => { if (!v) { v = h('video', { src: window.sslabPreview.fullOf(x.preview.video), muted: true, loop: true, autoplay: true, playsinline: true }); box.append(v); } });
      box.addEventListener('mouseleave', () => { v?.remove(); v = null; });
    }
    return box;
  }

  /**
   * The station panel: what it decided → the one thing to look at, with the skills that answer it →
   * change it (picked skills and a sentence, one redo) → more skills, folded away.
   */
  function stagePanel(S, p) {
    const L = projectState(p.id);
    const { h, api, guard } = S;
    const st = L.stage;
    const [zh, en] = STAGE_NAME[st];
    const planStage = PLAN_ST.includes(st);
    const shots = p.plan?.shots || [];
    const ins = L.ins[st];
    const sub = {
      director: p.plan ? `${(p.plan.director.acts || []).length} ${tr('幕', 'acts')} · ${Math.round(shots.reduce((a, s) => a + (+s.seconds || 0), 0))}s` : '',
      cast: p.plan ? `${(p.plan.director.characters || []).length} ${tr('个角色', 'characters')}` : '',
      shots: shots.length ? `${shots.length} ${tr('镜', 'shots')} · ${Math.round(shots.reduce((a, s) => a + (+s.seconds || 0), 0))}s` : '',
      camera: shots.length ? (() => { const n = new Set(shots.map((s) => camWord(s.camera))).size; return `${n} ${tr('种运镜', n === 1 ? 'kind of move' : 'kinds of move')}`; })() : '',
      lighting: shots.length ? `${shots.filter((s) => String(s.lighting || '').trim()).length}/${shots.length} ${tr('镜写了光', 'lit')}` : '',
      sound: shots.length ? `${shots.filter((s) => s.dialogue).length} ${tr('句对白', 'lines')} · ${shots.filter((s) => s.sfx).length} ${tr('镜有音效', 'with SFX')}` : '',
      generate: shots.length ? `${Object.values(p.assets.clips).filter((c) => c.file).length}/${shots.length} ${tr('镜已生成', 'made')}` : '',
      edit: p.assets.final?.file ? tr('已合成', 'Cut') : tr('还没合成', 'Not cut yet'),
    }[st];

    // Skills: the three that answer the tip sit with it; the rest fold into "more".
    const sugBox = h('div', { class: 'spsug' });
    const moreBox = h('div', { class: 'spmore' });
    const composer = h('div', { class: 'spcompose' });
    const added = () => new Set((L.project?.ingredients || p.ingredients || []).map((i) => i.id));
    const useBtn = (x, data) => {
      if (added().has(x.id)) return h('span', { class: 'usebtn in' }, icon('check', 13), tr('在配方里', 'In recipe'));
      if (!planStage) return h('button', { class: 'usebtn', onclick: () => guard(async () => { L.project = await api['lab:addIngredient'](p.id, { id: x.id, role: data.role }); renderLab(S, p.id); }) }, icon('plus', 13), tr('加入配方', 'Add'));
      const on = picks(L, st).has(x.id);
      return h('button', { class: `usebtn ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick: () => { if (on) picks(L, st).delete(x.id); else picks(L, st).set(x.id, { id: x.id, title: x.title, role: data.role }); drawSkills(L.recs[st]?.data); drawComposer(); } }, icon(on ? 'check' : 'plus', 13), on ? tr('已选', 'Picked') : tr('用上', 'Use'));
    };
    const reason = (x) => (x.reason ? tr(x.reason.zh, x.reason.en) : WHY_GROUP[x.why] ? tr(...WHY_GROUP[x.why]) : '');
    const drawSkills = (data) => {
      if (st === 'edit') return;
      if (!data) { S.put(sugBox, h('div', { class: 'sugcards' }, Array.from({ length: 3 }, () => h('div', { class: 'sugcard ghost shimmer' })))); S.put(moreBox, null); return; }
      const items = data.items || [];
      const top = [...items.filter((x) => ins && x.fix), ...items.filter((x) => !(ins && x.fix))].slice(0, 3);
      const rest = items.filter((x) => !top.includes(x));
      S.put(sugBox,
        top.length ? h('div', { class: 'sughead' }, h('small', { class: 'muted' }, ins && top.some((x) => x.fix) ? tr('可以这样改', 'Skills that answer it') : tr('可以试试', 'Worth a try'))) : null,
        top.length ? h('div', { class: 'sugcards' }, top.map((x) => h('div', { class: `sugcard ${picks(L, st).has(x.id) ? 'on' : ''}`, title: x.blurb },
          skillPic(S, x, st, 'sugpic'),
          h('div', { class: 'sugtxt' }, h('b', {}, x.title), h('small', {}, ins && x.fix ? x.blurb || reason(x) : reason(x))),
          useBtn(x, data)))) : null);
      const open = !!L.moreOpen[st];
      const q = (L.recQ[st] || '').trim().toLowerCase();
      const shown = rest.filter((x) => !q || `${x.title} ${x.blurb}`.toLowerCase().includes(q));
      const groups = [];
      for (const x of shown) { const g = groups.find((y) => y.why === x.why); if (g) g.items.push(x); else groups.push({ why: x.why, items: [x] }); }
      const search = h('input', { type: 'search', placeholder: tr('在这些里找', 'Filter these'), 'aria-label': tr('筛选技能', 'Filter skills'), value: L.recQ[st] || '' });
      search.addEventListener('input', () => { L.recQ[st] = search.value; clearTimeout(search._t); search._t = setTimeout(() => { drawSkills(data); moreBox.querySelector('input')?.focus(); }, 200); });
      S.put(moreBox,
        rest.length ? h('button', { class: 'moretoggle', 'aria-expanded': String(open), onclick: () => { L.moreOpen[st] = !open; drawSkills(data); } },
          icon(open ? 'min' : 'plus', 13), tr(`更多技能 · ${rest.length}`, `More skills · ${rest.length}`)) : null,
        open ? h('div', { class: 'morebody' },
          h('div', { class: 'row' }, h('label', { class: 'sksearch' }, icon('search', 14), search), h('div', { class: 'grow' }),
            h('button', { class: 'linkish', onclick: () => openPicker(S, p) }, tr('去整个技能库挑', 'Browse the whole library'))),
          groups.length ? groups.map((g) => h('div', { class: 'skgroup' },
            h('small', { class: 'skgh' }, tr(...(WHY_GROUP[g.why] || [g.why, g.why]))),
            g.items.map((x) => h('div', { class: `skrow ${picks(L, st).has(x.id) ? 'on' : ''}` },
              skillPic(S, x, st, 'skpic'),
              h('div', { class: 'sktxt' }, h('b', {}, x.title), h('small', {}, x.blurb)),
              g.why === '补这一环' && ins ? null : h('small', { class: 'skwhy' }, reason(x)),
              useBtn(x, data))))) : h('p', { class: 'muted small' }, tr('没有对得上的', 'Nothing matches'))) : null);
    };

    // Change it: plan stations redo with the picked skills and a sentence; the others make or cut.
    const byPicture = p.musicMode === 'code2anything';
    const gen = (what) => guard(() => startGeneration(S, p, what));
    const drawComposer = () => {
      if (planStage) {
        const chosen = [...picks(L, st).values()];
        const inp = h('input', { placeholder: ins ? tr('说说想怎么改（可以不填）', 'What to change (optional)') : tr('想改什么？', 'What to change?'), 'aria-label': tr('修改要求', 'Instruction') });
        inp.value = L.redoHint[st] || '';
        const run = () => guard(async () => {
          const list = [...picks(L, st).values()];
          L.busy[st] = true; L.busySince = Date.now(); L.trace = []; L.redoHint[st] = ''; picks(L, st).clear();
          renderLab(S, p.id);
          try {
            for (const x of list) L.project = await api['lab:addIngredient'](p.id, { id: x.id, role: x.role });
            const said = [inp.value.trim(), ...list.map((x) => tr(`用上「${x.title}」`, `use "${x.title}"`))].filter(Boolean).join(tr('；', '; '));
            await api['lab:plan'](p.id, { stage: st, instruction: said });
          } finally { L.busy[st] = false; renderLab(S, p.id); }
        });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) run(); });
        inp.addEventListener('input', () => { L.redoHint[st] = inp.value; });
        const label = chosen.length ? tr(`用 ${chosen.length} 个技能重做${zh}`, `Redo with ${chosen.length} skill${chosen.length > 1 ? 's' : ''}`) : tr(`重做${zh}`, `Redo ${en.toLowerCase()}`);
        S.put(composer,
          h('div', { class: 'cbox' },
            chosen.map((x) => h('span', { class: 'cchip' }, x.title, h('button', { 'aria-label': tr(`不用「${x.title}」`, `Drop "${x.title}"`), onclick: () => { picks(L, st).delete(x.id); drawSkills(L.recs[st]?.data); drawComposer(); } }, icon('x', 11)))),
            inp),
          h('button', { class: 'chipbtn dark', 'data-act': 'redo', disabled: !!L.busy[st] || !p.plan && st !== 'director', onclick: run }, icon('redo', 14), label));
      } else if (st === 'generate') {
        S.put(composer, h('div', { class: 'grow muted small' }, tr('花钱的步骤，点了才会做', 'Paid steps run only when you press them')),
          h('button', { class: 'chipbtn', disabled: L.running || !p.plan, onclick: () => gen('keyframes') }, icon('image', 14), tr('关键帧', 'Keyframes')),
          byPicture ? h('button', { class: 'chipbtn', disabled: L.running || !p.assets.final?.file, onclick: () => gen('soundtrack') }, icon('music', 14), tr('按画面配乐', 'Score to picture'))
            : h('button', { class: 'chipbtn', disabled: L.running || !p.plan || p.plan.director?.forbidVideoModel || !!p.assets.bgm?.file, onclick: () => gen('bgm') }, icon('music', 14), p.assets.bgm?.file ? tr('BGM 已生成', 'BGM ready') : tr('生成 BGM', 'Generate BGM')),
          h('button', { class: 'chipbtn dark', disabled: L.running || !p.plan, onclick: () => gen('clips') }, icon('play', 14), tr('生成镜头', 'Make clips')));
      } else {
        // Re-cut only: uses the clips and BGM already made, never generates (or pays for) anything.
        S.put(composer, h('div', { class: 'grow muted small' }, byPicture
          ? tr('重新合成只剪画面、保留原声，不调用配乐模型。', 'Re-cut uses clip audio only. No scoring charges.')
          : tr('只用已生成的镜头和 BGM，不花钱', 'From the clips and BGM already made; costs nothing')),
          h('button', { class: 'chipbtn dark', disabled: L.running || !p.plan || !Object.values(p.assets.clips).some((c) => c.file), onclick: () => gen('edit') }, icon('edit', 14), tr('重新合成', 'Re-cut')));
      }
    };
    drawComposer();
    if (st !== 'edit') {
      const sig = `${p.id}|${st}|${(p.ingredients || []).map((i) => i.id).join(',')}|${p.updated}`;
      const cached = L.recs[st];
      if (cached && cached.sig === sig) drawSkills(cached.data);
      else {
        drawSkills(cached?.data || null);
        api['lab:recommend'](p.id, { stage: st, limit: 20 }).then((data) => { L.recs[st] = { sig, data }; if (sugBox.isConnected) drawSkills(data); }).catch(() => { S.put(sugBox, null); S.put(moreBox, null); });
      }
    }

    return h('section', { class: 'stagepanel sp3', 'aria-label': tr(zh, en) },
      h('div', { class: 'sphead' }, h('span', { class: 'spico' }, icon(st, 18)), h('b', {}, tr(zh, en)), sub ? h('small', { class: 'muted' }, sub) : null, h('div', { class: 'grow' }),
        h('button', { class: 'iconbtn ghostbtn', 'aria-label': tr('收起', 'Close'), onclick: () => { L.stage = null; renderLab(S, p.id); } }, icon('x', 15))),
      ['sound', 'generate', 'edit'].includes(st) ? musicControls(S, p) : null,
      h('div', { class: 'spsec' }, h('small', { class: 'sptitle' }, tr('现在', 'Now')), st === 'cast' ? castPanelBody(S, p) : st === 'edit' ? editPanelBody(S, p) : stageNow(S, p, st)),
      st === 'edit' ? null : h('div', { class: 'spsec' },
        ins && st !== 'cast' ? h('div', { class: 'spins' }, h('span', { class: 'botmini', html: botSvg('talk', 22) }), h('span', {}, tr(ins.text, ins.en || ins.text))) : null,
        sugBox),
      h('div', { class: 'spsec compose' }, h('small', { class: 'sptitle' }, planStage ? tr('改这一环', 'Change it') : st === 'generate' ? tr('生成', 'Make') : tr('合成', 'Cut')), composer),
      st === 'edit' ? null : moreBox);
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
      h('button', { class: 'chipbtn sm dark', disabled: !!L.busy.cast, onclick: () => guard(async () => { L.busy.cast = true; L.busySince = Date.now(); L.trace = []; renderLab(S, p.id); try { L.project = await api['lab:fixContinuity'](p.id); } finally { L.busy.cast = false; renderLab(S, p.id); } }) }, L.busy.cast ? tr('修改中…', 'Fixing…') : tr('按设定修好', 'Fix it'))) : null;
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
    const score = p.assets.final?.soundtrack;
    const byPicture = p.musicMode === 'code2anything';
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
      h('div', { class: 'row' }, byPicture ? null : toggle('beats', '卡点', 'Cut to the beat', tr('切点落在拍上，结尾停在小节线；有对白的镜头不缩短', 'Cuts on beats, end on a bar; dialogue shots never shortened')),
        toggle('exposure', '亮度统一', 'Match brightness', tr('每镜亮度向全片中位数靠拢，最多 ±0.35 档', 'Each shot toward the film median, up to ±0.35 stop')),
        toggle('trimHead', '去掉起帧', 'Trim settling frames', tr('生成视频开头 0.2 秒常有停顿，有余量时剪掉', 'Generated clips often settle for 0.2 s; trimmed when there is room')),
        toggle('levels', '原声分档', 'Level the sound', tr('有对白的镜头保持清楚，只有环境声的压到音乐下面', 'Speech stays forward; ambience sits under the music'))),
      lane,
      h('small', { class: 'muted' }, score ? tr('配乐按剪定画面对齐。重新合成后需重新配乐。', 'Scored to this cut. Re-score after cutting again.') : note),
      p.assets.final?.file ? h('div', { class: 'row' },
        byPicture ? h('button', { class: 'chipbtn', disabled: L.running, onclick: () => guard(() => startGeneration(S, p, 'soundtrack')) }, icon('music', 14),
          tl?.bgmFile ? tr('去掉独立 BGM，重剪并配乐', 'Re-cut without BGM and score') : score ? tr('修改配乐与音效', 'Revise soundtrack') : tr('配乐与音效', 'Score & SFX')) : null,
        score ? h('small', { class: 'muted' }, `${score.lufs ?? '—'} LUFS · ${score.truePeakDb} dBTP · ${score.passes} ${tr('轮', score.passes === 1 ? 'pass' : 'passes')}`) : null) : null,
      score ? h('details', {}, h('summary', {}, tr('查看带时间码的有声预览', 'Watch timecoded preview')),
        h('video', { src: ws(score.preview), controls: true, preload: 'none', style: 'max-width:100%;max-height:280px' }),
        h('small', { class: 'muted' }, [score.warnings?.join(', '), score.review?.notes].filter(Boolean).join(' · '))) : null,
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
    const film = p.assets.final;
    const mix = film?.soundtrack?.mix;
    const bgm = p.assets.bgm?.file;
    const audio = (file, label) => h('div', {}, h('small', { class: 'muted' }, label),
      h('audio', { src: ws(file), 'aria-label': label, controls: true, preload: 'none' }));
    const bgmLabel = film?.timeline?.bgmFile === bgm ? tr('原流程 BGM · 已混入成片', 'Original BGM · used in this film')
      : film?.file ? tr('原流程 BGM · 未混入当前成片', 'Original BGM · not used in this film') : tr('原流程 BGM', 'Original BGM');
    return h('div', { class: 'assetstab' },
      row(tr('角色', 'Characters'), String((d.characters || []).length), h('button', { class: 'chipbtn sm', onclick: () => openAssetPicker(S, p) }, tr('从资产库选', 'From assets')), chars.length ? h('div', { class: 'agrid' }, chars) : h('p', { class: 'muted small' }, tr('还没有角色', 'No characters yet'))),
      sets.length ? row(tr('场景', 'Settings'), String(sets.length), null, h('div', { class: 'agrid' }, sets)) : null,
      row(tr('关键帧', 'Keyframes'), `${kfs.length}/${shots.length}`, null, kfs.length ? thumbs(kfs) : h('p', { class: 'muted small' }, '—')),
      row(tr('镜头', 'Clips'), `${clips.length}/${shots.length}`, null, clips.length ? thumbs(clips) : h('p', { class: 'muted small' }, '—')),
      row(tr('声音 · 成片', 'Sound · film'), `v${p.version || 1}`,
        h('button', { class: 'chipbtn sm', onclick: () => api['lab:reveal'](p.id) }, icon('folder', 12), tr('文件夹', 'Folder')),
        [mix ? audio(mix, tr('Code2Anything · 当前混音（含镜头原声）', 'Code2Anything · current mix including clip audio')) : null,
          bgm ? audio(bgm, bgmLabel) : null,
          film?.file ? h('button', { class: 'chipbtn sm dark', onclick: () => guard(async () => { if (await api['lab:export'](p.id)) projectToast(S, p.id, tr('已导出', 'Exported')); }) }, icon('download', 12), tr('导出成片', 'Export film')) : null]));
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
      h('p', { class: 'muted' }, tr('在底片上附加透明动画，保留原画面与声音。由项目里的 Code2Anything 制作。', 'Adds transparent animation over the base and keeps its sound. Uses this project’s Code2Anything session.')),
      input('brief', tr('动画内容', 'Animation brief'), tr('想强调什么、添加哪些图形', 'What to emphasize and which graphics to add')),
      input('text', tr('显示文字', 'On-screen text'), tr('准确文案；纯图形可留空', 'Exact wording; leave blank for graphics only'), 1),
      h('div', { class: 'overlay-grid' }, h('label', {}, h('span', {}, tr('图层位置', 'Layer placement')), placement), time('start', tr('开始（秒）', 'Start (seconds)')), time('end', tr('结束（秒）', 'End (seconds)'))),
      h('small', { class: 'muted' }, tr(`时间相对本镜头，范围 0–${s.seconds} 秒。`, `Times are relative to this shot, from 0 to ${s.seconds} seconds.`)),
      input('style', tr('视觉风格', 'Visual style'), tr('配色、字体与需要避让的区域；可留空', 'Colors, typography and areas to keep clear; optional'), 1),
      input('animation', tr('动效要求', 'Motion direction'), tr('入场、运动与退场；可交给 Code2Anything', 'Entrance, motion and exit; optional'), 1),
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
    const gen = (what) => guard(async () => { await api['lab:generate'](p.id, { what, shots: [s.n] }); renderLab(S, p.id); });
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
          field('what', 'image', 3), field('camera', 'camera'), field('lighting', 'lighting'),
          field('dialogue', 'talk', 1), field('sfx', 'fx', 1), field('music_cue', 'music', 1)),
        overlayEditor(S, p, s, clip),
        h('div', { class: 'row' },
          s.executor === 'remotion' && !s.source?.footage ? h('small', { class: 'muted' }, 'Remotion') : h('button', { class: 'chipbtn', disabled: L.running, onclick: () => gen('keyframes') }, icon('image', 14), tr('关键帧', 'Keyframe')),
          h('button', { class: 'chipbtn dark', disabled: L.running, onclick: () => gen('clips') }, icon('play', 14), tr('生成', 'Make')),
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
    const make = () => guard(() => startGeneration(S, p, 'all'));
    const firstKf = p.assets.keyframes[p.plan.shots[0]?.n];
    return h('div', { class: `filmcard ${fin?.file ? '' : 'nofilm'}` },
      h('div', { class: 'player' }, fin?.file ? h('video', { src: ws(fin.file), poster: firstKf ? ws(firstKf) : null, controls: true })
        : h('div', { class: 'ph' }, firstKf ? h('img', { src: ws(firstKf), alt: '' }) : null, h('span', { class: 'pmark' }, icon('film', 30)))),
      h('div', { class: 'side' },
        h('button', { class: 'linkish', 'data-act': 'music-mode', onclick: () => guard(async () => {
          L.stage = 'edit';
          await renderLab(S, p.id);
          if (visible(S, p.id)) document.querySelector('.music-mode')?.scrollIntoView({ block: 'center' });
        }) },
          p.musicMode === 'code2anything' ? tr('配乐 · Code2Anything', 'Music · Code2Anything') : tr('配乐 · 原流程', 'Music · Original')),
        tl ? [lane('film', tl.shots, 'v'), lane('talk', tl.dialogue, 'd'), lane('fx', tl.sfx, 'f'), lane('music', fin.soundtrack ? [{ start: 0, end: tl.total }] : tl.bgm, 'b')] : null,
        h('div', { class: 'row' },
          L.running
            ? h('button', { class: 'chipbtn', onclick: () => guard(async () => { await api['lab:stop'](p.id); renderLab(S, p.id); }) }, icon('stop', 14), tr('停', 'Stop'))
            : h('button', { class: 'chipbtn dark big', onclick: make }, icon('generate', 16), tr('出片', 'Make film')),
          fin?.file ? h('button', { class: 'iconbtn', 'aria-label': tr('导出', 'Export'), title: tr('导出', 'Export'), onclick: () => guard(async () => { if (await api['lab:export'](p.id)) projectToast(S, p.id, tr('已导出', 'Exported')); }) }, icon('download', 17)) : null,
          h('button', { class: 'iconbtn', 'aria-label': tr('打开文件夹', 'Show folder'), title: tr('打开文件夹', 'Show folder'), onclick: () => api['lab:reveal'](p.id) }, icon('folder', 17)))));
  }

  // ---------- guide bot ----------
  async function sendChat(S, id, text, choice, shown, { stage } = {}) {
    const L = projectState(id);
    const request = Symbol();
    L.busy.agent = request;
    L.busySince = Date.now();
    L.trace = [];
    L.live = null;
    if (L.project) { L.project.chat.push({ role: 'user', text: choice || shown || text, ...(stage ? { pointed: pointerText(stage) } : {}) }); renderLab(S, id).catch(() => {}); }
    try { await S.api['lab:chat'](id, { text, choice, ...(shown ? { shown } : {}), ...(stage ? { stage } : {}) }); } catch (e) { projectToast(S, id, e.message, 'err'); }
    if (L.busy.agent !== request) return;
    L.busy.agent = false;
    renderLab(S, id);
  }

  /** A replicated case's segment built on the stage without a model call (lab:build3d), shown as a
   *  turn: the person's line, then live steps 导入参考片 → 分析镜头 → 搭白模 → 切过去看. */
  async function build3d(S, id, shown, { segment = 1, batch = false } = {}) {
    return runBuild(S, id, shown, 'lab:build3d', { segment, batch }, segment);
  }
  /** "搭世界": each place imported from the scene library and built in front of the person (lab:buildWorld). */
  const buildWorld = (S, id, shown) => runBuild(S, id, shown, 'lab:buildWorld', {});
  async function runBuild(S, id, shown, api, args, segment = null) {
    const L = projectState(id);
    const request = Symbol();
    L.busy.agent = request;
    L.buildingSeg = segment;
    L.busySince = Date.now();
    L.trace = [];
    L.live = null;
    L.chatOpen = true;
    if (L.project && shown) { L.project.chat.push({ role: 'user', text: shown }); renderLab(S, id).catch(() => {}); }
    let ok = true;
    try { await S.api[api](id, { shown, ...args }); } catch { ok = false; }
    if (L.busy.agent === request) L.busy.agent = false;
    L.buildingSeg = null;
    renderLab(S, id).catch(() => {});
    return ok;
  }
  /** Build every segment not built yet, one after another; 停止 ends the run after the current one is cancelled. */
  async function buildAll(S, id) {
    const L = projectState(id);
    const t = L.project?.three;
    if (!t?.full || L.batch) return;
    const done = new Set((t.segments || []).map((x) => x.segment));
    const todo = Array.from({ length: t.full.segments }, (_, i) => i + 1).filter((n) => !done.has(n));
    if (!todo.length) return;
    L.batch = { stop: false, total: todo.length };
    try {
      for (const [i, n] of todo.entries()) {
        if (L.batch.stop) break;
        const ok = await build3d(S, id, i === 0 ? tr(`搭完剩下的 ${todo.length} 段`, `Build the other ${todo.length} segments`) : null, { segment: n, batch: i < todo.length - 1 });
        if (!ok) break;
      }
    } finally { L.batch = null; renderLab(S, id).catch(() => {}); }
  }
  /** A whole film's segments: built (open it), being built, or still to build (build it); plus 全部搭完. */
  function segStrip(S, p) {
    const L = projectState(p.id);
    const t = p.three;
    if (t?.mode !== 'replicate' || !t.full || t.full.segments < 2) return null;
    const { h, guard } = S;
    const built = new Map((t.segments || []).map((x) => [x.segment, x]));
    const busy = !!L.busy.agent;
    const open = (x) => guard(async () => { await openDirector(S, p.id); await S.api['lab:openScene'](p.id, x.sceneId); });
    const chips = Array.from({ length: t.full.segments }, (_, i) => {
      const n = i + 1, x = built.get(n), now = L.buildingSeg === n && busy;
      const label = x ? tr(`第 ${n} 段：${x.shots} 镜、${x.seconds} 秒，点开看`, `Segment ${n}: ${x.shots} shots, ${x.seconds}s. Open`) : now ? tr(`第 ${n} 段搭建中`, `Building segment ${n}`) : tr(`搭第 ${n} 段`, `Build segment ${n}`);
      return h('button', { class: `segchip ${x ? 'done' : now ? 'now' : ''}`, title: label, 'aria-label': label, disabled: !x && busy ? true : null,
        onclick: () => (x ? open(x) : build3d(S, p.id, tr(`搭第 ${n} 段`, `Build segment ${n}`), { segment: n })) }, x ? icon('check', 10) : String(n));
    });
    const left = t.full.segments - built.size;
    return h('div', { class: 'segstrip', 'data-testid': 'lab-3d-segments' },
      h('div', { class: 'seghead' }, h('b', {}, tr(`整片 ${t.full.segments} 段`, `${t.full.segments} segments`)),
        h('small', {}, tr(`已搭 ${built.size} 段`, `${built.size} built`)),
        L.batch ? h('button', { class: 'chipbtn', onclick: () => { L.batch.stop = true; S.api['lab:cancel'](p.id); } }, icon('stop', 12), tr('停', 'Stop'))
          : left ? h('button', { class: 'chipbtn dark', disabled: busy ? true : null, title: tr('一段接一段搭，随时可以停', 'One after another; stop any time'), onclick: () => buildAll(S, p.id) }, tr(`全部搭完 · ${left} 段`, `Build all · ${left}`)) : null),
      h('div', { class: 'segrow' }, chips));
  }
  const answer = (S, id, o) => (o.run === 'build3d' ? build3d(S, id, o.label, { segment: o.segment })
    : o.run === 'buildWorld' ? buildWorld(S, id, o.label)
    : o.run === 'play3d' ? S.guard(async () => { await openDirector(S, id); await S.api['lab:playScene'](id, o.sceneId); })
    : sendChat(S, id, o.label, o.label));

  /** The next step, judged from the project's state: what the folded bot says, with up to three actions. */
  function guide(S, p) {
    const L = projectState(p.id);
    const { api, guard } = S;
    const run = (what, shots) => () => guard(() => startGeneration(S, p, what, shots));
    const last = [...(p.chat || [])].reverse().find((m) => m.role === 'agent');
    const isLast = last && last === p.chat[p.chat.length - 1];
    const stop = { label: tr('停止', 'Stop'), ic: 'stop', fn: () => { if (L.batch) L.batch.stop = true; S.api['lab:cancel'](p.id); } };
    if (L.busy.agent || Object.values(L.busy).some(Boolean)) return { say: liveLine(L), typing: !L.live?.chars, mood: 'think', acts: [stop, { label: tr('看过程', 'Details'), ic: 'talk', fn: () => { L.chatOpen = true; L.tab = 'chat'; renderLab(S, p.id); } }] };
    if (L.running) return { say: jobLine(L), mood: 'think', acts: [{ label: tr('停止', 'Stop'), ic: 'stop', fn: () => S.api['lab:stop'](p.id) }, { label: tr('看过程', 'Details'), ic: 'talk', fn: () => { L.chatOpen = true; L.tab = 'chat'; renderLab(S, p.id); } }] };
    if (isLast && last.ask) return { mood: 'talk', say: last.ask.question, acts: last.ask.options.map((o) => ({ label: o.label, title: o.why, ic: 'check', fn: () => answer(S, p.id, o) })) };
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
    if (k === 'soundtrack') return tr('配乐与音效', 'Score & SFX');
    const [kind, n] = String(k).split(':');
    return { ref: tr(`参考图 ${n}`, `Reference ${n}`), kf: tr(`关键帧 ${n}`, `Keyframe ${n}`), clip: tr(`第 ${n} 镜`, `Shot ${n}`), qa: tr(`质检 ${n}`, `QA ${n}`) }[kind] || (k === 'bgm' ? 'BGM' : k === 'edit' ? tr('剪辑合成', 'Cut') : k === 'ffmpeg' ? tr('下载 ffmpeg', 'Get ffmpeg') : k);
  };
  const NOTE = (n) => ({
    'check-sounds': tr('检查本地音源', 'Checking installed sounds'),
    'download:generaluser': tr('下载 GeneralUser GS 音源', 'Downloading GeneralUser GS'),
    'download:editin': tr('下载 Editin 界面与转场音效', 'Downloading Editin UI and transition effects'),
    analyze: tr('提取画面锚点与声学特征', 'Analyzing picture and sound'),
    queued: tr('排队中', 'queued'), pending: tr('排队中', 'queued'), submitted: tr('已提交', 'submitted'), running: tr('生成中', 'rendering'), processing: tr('生成中', 'rendering'), in_progress: tr('生成中', 'rendering'), succeeded: tr('下载中', 'downloading'), downloading: tr('第一次用，下载中', 'first use, downloading') }[n] || n || '');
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

  const STEP = { import3d: ['导入参考片', 'Import clip'], analyze3d: ['分析镜头', 'Analyse shots'], cast3d: ['认人物', 'Find cast'], build3d: ['搭白模', 'Build'], show3d: ['切过去看', 'Show'], read: ['读配方', 'Recipe'], memory: ['我的偏好', 'My taste'], think: ['理解', 'Thinking'], director: ['导演', 'Director'], cast: ['角色', 'Cast'], search: ['联网搜索', 'Web search'], answer: ['回答', 'Answering'], shots: ['分镜', 'Shots'], camera: ['运镜', 'Camera'], lighting: ['光效', 'Light'], sound: ['声音', 'Sound'] };
  // Director 3D steps arrive as "3d:<name>#<n>" (see stage-steps.mjs).
  const stepName = (k) => (String(k).startsWith('3d:') ? String(k).slice(3).replace(/#\d+$/, '') : tr(...(STEP[k] || [k, k])));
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
    const run = (what, shots) => () => guard(() => startGeneration(S, p, what, shots));
    const rows = m.trace || [];
    const total = rows.reduce((a, r) => a + (r.ms || 0), 0);
    return h('div', { class: `amsg ${m.error ? 'err' : ''}` },
      rows.length ? (latest ? traceRows(S, rows) : h('details', { class: 'tfold' }, h('summary', {}, icon('check', 11), tr(`${rows.length} 步 · ${secs(total)}`, `${rows.length} steps · ${secs(total)}`)), traceRows(S, rows))) : null,
      m.via && m.via !== 'agent' ? h('small', { class: 'viatag' }, icon('talk', 11), tr(`来自你的 ${m.via}`, `From your ${m.via}`)) : null,
      m.text ? h('p', { class: 'atext' }, m.text) : null,
      m.sources?.length ? h('div', { class: 'srcs' }, h('small', { class: 'muted' }, icon('search', 11), tr(`搜了：${(m.searched || []).join('；')}`, `Searched: ${(m.searched || []).join('; ')}`)),
        h('div', { class: 'srclist' }, m.sources.map((x, i) => h('a', { href: x.url, title: x.url }, `${i + 1}. ${x.title}`)))) : null,
      (m.done?.length || m.learned?.length) ? h('div', { class: 'chips' },
        (m.done || []).map((x) => h('span', { class: 'c ok' }, icon('check', 11), x)),
        (m.learned || []).map((l) => h('span', { class: `c ${l.state === '待定' ? 'maybe' : l.state === '已作废' ? 'gone' : 'keep'}`, title: tr('记进需求账本', 'Kept in the ledger') }, l.state === '待定' ? '?' : l.state === '已作废' ? '✕' : '+', ' ', l.text))) : null,
      planned && p.plan ? planCard(S, p, false) : null,
      last && m.ask ? h('div', { class: 'askcard' }, h('b', {}, m.ask.question), h('div', { class: 'opts' }, m.ask.options.map((o) => h('button', { class: 'opt', onclick: () => answer(S, p.id, o) }, h('b', {}, o.label), o.why ? h('small', {}, o.why) : null)))) : null,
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
      ? h('div', { class: 'umsg' }, m.pointed ? h('small', { class: 'upoint' }, icon('target', 11), m.pointed) : null, m.text)
      : agentMsg(S, p, m, { latest: i === lastAgent, last: i === chat.length - 1, planned: i === lastPlanned })));
    if (L.busy.agent || Object.values(L.busy).some(Boolean)) body.push(h('div', { class: 'amsg live' }, L.trace.length ? traceRows(S, L.trace, true) : null, liveBox(S, L)));
    if (L.running || (L.job && Date.now() - (L.job.t1 || Date.now()) < 8000)) body.push(jobCard(S, p));
    const strip = segStrip(S, p);
    if (strip) body.unshift(strip);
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
    const send = () => { const t = input.value.trim(); if (!t || L.busy.agent) return; input.value = ''; L.draft = ''; L.tab = 'chat'; sendChat(S, p.id, t, undefined, undefined, { stage: pointing(L) }); };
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
      selChip(S, p.id),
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
    // The person's selection on the stage: shown as a chip above the chat input, sent with the next message.
    if (e.type === 'directorx:selection') {
      const L = projectState(e.projectId);
      const before = pointerText(L.stageSel);
      L.stageSel = e.selection || null;
      if (pointerText(L.stageSel) !== before) L.selOff = false;
      const chip = document.querySelector(`.botpanel [data-sel-for="${CSS.escape(e.projectId)}"]`);
      if (chip) chip.replaceWith(selChip(S, e.projectId));
      return;
    }
    // The Director needs the person to see the stage (a file to choose, playback, a confirmation).
    if (e.type === 'directorx:show') {
      if (!openingDirector) S.guard(() => openDirector(S, e.projectId));
      return;
    }
    if (e.type === 'directorx:returned') {
      document.body.classList.remove('stage-open');
      if (openingDirector?.projectId === e.projectId) openingDirector.restoreFocus = true;
      else if (!openingDirector) restoreDirectorButton(S, e.projectId);
      return;
    }
    if (e.type !== 'lab' || !e.id) return;
    const L = projectState(e.id);
    const active = visible(S, e.id);
    if (e.stage === 'check') L.check = e;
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
    if (e.stage === 'cut') L.cutStep = e;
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
