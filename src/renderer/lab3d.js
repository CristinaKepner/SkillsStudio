/* 用 3D 拍 (Lab › 3D). Few words: controls and cards carry the meaning, details sit in tooltips.
   - 复刻: pick a 3D long-video case; motion, blocking, camera and timing stay, the person swaps
     people, place and look.
   - 搭世界: places, people and settings as chips; each place becomes one scene of the 3D stage.
   Both create a Lab experiment (lab:create3d) and hand the build to the Director, which works on the
   experiment's DirectorX stage with its 3D tools. Nothing is generated or paid for here.
   Plain DOM through S.h; helpers from lab.js through window.labHost. */
(function () {
  const PACK = '3d-long-video';
  // Look swatches: one colour each, enough to tell them apart at a glance.
  const STYLES = [['写实电影', 'Film', '#3B3A36'], ['动画', 'Animation', '#E8A33D'], ['水墨', 'Ink', '#9A9A94'], ['黏土', 'Clay', '#C2683F']];
  const SETTINGS = [['白天', 'Day'], ['黄昏', 'Dusk'], ['夜晚', 'Night'], ['雨', 'Rain'], ['雪', 'Snow'], ['古代', 'Ancient'], ['民国', '1930s'], ['都市', 'City'], ['科幻', 'Sci-fi']];
  const PICKS = ['wb-flova-08', 'wb-flova-02', 'wb-flova-05', 'wb-flova-04', 'wb-flova-07'];
  const HERO = 'wb-flova-03';
  const HERO_FROM = 5.6; // seconds into the hero case where its wide town shots begin
  const MAX_ROLES = 4;
  const D = {
    pin: 'M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11zM12 7.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
    user: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21c0-4 4-6 8-6s8 2 8 6',
    sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
    lock: 'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    replay: 'M4 4v6h6M20 20v-6h-6M5 15a7 7 0 0 0 12 3M19 9A7 7 0 0 0 7 6',
    globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    plus: 'M12 5v14M5 12h14',
    x: 'M6 6l12 12M18 6L6 18',
    film: 'M3 5h18v14H3zM7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4',
    overlap: 'M9 12a5 5 0 1 0 0-.01M15 12a5 5 0 1 0 0-.01',
    frame: 'M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M14 9l4 3-4 3',
    camera: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
    clock: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8v4l3 2',
    empty: 'M4 6h16v12H4zM9 12h6',
    check: 'M5 12l5 5L20 7',
    cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  };
  const svg = (name, size = 16) => {
    const s = document.createElement('span');
    s.className = 'ico';
    s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${D[name]}"/></svg>`;
    return s;
  };
  const pv = (rel) => (rel ? `sslab://pv/${rel}` : null);
  const thumbOf = (s) => pv(s.preview?.thumb || String(s.preview?.image || '').replace(/^previews\/(.+)\.(jpg|png)$/, 'thumbs/$1.webp'));
  const plain = (s) => String(s || '').replace(/<text>([\s\S]*?)<\/text>/g, '「$1」');
  const clip = (s, n) => { s = plain(s).split(/[。；，,]/)[0]; return s.length > n ? s.slice(0, n) + '…' : s; };
  const shortTitle = (s) => s.title.replace(/ ?白模轨迹.*$/, '').replace(/（全片白模）$/, '').replace(/^Flova · /, '');
  // The description reads "<title> 白模轨迹…：<what the film looks like>"; titles may contain '：' too.
  // A case whose whole film has a white model, not just a 10 s excerpt.
  const fullOf = (s) => (s?.longform?.coverage === 'full' && s.longform.tracks?.whitebox ? s.longform : null);
  const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
  function fullBadge(S, s) {
    const lf = fullOf(s);
    if (!lf) return null;
    const { tr } = window.labHost;
    return S.h('span', { class: 'l3d-badge', title: tr(`整片白模 · ${lf.segmentCount} 段 · ${lf.shotCount} 镜`, `Whole film in white model · ${lf.segmentCount} segments · ${lf.shotCount} shots`) }, svg('film', 12), tr(`整片 ${mmss(lf.fullDuration)}`, `Full ${mmss(lf.fullDuration)}`));
  }
  /** The guide bot with one short line. */
  function bot(S, text, mood = 'talk') {
    return S.h('div', { class: 'l3d-bot', role: 'status' }, S.h('span', { class: 'face', html: window.sslabBot ? window.sslabBot(mood, 30) : '' }), S.h('span', { class: 'say' }, text));
  }
  const lookOf = (s) => String(s.description || '').split(/白模轨迹[^：]*：/)[1] || s.blurb || '';

  let cases = null;
  const captions = new Map();
  async function loadCases(S) {
    if (!cases) {
      const cat = await S.api['lib:catalog']();
      cases = cat.skills.filter((s) => s.pack === PACK).sort((a, b) => (fullOf(b) ? 1 : 0) - (fullOf(a) ? 1 : 0) || a.id.localeCompare(b.id));
    }
    return cases;
  }
  async function caption(S, s) {
    if (!captions.has(s.id)) {
      const text = await S.api['lib:read'](`${s.path}/caption_v3.json`).catch(() => null);
      let c = null;
      try { c = text ? JSON.parse(text) : null; } catch {}
      captions.set(s.id, c);
    }
    return captions.get(s.id);
  }

  const manifests = new Map();
  async function manifest(S, s) {
    const lf = fullOf(s);
    if (!lf?.manifest) return null;
    if (!manifests.has(s.id)) {
      const text = await S.api['lib:readLongform'](lf.manifest).catch(() => null);
      let m = null;
      try { m = text ? JSON.parse(text) : null; } catch {}
      manifests.set(s.id, m);
    }
    return manifests.get(s.id);
  }

  window.renderLab3D = async function (S, current) {
    const st = S.state.lab3d || (S.state.lab3d = { view: 'start' });
    if (st.view === 'replicate') return st.caseId ? replicate(S, st, current) : pickCase(S, current);
    if (st.view === 'world') return world(S, st, current);
    return start(S, current);
  };

  function go(S, next) {
    S.state.lab3d = next;
    window.labHost.renderLab(S, null);
  }
  function top(S, to, title) {
    const { h } = S, { icon, tr } = window.labHost;
    return h('div', { class: 'lab2top' },
      h('button', { class: 'iconbtn', 'aria-label': tr('返回', 'Back'), title: tr('返回', 'Back'), onclick: () => go(S, to) }, icon('back', 18)),
      title ? h('b', { class: 'l3d-title' }, title) : null, h('div', { class: 'grow' }));
  }

  /** Create the experiment, open it with the Director's chat, and let the Director build the stage. */
  async function create(S, payload) {
    const L = window.labHost;
    const current = L.navigationIntent(S);
    const p = await S.api['lab:create3d'](payload);
    if (!current()) return;
    S.state.lab3d = null;
    L.selectProject(S, p.id);
    L.projectState(p.id).chatOpen = true;
    await L.renderLab(S);
    // A replicated case is imported, analysed and built on the stage right away (no model call);
    // the Director takes over from the built scene. If that fails, the Director builds it itself.
    if (p.three?.mode === 'replicate' && p.three.reference) await L.build3d(S, p.id, p.kickoffShown);
    else if (p.three?.mode === 'world') await L.buildWorld(S, p.id, p.kickoffShown);
    else if (p.kickoff) L.sendChat(S, p.id, p.kickoff, undefined, p.kickoffShown);
  }
  function cta(S, label, tip, run) {
    const { h, guard } = S;
    return h('button', { class: 'l3d-cta', title: tip, onclick: (e) => guard(async () => {
      const b = e.currentTarget;
      b.disabled = true;
      try { await run(); } finally { b.disabled = false; }
    }) }, label, svg('arrow', 16));
  }
  /** One-sentence prompt with a round send button. */
  function promptBox(S, placeholder, value, onInput, onSend) {
    const { h } = S, { tr } = window.labHost;
    const ta = h('textarea', { class: 'l3d-prompt', rows: 2, placeholder, 'aria-label': placeholder });
    ta.value = value || '';
    ta.addEventListener('input', () => onInput?.(ta.value));
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); onSend(ta.value.trim(), ta); } });
    return h('div', { class: 'l3d-promptbox' }, ta,
      h('button', { class: 'l3d-go', 'aria-label': tr('让导演搭出来', 'Let the Director build it'), title: tr('让导演搭出来 · 不生成视频', 'Let the Director build it · no video'), onclick: () => onSend(ta.value.trim(), ta) }, svg('arrow', 18)));
  }
  function swatches(S, form) {
    const { h } = S, { tr } = window.labHost;
    return h('div', { class: 'l3d-swatches', role: 'group', 'aria-label': tr('画风', 'Look') }, STYLES.map(([zh, en, color]) => {
      const on = form.style === zh;
      return h('button', { class: on ? 'on' : '', 'aria-pressed': on ? 'true' : 'false', onclick: (e) => {
        form.style = zh;
        e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); });
      } }, h('i', { style: `background:${color}` }), tr(zh, en));
    }));
  }

  // ---------- start ----------
  async function start(S, current) {
    const { h, put, guard, $view } = S, { tr } = window.labHost;
    const list = await loadCases(S).catch(() => []);
    if (!current()) return;
    const hero = list.find((s) => s.id === HERO) || list[0];
    const picks = PICKS.map((id) => list.find((s) => s.id === id)).filter(Boolean);
    const reel = hero?.preview?.video
      ? h('video', { class: 'wm', src: `${pv(hero.preview.video)}#t=${HERO_FROM}`, muted: true, autoplay: true, playsinline: true, 'aria-hidden': 'true' })
      : h('div', { class: 'ph' });
    if (reel.tagName === 'VIDEO') {
      // Only the wide town shots: play from HERO_FROM to the end, then again.
      reel.muted = true;
      reel.addEventListener('ended', () => { reel.currentTime = HERO_FROM; reel.play().catch(() => {}); });
    }
    const way = (icon, label, tip, onclick) => h('button', { class: 'l3d-way', title: tip, onclick }, svg(icon, 20), h('b', {}, label), svg('arrow', 14));
    put($view, h('div', { class: 'lab2 l3d l3d-start' },
      top(S, null),
      h('section', { class: 'l3d-hero' },
        h('div', { class: 'l3d-copy' },
          h('h1', {}, tr('先在 3D 里摆好', 'Set it up in 3D')),
          bot(S, tr('说一句话，我来搭。', 'One sentence. I build it.')),
          promptBox(S, tr('描述一个世界…', 'Describe a world…'), '', null, (story, ta) => guard(async () => {
            if (!story) return ta.focus();
            await create(S, { mode: 'world', story });
          })),
          h('div', { class: 'l3d-ways' },
            way('camera', tr('从视频重建 · 打开 4D', 'Reconstruct video · Open 4D'), tr('选本地视频或可编辑的白模程序', 'Choose a local video or editable program'), () => guard(() => window.openWhitebox(S, tr))),
            way('replay', tr('复刻长视频', 'Replicate'), tr(`${list.length} 条案例 · 动作和运镜照原片，换角色、场景、画风`, `${list.length} cases · motion and camera kept`), () => go(S, { view: 'replicate', caseId: null })),
            way('globe', tr('搭世界', 'Build a world'), tr('列地点、人物、设定 · 每个地点一个场次', 'Places, people, settings · one scene per place'), () => go(S, { view: 'world' })))),
        h('div', { class: 'l3d-reel' }, reel)),
      picks.length ? h('section', { class: 'l3d-picks' },
        h('div', { class: 'l3d-pickrow' },
          picks.map((x) => h('button', { class: 'l3d-pick', title: shortTitle(x), 'aria-label': shortTitle(x), onclick: () => go(S, { view: 'replicate', caseId: x.id }) }, h('img', { src: thumbOf(x), alt: '' }), fullBadge(S, x))),
          h('button', { class: 'l3d-pick more', onclick: () => go(S, { view: 'replicate', caseId: null }) }, h('b', {}, String(list.length)), h('small', {}, tr('全部', 'All'))))) : null));
  }

  // ---------- replicate: pick ----------
  async function pickCase(S, current) {
    const { h, put, $view } = S, { tr } = window.labHost;
    const list = await loadCases(S).catch(() => []);
    if (!current()) return;
    put($view, h('div', { class: 'lab2 l3d' },
      top(S, { view: 'start' }, tr('复刻长视频', 'Replicate')),
      bot(S, tr('挑一条，我照着搭。悬停看白模。', 'Pick one; I rebuild it. Hover to preview.')),
      h('div', { class: 'l3d-cases' }, list.map((x) => {
        const img = h('img', { src: thumbOf(x), alt: '' });
        const b = h('button', { class: 'l3d-case', title: clip(lookOf(x), 80), onclick: () => go(S, { view: 'replicate', caseId: x.id }) }, img, fullBadge(S, x), h('b', {}, shortTitle(x)));
        let v = null;
        b.addEventListener('mouseenter', () => { if (!x.preview?.video || v) return; v = h('video', { src: pv(x.preview.video), muted: true, autoplay: true, loop: true, playsinline: true }); v.muted = true; img.replaceWith(v); });
        b.addEventListener('mouseleave', () => { if (v) { v.replaceWith(img); v = null; } });
        return b;
      }))));
  }

  // ---------- replicate: make it yours ----------
  async function replicate(S, st, current) {
    const { h, put, $view } = S, { tr } = window.labHost;
    const list = await loadCases(S).catch(() => []);
    if (!current()) return;
    const s = list.find((x) => x.id === st.caseId);
    if (!s) return go(S, { view: 'replicate', caseId: null });
    const lf = fullOf(s);
    const [c, m] = await Promise.all([caption(S, s), lf ? manifest(S, s) : null]);
    if (!current()) return;
    const shots = c?.caption_v3?.shots || [];
    // A whole film: its segments (each ~10 s, several shots) instead of the excerpt's shots.
    const segs = m?.segments || [];
    const subjects = m?.audit?.subjects || c?.audit?.subjects || [];
    const total = segs.length ? m.full_duration_s : shots.length ? shots[shots.length - 1].end_time : 10;
    const form = st.form || (st.form = { story: '', roles: {}, sceneTo: '', style: STYLES[0][0] });
    const kept = [tr('动作', 'Motion'), tr('走位', 'Blocking'), tr('运镜', 'Camera'), tr('节奏', 'Timing')];
    put($view, h('div', { class: 'lab2 l3d' },
      top(S, { view: 'replicate', caseId: null }, shortTitle(s)),
      h('div', { class: 'l3d-split' },
        h('div', { class: 'l3d-main' },
          player(S, pv(lf ? lf.tracks.compare : s.preview?.video), pv(lf?.tracks?.sheet || s.preview?.image)),
          h('button', { class: 'primary wb-explore', onclick: () => S.guard(() =>
            window.openWhitebox(S, tr, s, $view.querySelector('.l3d-player video')?.currentTime || 0)) },
            lf ? tr('进入 3D 导演台', 'Explore in 3D') : tr('探索 10 秒白模', 'Explore 10 s in 3D')),
          segs.length
            ? h('div', { class: 'l3d-shots', title: tr(`${segs.length} 段 · ${lf.shotCount} 镜`, `${segs.length} segments · ${lf.shotCount} shots`) }, segs.map((x) => h('div', { class: 'l3d-shot', style: `flex:${Math.max(1, x.duration_s / total * 20)} 1 0`, title: plain(x.shots?.[0]?.description) },
              h('b', {}, String(x.seg_index)), h('small', {}, tr(`${(x.shots || []).length} 镜`, `${(x.shots || []).length} sh`)))))
            : h('div', { class: 'l3d-shots' }, shots.map((x) => h('div', { class: 'l3d-shot', style: `flex:${Math.max(1, (x.end_time - x.start_time) / total * 20)} 1 0`, title: plain(x.description) },
              h('b', {}, String(x.shot_index)), h('small', {}, `${(x.end_time - x.start_time).toFixed(1)}s`)))),
          h('div', { class: 'l3d-kept', title: tr('照原片保留，3D 里已摆好', 'Kept from the original, set up in 3D') },
            svg('lock', 14), kept.map((t) => h('span', {}, t)))),
        h('div', { class: 'l3d-form' },
          bot(S, lf ? tr(`整片 ${lf.shotCount} 镜。我先搭第 1 段给你看。`, `${lf.shotCount} shots. I build segment 1 first.`) : tr('只填想换的，其余照原片。', 'Fill only what changes.')),
          ...replicateForm(S, s, c, form, subjects, total)))));
  }

  /** Original | white model side by side, sized to the clip (some cases are portrait pairs). */
  function player(S, src, poster) {
    const { h } = S, { tr } = window.labHost;
    const v = h('video', { src, controls: true, loop: true, muted: true, playsinline: true });
    const box = h('div', { class: 'l3d-player' }, v,
      h('span', { class: 'l3d-tag l' }, tr('原片', 'Original')),
      h('span', { class: 'l3d-tag r' }, tr('白模', 'White model')));
    const fit = () => {
      if (!v.videoWidth || !box.parentElement) return;
      const ratio = v.videoWidth / v.videoHeight;
      const width = Math.min(box.parentElement.clientWidth, 400 * ratio);
      box.style.width = `${Math.round(width)}px`;
      v.style.aspectRatio = `${v.videoWidth} / ${v.videoHeight}`;
    };
    v.addEventListener('loadedmetadata', fit);
    // No preview source (or offline): show the still instead of a dead player.
    v.addEventListener('error', () => { if (poster) v.replaceWith(h('img', { class: 'still', src: poster, alt: '', title: tr('预览连不上，先看静帧', 'Preview unavailable; showing a still') })); });
    return box;
  }

  function replicateForm(S, s, c, form, subjects, total) {
    const { h } = S, { tr } = window.labHost;
    const story = h('input', { type: 'text', class: 'l3d-line', placeholder: tr('你的版本，一句话', 'Your version, one line'), 'aria-label': tr('你的版本', 'Your version') });
    story.value = form.story;
    story.addEventListener('input', () => { form.story = story.value; });
    const shown = subjects.slice(0, MAX_ROLES);
    const swap = (badge, from, tip, value, set, label) => {
      const input = h('input', { type: 'text', placeholder: tr('换成…', 'Becomes…'), 'aria-label': label });
      input.value = value;
      input.addEventListener('input', () => set(input.value));
      return h('div', { class: 'l3d-swap', title: tip }, badge, h('span', {}, from), input);
    };
    const overview = c?.caption_v3?.overview || '';
    return [
      story,
      h('div', { class: 'l3d-group' },
        shown.map((x, i) => swap(h('i', { class: 'n' }, String(i + 1)), clip(x.anchor, 10), `${plain(x.anchor)}：${plain(x.appearance)}`, form.roles[i] || '', (v) => { form.roles[i] = v; }, plain(x.anchor))),
        subjects.length > shown.length ? h('small', { class: 'l3d-more', title: tr('其余人物导演按你的版本一起换', 'The Director changes the rest to fit') }, `+${subjects.length - shown.length}`) : null,
        swap(h('i', { class: 'n pin' }, svg('pin', 13)), clip(overview, 10), plain(overview), form.sceneTo, (v) => { form.sceneTo = v; }, tr('场景', 'Place'))),
      swatches(S, form),
      h('div', { class: 'grow' }),
      cta(S, tr('搭出来', 'Build it'), tr('导入白模、切镜头、认人物，把第 1 段在导演台里一件件摆出来 · 不生成视频', 'Import, cut and cast, then build segment 1 piece by piece on the stage · no video'), () => create(S, {
        mode: 'replicate', caseId: s.id, story: form.story, style: form.style, duration: Math.ceil(total),
        roles: shown.map((x, i) => ({ from: plain(x.anchor) + '：' + plain(x.appearance).slice(0, 60), to: form.roles[i] || '' })).filter((r) => r.to),
        scene: { from: clip(overview, 60), to: form.sceneTo },
      })),
    ];
  }

  // ---------- build a world ----------
  function world(S, st, current) {
    if (!current()) return;
    const { h, put, $view } = S, { tr } = window.labHost;
    const form = st.form || (st.form = { story: '', places: [], people: [], setting: [], style: STYLES[0][0] });
    const redraw = () => world(S, st, current);
    const ready = () => form.places.length > 0 || !!form.story.trim();
    const sync = () => { const b = $view.querySelector('.l3d-cta'); if (b) b.disabled = !ready(); };
    // A card of chips: type a name, Enter adds it; × removes it.
    const chipCard = (key, icon, label, ph, numbered) => {
      const input = h('input', { type: 'text', placeholder: ph, 'aria-label': ph });
      const add = () => {
        const v = input.value.trim();
        if (!v || form[key].length >= 12 || form[key].some((x) => x.name === v)) return;
        form[key].push({ name: v.slice(0, 40), look: '' });
        redraw();
        $view.querySelector(`[data-chips="${key}"] input`)?.focus();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } });
      return h('div', { class: 'l3d-card', 'data-chips': key },
        h('div', { class: 'l3d-cardhead' }, svg(icon, 18), h('b', {}, label), form[key].length ? h('small', {}, String(form[key].length)) : null),
        h('div', { class: 'l3d-chiplist' },
          form[key].map((x, i) => h('span', { class: 'l3d-chip' }, numbered ? h('i', {}, String(i + 1)) : null, x.name,
            h('button', { 'aria-label': tr(`删掉 ${x.name}`, `Remove ${x.name}`), onclick: () => { form[key].splice(i, 1); redraw(); } }, svg('x', 12)))),
          h('label', { class: 'l3d-chipadd' }, svg('plus', 13), input)));
    };
    const settings = h('div', { class: 'l3d-card' },
      h('div', { class: 'l3d-cardhead' }, svg('sun', 18), h('b', {}, tr('设定', 'Settings'))),
      h('div', { class: 'l3d-chiplist' }, SETTINGS.map(([zh, en]) => {
        const on = form.setting.includes(zh);
        return h('button', { class: `l3d-toggle${on ? ' on' : ''}`, 'aria-pressed': on ? 'true' : 'false', onclick: () => { form.setting = on ? form.setting.filter((x) => x !== zh) : [...form.setting, zh]; redraw(); } }, tr(zh, en));
      })));
    const go3d = cta(S, tr('搭出来', 'Build it'), tr('每个地点挑一套最像的现成布景，一件件搭出来，人物站进第一个地点 · 不生成视频', 'Each place from the closest ready-made set, built piece by piece, the cast in the first place · no video'),
      () => create(S, { mode: 'world', story: form.story, places: form.places, people: form.people, setting: form.setting, style: form.style }));
    go3d.disabled = !ready();
    put($view, h('div', { class: 'lab2 l3d' },
      top(S, { view: 'start' }, tr('搭世界', 'Build a world')),
      bot(S, form.places.length ? tr(`${form.places.length} 个地点，${form.places.length} 个场次。`, `${form.places.length} places, ${form.places.length} scenes.`) : tr('写一句话，或加一个地点。', 'One sentence, or add a place.'), form.places.length ? 'done' : 'talk'),
      promptBox(S, tr('一句话描述这个世界…', 'This world in one line…'), form.story, (v) => { form.story = v; sync(); }, () => { if (ready()) go3d.click(); }),
      h('div', { class: 'l3d-cards' },
        chipCard('places', 'pin', tr('地点', 'Places'), tr('石桥、茶馆…', 'Bridge, teahouse…'), true),
        chipCard('people', 'user', tr('人物', 'People'), tr('阿晴…', 'Name…'), false),
        settings),
      h('div', { class: 'l3d-bottom' }, swatches(S, form), h('div', { class: 'grow' }), go3d)));
  }
  // ---------- 预演检查 ----------
  const KINDS = [['overlap', '穿模', 'Overlap'], ['frame', '出画', 'Out of frame'], ['camera', '相机', 'Camera'], ['clock', '时长', 'Length'], ['empty', '空场次', 'Empty scene']];
  const kindIcon = (k) => (k === 'length' ? 'clock' : k === 'unchecked' ? 'frame' : k);
  const secs = (us) => (Math.round(us / 1e5) / 10).toString();
  const allIssues = (c) => (c ? c.scenes.flatMap((sc) => [...sc.issues.map((x) => ({ ...x, scene: sc })), ...sc.shots.flatMap((sh) => sh.issues.map((x) => ({ ...x, scene: sc, shot: sh })))]) : []);

  window.renderLab3DCheck = function (S, p, L, current) {
    if (!current()) return;
    const { h, put, guard, api, $view } = S, { tr, renderLab, sendChat, openDirector } = window.labHost;
    const c = p.check;
    const run = L.check?.status === 'running' ? L.check : null;
    const accepted = c?.accepted || {};
    const issues = allIssues(c);
    const blocks = issues.filter((x) => x.severity === 'block' && !accepted[x.id]);
    const shots = c ? c.scenes.flatMap((sc) => sc.shots.map((sh) => ({ ...sh, scene: sc }))) : [];
    const pick = shots.find((x) => x.id === L.checkShot) || shots.find((x) => x.issues.some((i) => !accepted[i.id] && i.severity === 'block')) || shots[0];
    const back = () => { S.state.lab3dCheck = null; renderLab(S, p.id); };
    const start = () => guard(async () => { L.check = { status: 'running', done: 0, total: 0 }; draw(); try { await api['lab:check3d'](p.id); } finally { L.check = null; } renderLab(S, p.id); });
    const draw = () => window.renderLab3DCheck(S, p, L, current);
    const say = run ? tr(run.total ? `在查 ${run.done}/${run.total} 镜…` : '在读 3D 场景…', run.total ? `Checking ${run.done}/${run.total}…` : 'Reading the stage…')
      : !c ? tr('查 5 项，不花钱。', 'Five checks. Free.')
        : blocks.length ? tr(`${blocks.length} 个问题要处理。`, `${blocks.length} to fix.`) : tr('都过了，可以出片。', 'All clear. Ready to film.');
    const legend = h('div', { class: 'l3d-legend' }, KINDS.map(([k, zh, en]) => {
      const open = issues.filter((x) => kindIcon(x.kind) === k && !accepted[x.id]);
      const n = open.length;
      const cls = !c ? '' : open.some((x) => x.severity === 'block') ? 'bad' : n ? 'warn' : 'ok';
      return h('span', { class: cls, title: tr(zh, en) }, svg(k, 15), h('small', {}, tr(zh, en)), n ? h('b', {}, String(n)) : null);
    }));
    const card = (x) => {
      const ok = !!accepted[x.id];
      const where = x.shot ? `${x.shot.name}` : x.scene.name;
      const fix = () => { S.state.lab3dCheck = null; L.chatOpen = true; sendChat(S, p.id, tr(`修「${x.scene.name} · ${where}」：${x.text}${x.startUs != null ? `（${secs(x.startUs)}–${secs(x.endUs)} 秒）` : ''}。改完告诉我，我再查一遍。`, `Fix "${where}": ${x.text}.`)); };
      return h('div', { class: `l3d-issue ${x.severity}${ok ? ' accepted' : ''}` },
        h('span', { class: 'k' }, svg(kindIcon(x.kind), 18)),
        h('div', { class: 'what' }, h('b', {}, x.text), x.startUs != null ? h('small', {}, `${secs(x.startUs)}–${secs(x.endUs)}s`) : null),
        ok ? h('button', { class: 'l3d-act', onclick: () => guard(async () => { p.check = await api['lab:checkAccept'](p.id, x.id, false); draw(); }) }, tr('撤回', 'Undo'))
          : [h('button', { class: 'l3d-act main', title: tr('让导演修', 'Let the Director fix it'), onclick: fix }, h('span', { class: 'face', html: window.sslabBot ? window.sslabBot('talk', 18) : '' }), tr('让导演修', 'Fix')),
            h('button', { class: 'l3d-act', title: tr('回 3D 自己调', 'Adjust in 3D'), onclick: () => guard(() => openDirector(S, p.id)) }, svg('cube', 15), tr('回 3D', '3D')),
            h('button', { class: 'l3d-act', title: tr('这样也行', 'Accept'), onclick: () => guard(async () => { p.check = await api['lab:checkAccept'](p.id, x.id, true); draw(); }) }, svg('check', 15), tr('这样也行', 'OK'))]);
    };
    const tile = (sh) => {
      const open = sh.issues.filter((i) => !accepted[i.id]);
      const bad = open.some((i) => i.severity === 'block');
      return h('button', { class: `l3d-ctile${sh === pick || sh.id === pick?.id ? ' on' : ''}`, onclick: () => { L.checkShot = sh.id; draw(); } },
        sh.thumb ? h('img', { src: `sslab://ws/${sh.thumb}`, alt: '' }) : h('div', { class: 'ph' }, svg('camera', 18)),
        h('span', { class: 'nm' }, sh.name), h('span', { class: `st ${bad ? 'bad' : open.length ? 'warn' : 'ok'}` }, bad || open.length ? String(open.length) : svg('check', 12)));
    };
    const film = h('button', { class: 'l3d-cta', disabled: !c || blocks.length || run ? true : null, title: tr('出片：生成视频（花钱）', 'Make the film (paid)'),
      onclick: () => guard(async () => { await api['lab:generate'](p.id, { what: 'all' }); back(); }) }, tr('出片', 'Make the film'), svg('arrow', 16));
    put($view, h('div', { class: 'lab2 l3d l3d-check' },
      h('div', { class: 'lab2top' },
        h('button', { class: 'iconbtn', 'aria-label': tr('返回实验', 'Back'), title: tr('返回实验', 'Back'), onclick: back }, icon('back', 18)),
        h('b', { class: 'l3d-title' }, tr('预演检查', 'Pre-shoot check')), h('div', { class: 'grow' }),
        h('button', { class: 'chipbtn', disabled: run ? true : null, onclick: start }, svg('replay', 15), c ? tr('再查一遍', 'Check again') : tr('开始检查', 'Check'))),
      h('div', { class: 'l3d-checkhead' }, bot(S, say, run ? 'think' : c && !blocks.length ? 'done' : 'talk'), legend),
      !c ? h('div', { class: 'l3d-empty' }, run ? h('div', { class: 'l3d-progress' }, h('i', { style: `width:${run.total ? Math.round(run.done / run.total * 100) : 8}%` })) : h('button', { class: 'l3d-cta', onclick: start }, svg('replay', 16), tr('开始检查', 'Check')))
        : h('div', { class: 'l3d-checkbody' },
          h('div', { class: 'l3d-shotlist' }, c.scenes.map((sc) => h('div', { class: 'l3d-scene' },
            h('small', {}, sc.name), sc.issues.map(card), h('div', { class: 'l3d-tiles' }, sc.shots.map((sh) => tile({ ...sh, scene: sc })))))),
          h('div', { class: 'l3d-focus' }, pick ? [
            h('div', { class: 'l3d-frame' }, pick.thumb ? h('img', { src: `sslab://ws/${pick.thumb}`, alt: '' }) : h('div', { class: 'ph' }, svg('camera', 28)),
              h('span', { class: 'l3d-tag l' }, `${pick.scene.name} · ${pick.name}`), h('span', { class: 'l3d-tag rr' }, `${secs(pick.inUs)}–${secs(pick.outUs)}s`)),
            pick.issues.length ? h('div', { class: 'l3d-issues' }, pick.issues.map((x) => card({ ...x, scene: pick.scene, shot: pick })))
              : h('div', { class: 'l3d-pass' }, svg('check', 18), tr('这一镜没问题', 'This shot is fine'))] : null),
          h('div', { class: 'l3d-filmcard' },
            h('div', { class: 'n' }, h('b', {}, String(shots.length)), h('small', {}, tr('镜', 'shots'))),
            h('div', { class: 'n' }, h('b', { class: blocks.length ? 'bad' : 'ok' }, String(blocks.length)), h('small', {}, tr('问题', 'issues'))),
            film,
            h('button', { class: 'chipbtn', onclick: () => guard(() => openDirector(S, p.id)) }, svg('cube', 15), tr('回 3D 调', 'Open 3D'))))));
    function icon(n, z) { return window.labHost.icon(n, z); }
  };
  // ---------- 世界总览 ----------
  // Places are the stage's scenes. Places listed when the world was started but not built yet show
  // as dashed cards the Director can build.
  const SCENE_TINTS = ['#2F5BD3', '#C2541F', '#1F7A4D', '#8A5A12', '#7A3FA0', '#0E7490'];
  window.renderLab3DWorld = function (S, p, L, current) {
    if (!current()) return;
    const { h, put, guard, api, $view } = S, { tr, renderLab, sendChat, openDirector } = window.labHost;
    const w = p.world;
    const busy = L.worldBusy;
    const back = () => { S.state.lab3dWorld = null; renderLab(S, p.id); };
    const draw = () => window.renderLab3DWorld(S, p, L, current);
    const load = () => guard(async () => { L.worldBusy = true; draw(); try { p.world = await api['lab:world3d'](p.id); } finally { L.worldBusy = false; } draw(); });
    if (!w && !busy) { load(); return; }
    const places = w?.places || [];
    const built = new Set(places.map((x) => x.name));
    const planned = (p.three?.places || []).filter((x) => !built.has(x.name));
    const allShots = places.flatMap((pl, i) => pl.shots.map((sh) => ({ ...sh, place: pl, tint: SCENE_TINTS[i % SCENE_TINTS.length] })));
    const enter = (pl) => guard(async () => { await openDirector(S, p.id); await api['lab:openScene'](p.id, pl.sceneId); });
    const build = (x) => { S.state.lab3dWorld = null; L.chatOpen = true; sendChat(S, p.id, tr(`在 3D 里搭「${x.name}」${x.look ? `（${x.look}）` : ''}：新建一个场次，先找相近的现成布景。不生成视频。`, `Build "${x.name}" as a new scene.`)); };
    const say = busy ? tr('在看这个世界…', 'Looking at the world…') : places.length ? tr(`${places.length} 个地点，${allShots.length} 镜。`, `${places.length} places, ${allShots.length} shots.`) : tr('还没有地点，让我先搭一个。', 'No places yet.');
    put($view, h('div', { class: 'lab2 l3d l3d-world' },
      h('div', { class: 'lab2top' },
        h('button', { class: 'iconbtn', 'aria-label': tr('返回实验', 'Back'), title: tr('返回实验', 'Back'), onclick: back }, window.labHost.icon('back', 18)),
        h('b', { class: 'l3d-title' }, tr('世界', 'World')), h('div', { class: 'grow' }),
        h('button', { class: 'chipbtn', disabled: busy ? true : null, onclick: load }, svg('replay', 15), tr('刷新', 'Refresh'))),
      bot(S, say, busy ? 'think' : 'talk'),
      h('div', { class: 'l3d-places' },
        places.map((pl, i) => h('div', { class: 'l3d-place' },
          h('div', { class: 'pic', style: `--tint:${SCENE_TINTS[i % SCENE_TINTS.length]}` }, pl.thumb ? h('img', { src: `sslab://ws/${pl.thumb}?v=${Date.parse(w.at) || 0}`, alt: '' }) : svg('pin', 26), h('i', {}, String(i + 1))),
          h('div', { class: 'meta' },
            h('b', {}, pl.name),
            h('div', { class: 'facts' },
              h('span', { title: tr('人物', 'People') }, svg('user', 13), String(pl.people.length)),
              h('span', { title: tr('镜头', 'Shots') }, svg('camera', 13), String(pl.shots.length)),
              h('span', { title: tr('物件', 'Objects') }, svg('cube', 13), String(pl.things))),
            pl.people.length ? h('div', { class: 'who' }, pl.people.slice(0, 4).map((n) => h('span', {}, n)), pl.people.length > 4 ? h('span', {}, `+${pl.people.length - 4}`) : null) : null),
          h('button', { class: 'l3d-act main', onclick: () => enter(pl) }, svg('cube', 14), tr('进入', 'Open')))),
        planned.map((x) => h('div', { class: 'l3d-place todo' },
          h('div', { class: 'pic' }, svg('pin', 26)),
          h('div', { class: 'meta' }, h('b', {}, x.name), h('small', {}, tr('待搭', 'Not built'))),
          h('button', { class: 'l3d-act main', onclick: () => build(x) }, h('span', { class: 'face', html: window.sslabBot ? window.sslabBot('talk', 18) : '' }), tr('搭出来', 'Build'))))),
      allShots.length ? h('div', { class: 'l3d-story' },
        h('div', { class: 'l3d-storyhead' }, svg('film', 15), h('b', {}, tr('故事', 'Story'))),
        h('div', { class: 'l3d-storyrow' }, allShots.map((sh, i) => h('div', { class: 'l3d-beat', style: `--tint:${sh.tint}`, title: `${sh.place.name} · ${sh.name}` },
          h('small', {}, `${sh.place.name}`), h('b', {}, String(i + 1)), h('span', {}, sh.name))))) : null));
  };
})();
