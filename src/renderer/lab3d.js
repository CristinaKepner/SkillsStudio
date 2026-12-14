/* 用 3D 拍 (Lab › 3D): two ways in.
   - 复刻: pick a 3D long-video case from the Skill Library. Its motion, blocking, camera and timing are
     kept; the person only changes who is in it, where, and the look.
   - 搭世界: places, people and shared settings; every place becomes one scene of the 3D stage.
   Both create a Lab experiment (lab:create3d) and hand the build to the Director, which works on
   the experiment's DirectorX stage with its 3D tools. Nothing is generated or paid for here.
   Plain DOM through S.h; helpers from lab.js through window.labHost. */
(function () {
  const PACK = '3d-long-video';
  const STYLES = ['写实电影', '动画', '水墨', '黏土'];
  const SETTINGS = ['白天', '黄昏', '夜晚', '雨', '雪', '古代', '民国', '现代都市', '近未来', '科幻'];
  const MAX_ROLES = 6;
  const HERO_FROM = 5.6; // seconds into wb-flova-03 where its wide town shots begin
  const pv = (rel) => (rel ? `sslab://pv/${rel}` : null);
  const thumbOf = (s) => pv(s.preview?.thumb || String(s.preview?.image || '').replace(/^previews\/(.+)\.(jpg|png)$/, 'thumbs/$1.webp'));
  const plain = (s) => String(s || '').replace(/<text>([\s\S]*?)<\/text>/g, '「$1」');
  const firstSentence = (s) => plain(s).split(/[。；]/)[0].slice(0, 60);
  const secs = (x) => `${(Math.round(x * 10) / 10).toFixed(1)}s`;

  let cases = null;
  const captions = new Map();

  async function loadCases(S) {
    if (!cases) {
      const cat = await S.api['lib:catalog']();
      cases = cat.skills.filter((s) => s.pack === PACK).sort((a, b) => a.id.localeCompare(b.id));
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

  window.renderLab3D = async function (S, current) {
    const st = S.state.lab3d || (S.state.lab3d = { view: 'start' });
    if (st.view === 'replicate') return replicate(S, st, current);
    if (st.view === 'world') return world(S, st, current);
    return start(S, current);
  };

  function go(S, next) {
    S.state.lab3d = next;
    window.labHost.renderLab(S, null);
  }
  function back(S, label, to) {
    const { h } = S, { icon } = window.labHost;
    return h('button', { class: 'iconbtn', 'aria-label': label, title: label, onclick: () => go(S, to) }, icon('back', 18));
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
    if (p.kickoff) L.sendChat(S, p.id, p.kickoff);
  }

  // ---------- start: one sentence first, two quieter ways below ----------
  // Like a world builder's front page: a headline, one prompt, a live white-model world beside it.
  async function start(S, current) {
    const { h, put, guard, $view } = S, { icon, tr } = window.labHost;
    const list = await loadCases(S).catch(() => []);
    if (!current()) return;
    const hero = list.find((s) => s.id === 'wb-flova-03') || list[0];
    // White-model stills without letterboxing read best at this size.
    const picks = ['wb-flova-02', 'wb-flova-05', 'wb-flova-04', 'wb-flova-07', 'wb-case-01'].map((id) => list.find((s) => s.id === id)).filter(Boolean);
    const ask = h('textarea', { class: 'l3d-prompt', rows: 2, placeholder: tr('用一句话描述你的世界：雨夜的江南小镇，石桥、茶馆、码头，一个撑伞的女孩在找人', 'Describe your world in a sentence'), 'aria-label': tr('描述你的世界', 'Describe your world') });
    const send = () => guard(async () => {
      const story = ask.value.trim();
      if (!story) return ask.focus();
      await create(S, { mode: 'world', story });
    });
    ask.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
    const way = (label, sub, onclick) => h('button', { class: 'l3d-alt', onclick }, h('b', {}, label), h('small', {}, sub), icon('send', 13));
    const reel = hero?.preview?.video
      ? h('video', { class: 'wm', src: `${pv(hero.preview.video)}#t=${HERO_FROM}`, muted: true, autoplay: true, playsinline: true, 'aria-hidden': 'true' })
      : h('div', { class: 'ph' });
    if (reel.tagName === 'VIDEO') {
      // Only the wide town shots of the case: play from HERO_FROM to the end, then again.
      reel.muted = true;
      reel.addEventListener('ended', () => { reel.currentTime = HERO_FROM; reel.play().catch(() => {}); });
    }
    put($view, h('div', { class: 'lab2 l3d l3d-start' },
      h('div', { class: 'lab2top' }, back(S, tr('全部实验', 'All experiments'), null), h('div', { class: 'grow' })),
      h('section', { class: 'l3d-hero' },
        h('div', { class: 'l3d-copy' },
          h('span', { class: 'l3d-kicker' }, tr('3D 导演台', '3D stage')),
          h('h1', {}, tr('每一镜，', 'Every shot,'), h('br'), tr('先在 3D 里摆好。', 'set up in 3D first.')),
          h('p', {}, tr('说一句话，导演先搭出地点、人物和机位。走位和节奏对了，再出成片。不用会建模。', 'Say one sentence; the Director builds the places, people and cameras. Get blocking and timing right, then make the film. No modelling.')),
          h('div', { class: 'l3d-promptbox' }, ask, h('button', { class: 'l3d-go', 'aria-label': tr('让导演搭出来', 'Let the Director build it'), onclick: send }, icon('send', 18))),
          h('div', { class: 'l3d-alts' },
            way(tr('复刻一条长视频', 'Replicate a long video'), tr(`${list.length} 条案例，动作和运镜照原片`, `${list.length} cases; motion and camera kept`), () => go(S, { view: 'replicate', caseId: null })),
            way(tr('一步步搭世界', 'Build step by step'), tr('自己列地点、人物和设定', 'List places, people and settings'), () => go(S, { view: 'world' })))),
        h('div', { class: 'l3d-reel' }, reel, h('span', { class: 'l3d-reeltag' }, tr('白模预演', 'White-model previs')))),
      picks.length ? h('section', { class: 'l3d-picks' },
        h('div', { class: 'l3d-pickshead' }, h('b', {}, tr('从一条长视频开始', 'Start from a long video')),
          h('button', { class: 'linkish', onclick: () => go(S, { view: 'replicate', caseId: null }) }, tr(`全部 ${list.length} 条`, `All ${list.length}`))),
        h('div', { class: 'l3d-pickrow' }, picks.map((x) => h('button', { class: 'l3d-pick', onclick: () => go(S, { view: 'replicate', caseId: x.id }) },
          h('img', { src: thumbOf(x), alt: '' }),
          h('b', {}, shortTitle(x)))))) : null));
  }

  // The description reads "<title> 白模轨迹…：<what the film looks like>"; titles may contain '：' too.
  const lookOf = (s) => String(s.description || '').split(/白模轨迹[^：]*：/)[1] || s.blurb || '';
  const shortTitle = (s) => s.title.replace(/ ?白模轨迹.*$/, '').replace(/^Flova · /, '');

  // ---------- replicate a case ----------
  async function replicate(S, st, current) {
    const { h, put, $view } = S, { tr } = window.labHost;
    const list = await loadCases(S).catch(() => []);
    if (!current()) return;
    const s = list.find((x) => x.id === st.caseId);
    if (!s) {
      put($view, h('div', { class: 'lab2 l3d' },
        h('div', { class: 'lab2top' }, back(S, tr('返回', 'Back'), { view: 'start' }), h('b', {}, tr('挑一条 3D 长视频', 'Pick a 3D long video')), h('div', { class: 'grow' })),
        h('p', { class: 'muted' }, tr('悬停看原片和白模对照。动作、走位、运镜和节奏会照原片保留。', 'Hover to compare the original with its white model. Motion, blocking, camera and timing are kept.')),
        h('div', { class: 'l3d-cases' }, list.map((x) => {
          const img = h('img', { src: thumbOf(x), alt: '' });
          const b = h('button', { class: 'l3d-case', onclick: () => go(S, { view: 'replicate', caseId: x.id }) }, img,
            h('b', {}, shortTitle(x)), h('small', { class: 'muted' }, firstSentence(lookOf(x))));
          let v = null;
          b.addEventListener('mouseenter', () => { if (!x.preview?.video || v) return; v = h('video', { src: pv(x.preview.video), muted: true, autoplay: true, loop: true, playsinline: true }); v.muted = true; img.replaceWith(v); });
          b.addEventListener('mouseleave', () => { if (v) { v.replaceWith(img); v = null; } });
          return b;
        }))));
      return;
    }
    const c = await caption(S, s);
    if (!current()) return;
    const shots = c?.caption_v3?.shots || [];
    const subjects = c?.audit?.subjects || [];
    const form = st.form || (st.form = { story: '', roles: {}, sceneTo: '', style: STYLES[0] });
    const total = shots.length ? shots[shots.length - 1].end_time : 10;
    put($view, h('div', { class: 'lab2 l3d' },
      h('div', { class: 'lab2top' }, back(S, tr('换一条案例', 'Other cases'), { view: 'replicate', caseId: null }),
        h('div', { class: 'l3d-title' }, h('small', { class: 'muted' }, tr('复刻 · 3D 长视频', 'Replicate · 3D long video')), h('b', {}, s.title.replace(/ ?白模轨迹.*$/, ''))),
        h('div', { class: 'grow' }), steps(S, 2)),
      h('div', { class: 'l3d-split' },
        h('div', { class: 'l3d-main' },
          h('div', { class: 'l3d-player' },
            h('video', { src: pv(s.preview?.video), controls: true, loop: true, muted: true, playsinline: true, poster: pv(s.preview?.image) }),
            h('span', { class: 'l3d-tag l' }, tr('原片 · 只作参考', 'Original · reference only')),
            h('span', { class: 'l3d-tag r' }, tr('3D 白模 · 可以改', '3D white model · editable'))),
          h('div', { class: 'l3d-shotshead' }, h('b', {}, tr(`${shots.length} 个镜头`, `${shots.length} shots`)), h('small', { class: 'muted' }, tr('时长和切点照原片', 'Durations and cuts follow the original'))),
          h('div', { class: 'l3d-shots' }, shots.map((x) => h('div', { class: 'l3d-shot', style: `flex:${Math.max(1, (x.end_time - x.start_time) / total * 20)} 1 0`, title: plain(x.description) },
            h('b', {}, String(x.shot_index)), h('span', {}, firstSentence(x.description)), h('small', { class: 'muted' }, secs(x.end_time - x.start_time))))),
          h('div', { class: 'l3d-keep' },
            h('div', {}, h('small', { class: 'muted' }, tr('照原片保留（3D 里摆好）', 'Kept from the original (set up in 3D)')),
              h('div', { class: 'l3d-chips' }, [tr('人物动作和姿态', 'Motion and poses'), tr('走位和相对位置', 'Blocking'), tr('运镜', 'Camera'), tr('节奏和切点', 'Timing and cuts')].map((t) => h('span', {}, t)))),
            h('div', {}, h('small', { class: 'muted' }, tr('由你决定（右边改）', 'Yours to change (right)')),
              h('div', { class: 'l3d-chips' }, [tr('相貌和服装', 'Faces and costume'), tr('场景和道具', 'Place and props'), tr('光线和画风', 'Light and look'), tr('台词和声音', 'Lines and sound')].map((t) => h('span', {}, t)))))),
        replicateForm(S, s, c, form, subjects, total))));
  }

  function replicateForm(S, s, c, form, subjects, total) {
    const { h, guard } = S, { tr } = window.labHost;
    const story = h('textarea', { rows: 2, placeholder: tr('一句话讲你的版本，例：近未来的火星殖民地，机甲骑兵越过红色沙丘赶去救援', 'Your version in a sentence'), 'aria-label': tr('你的版本', 'Your version') });
    story.value = form.story;
    story.addEventListener('input', () => { form.story = story.value; });
    const shown = subjects.slice(0, MAX_ROLES);
    const roleRow = (x, i) => {
      const input = h('input', { type: 'text', placeholder: tr('换成…（不填就照原片）', 'Becomes… (empty keeps it)'), 'aria-label': `${x.anchor}` });
      input.value = form.roles[i] || '';
      input.addEventListener('input', () => { form.roles[i] = input.value; });
      return h('div', { class: 'l3d-swap', title: plain(x.appearance) }, h('span', {}, plain(x.anchor)), h('span', { class: 'arrow' }, '→'), input);
    };
    const sceneFrom = firstSentence(c?.caption_v3?.overview || '');
    const scene = h('input', { type: 'text', placeholder: tr('换成…（不填就照原片）', 'Becomes… (empty keeps it)'), 'aria-label': tr('场景', 'Place') });
    scene.value = form.sceneTo;
    scene.addEventListener('input', () => { form.sceneTo = scene.value; });
    const styles = h('div', { class: 'l3d-pills' }, STYLES.map((t) => h('button', { class: t === form.style ? 'on' : '', 'aria-pressed': t === form.style ? 'true' : 'false', onclick: (e) => {
      form.style = t;
      e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); });
    } }, t)));
    const submit = h('button', { class: 'primary l3d-cta', onclick: (e) => guard(async () => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await create(S, {
          mode: 'replicate', caseId: s.id, story: form.story, style: form.style, duration: Math.ceil(total),
          roles: shown.map((x, i) => ({ from: plain(x.anchor) + '：' + plain(x.appearance).slice(0, 60), to: form.roles[i] || '' })).filter((r) => r.to),
          scene: { from: sceneFrom, to: form.sceneTo },
        });
      } finally { btn.disabled = false; }
    }) }, tr('在 3D 里搭出来', 'Build it in 3D'));
    return h('div', { class: 'l3d-form' },
      h('b', { class: 'l3d-formtitle' }, tr('换成你的', 'Make it yours')),
      h('label', {}, h('small', { class: 'muted' }, tr('一句话讲你的版本', 'Your version in a sentence')), story),
      h('div', { class: 'l3d-group' },
        h('small', { class: 'muted' }, tr(`角色 · 原片 ${subjects.length} 处人物`, `People · ${subjects.length} in the original`)),
        shown.map(roleRow),
        subjects.length > shown.length ? h('small', { class: 'muted' }, tr(`另外 ${subjects.length - shown.length} 处人物，导演会按你的故事一起换。`, `The Director changes the other ${subjects.length - shown.length} to fit your story.`)) : null),
      h('div', { class: 'l3d-group' },
        h('small', { class: 'muted' }, tr('场景', 'Place')),
        h('div', { class: 'l3d-swap', title: plain(c?.caption_v3?.overview || '') }, h('span', {}, sceneFrom || tr('原片场景', 'Original place')), h('span', { class: 'arrow' }, '→'), scene)),
      h('div', { class: 'l3d-group' }, h('small', { class: 'muted' }, tr('画风', 'Look')), styles),
      h('div', { class: 'grow' }),
      submit,
      h('small', { class: 'muted l3d-hint' }, tr('导演会先把白模重建成可编辑的 3D 场景，查一遍穿模，不生成视频。', 'The Director first rebuilds the white model as an editable 3D stage and checks for intersections. No video is generated.')));
  }

  function steps(S, at) {
    const { h } = S, { tr, icon } = window.labHost;
    const names = [tr('选案例', 'Case'), tr('换成你的', 'Yours'), tr('在 3D 里调', 'Adjust in 3D'), tr('检查 · 出片', 'Check · film')];
    return h('ol', { class: 'l3d-steps', 'aria-label': tr('步骤', 'Steps') }, names.map((n, i) => h('li', { class: i + 1 < at ? 'done' : i + 1 === at ? 'on' : '', 'aria-current': i + 1 === at ? 'step' : null },
      h('span', { class: 'n' }, i + 1 < at ? icon('check', 11) : String(i + 1)), n)));
  }

  // ---------- build a world ----------
  function world(S, st, current) {
    if (!current()) return;
    const { h, put, guard, $view } = S, { tr, icon } = window.labHost;
    const form = st.form || (st.form = { story: '', places: [{ name: '', look: '' }, { name: '', look: '' }], people: [{ name: '', look: '' }], setting: [], style: STYLES[0] });
    const redraw = () => world(S, st, current);
    const ready = () => form.places.some((x) => x.name.trim()) || !!form.story.trim();
    const syncCta = () => { const b = $view.querySelector('.l3d-cta'); if (b) b.disabled = !ready(); };
    const story = h('textarea', { rows: 2, placeholder: tr('例：民国江南小镇的一个雨夜，阿晴撑伞从码头一路找到茶馆', 'e.g. a rainy night in an old riverside town'), 'aria-label': tr('这个世界', 'This world') });
    story.value = form.story;
    story.addEventListener('input', () => { form.story = story.value; });
    const rows = (key, ph1, ph2, addLabel) => h('div', { class: 'l3d-rows' },
      form[key].map((x, i) => {
        const name = h('input', { type: 'text', value: x.name, placeholder: ph1, 'aria-label': ph1 });
        const look = h('input', { type: 'text', value: x.look, placeholder: ph2, 'aria-label': ph2 });
        name.addEventListener('input', () => { x.name = name.value; syncCta(); });
        look.addEventListener('input', () => { x.look = look.value; });
        return h('div', { class: 'l3d-row' }, name, look,
          h('button', { class: 'iconbtn', 'aria-label': tr('删掉这一行', 'Remove'), onclick: () => { form[key].splice(i, 1); redraw(); } }, icon('x', 14)));
      }),
      form[key].length < 12 ? h('button', { class: 'linkish', onclick: () => { form[key].push({ name: '', look: '' }); redraw(); } }, icon('plus', 14), addLabel) : null);
    const chips = h('div', { class: 'l3d-pills' }, SETTINGS.map((t) => h('button', { class: form.setting.includes(t) ? 'on' : '', 'aria-pressed': form.setting.includes(t) ? 'true' : 'false', onclick: () => {
      form.setting = form.setting.includes(t) ? form.setting.filter((x) => x !== t) : [...form.setting, t];
      redraw();
    } }, t)));
    const styles = h('div', { class: 'l3d-pills' }, STYLES.map((t) => h('button', { class: t === form.style ? 'on' : '', 'aria-pressed': t === form.style ? 'true' : 'false', onclick: () => { form.style = t; redraw(); } }, t)));
    const places = form.places.filter((x) => x.name.trim());
    const people = form.people.filter((x) => x.name.trim());
    put($view, h('div', { class: 'lab2 l3d' },
      h('div', { class: 'lab2top' }, back(S, tr('返回', 'Back'), { view: 'start' }),
        h('div', { class: 'l3d-title' }, h('small', { class: 'muted' }, tr('搭建 · 3D 世界', 'Build · 3D world')), h('b', {}, tr('搭一个完整的世界', 'Build a whole world'))), h('div', { class: 'grow' })),
      h('div', { class: 'l3d-split' },
        h('div', { class: 'l3d-main l3d-worldform' },
          h('label', {}, h('small', { class: 'muted' }, tr('一句话讲这个世界', 'This world in a sentence')), story),
          h('div', { class: 'l3d-group' }, h('b', {}, tr('地点', 'Places')), h('small', { class: 'muted' }, tr('每个地点是 3D 里的一个场次，导演先找相近的现成布景。', 'Each place is one scene of the 3D stage; the Director starts from a similar ready-made set.')),
            rows('places', tr('地点，例：石桥', 'Place, e.g. stone bridge'), tr('什么样，例：青石拱桥，桥下有乌篷船', 'What it looks like'), tr('加地点', 'Add a place'))),
          h('div', { class: 'l3d-group' }, h('b', {}, tr('人物', 'People')), h('small', { class: 'muted' }, tr('所有地点共用，换地点也是同一个人。', 'Shared by every place: the same person everywhere.')),
            rows('people', tr('名字，例：阿晴', 'Name'), tr('样子，例：二十岁，蓝布旗袍，撑油纸伞', 'What they look like'), tr('加人物', 'Add a person'))),
          h('div', { class: 'l3d-group' }, h('b', {}, tr('设定', 'Settings')), h('small', { class: 'muted' }, tr('每一镜都会用。', 'Used by every shot.')), chips),
          h('div', { class: 'l3d-group' }, h('b', {}, tr('画风', 'Look')), styles)),
        h('div', { class: 'l3d-form' },
          h('b', { class: 'l3d-formtitle' }, tr('导演会这样搭', 'What the Director will do')),
          h('ol', { class: 'l3d-plan' },
            h('li', {}, places.length ? tr(`建 ${places.length} 个场次：${places.map((x) => x.name.trim()).join('、')}`, `Make ${places.length} scenes: ${places.map((x) => x.name.trim()).join(', ')}`) : tr('按你的描述定 2–4 个地点，每个地点一个场次', 'Choose 2–4 places from your description, one scene each')),
            h('li', {}, tr('每个地点先找相近的现成布景，没有就用空白地形和物件搭', 'Start each place from a similar ready-made set, or blank terrain and objects')),
            h('li', {}, people.length ? tr(`把 ${people.map((x) => x.name.trim()).join('、')} 放进第一次出场的地点`, `Put ${people.map((x) => x.name.trim()).join(', ')} where they first appear`) : tr('人物可以之后再加', 'People can come later')),
            h('li', {}, tr('告诉你每个场次里有什么，你再进 3D 调', 'Tell you what is in each scene; then adjust in 3D'))),
          h('div', { class: 'grow' }),
          h('button', { class: 'primary l3d-cta', disabled: !ready() ? true : null, onclick: (e) => guard(async () => {
            const btn = e.currentTarget;
            btn.disabled = true;
            const named = (xs) => xs.filter((x) => x.name.trim());
            try { await create(S, { mode: 'world', story: form.story, places: named(form.places), people: named(form.people), setting: form.setting, style: form.style }); } finally { btn.disabled = false; }
          }) }, tr('让导演搭出来', 'Let the Director build it')),
          h('small', { class: 'muted l3d-hint' }, tr('写一句话或加一个地点就能开始。这一步只搭 3D，不生成视频。', 'A sentence or one place is enough to start. This only builds the 3D stage; no video is generated.'))))));
    // Typing a sentence or a place enables the button without a full redraw.
    story.addEventListener('input', syncCta);
  }
})();
