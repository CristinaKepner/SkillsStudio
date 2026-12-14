/* SkillsLab Studio renderer. Plain DOM, no framework; all text goes through textContent or the
   escaping Markdown renderer. */
(function () {
  const api = window.sslab;
  const t = (k) => window.i18n.t(k);
  const $view = document.getElementById('view');

  const state = {
    page: localStorage.getItem('sslab.page') || 'home',
    cardCache: {},
    progress: {},
    feedbackFor: null,
    homeDraft: '',
    settings: null,
    scout: { running: false, log: [], found: [], ask: null, usage: null },
    selected: null,
    candVersion: {},
    libSel: null,
  };

  // ---------- tiny DOM helpers ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      // CSP forbids inline style attributes; CSSOM assignment is allowed.
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v; // only used with md.render output
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('small', {}, hint) : null);
  function toast(msg, kind) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = `show ${kind || ''}`;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (el.className = ''), kind === 'error' ? 7000 : 3000);
  }
  async function guard(fn) {
    try {
      return await fn();
    } catch (e) {
      toast(`${t('common.error')}: ${e.message}`, 'error');
      return undefined;
    }
  }
  const media = (id, rel) => `sslab://ws/candidates/${encodeURIComponent(id)}/${rel.split('/').map(encodeURIComponent).join('/')}`;
  const fmt = (n) => (n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-ext], a[href^="http"]');
    if (a) {
      e.preventDefault();
      api['app:openExternal'](a.getAttribute('href'));
    }
  });

  // The logo: a lens with a coral iris and a REC light. Same shapes as build/icon.png.
  const MARK = '<svg width="22" height="22" viewBox="0 0 100 100" aria-hidden="true"><rect x="2" y="2" width="96" height="96" rx="24" fill="#121318"/><circle cx="50" cy="52" r="29" fill="#1F2027" stroke="#fff" stroke-width="8"/><circle cx="50" cy="52" r="17" fill="#FF5A36"/><circle cx="50" cy="52" r="7.5" fill="#0A0A0A"/><circle cx="80" cy="20" r="6" fill="#FF5A36"/></svg>';

  // Previews: grids use the small bundled thumbnail; the full still and the clip come through
  // sslab://pv/ (bundled, cached or fetched from the preview address) when a source exists.
  const thumbOf = (pv) => (pv ? `sslab://pv/${pv.thumb || String(pv.image || '').replace(/^previews\/(.+)\.(jpg|png)$/, 'thumbs/$1.webp')}` : null);
  const fullOf = (rel) => `sslab://pv/${rel}`;
  const canFull = () => !!(state.settings && state.settings.previewSource);
  window.sslabPreview = { thumbOf, fullOf, canFull };

  // Helpers shared with lab.js.
  const S = { h, put, api, guard, toast, $view, state, setPage: (p) => setPage(p) };

  // ---------- navigation ----------
  const LEARN = ['cands', 'skills', 'scout'];
  function setPage(p) {
    if (p === 'learn') p = LEARN.includes(state.learnTab) ? state.learnTab : 'cands';
    if (LEARN.includes(p)) state.learnTab = p;
    state.page = p;
    localStorage.setItem('sslab.page', p);
    render();
  }
  document.querySelectorAll('#rail .nav').forEach((b) => b.addEventListener('click', () => setPage(b.dataset.page)));
  document.getElementById('lang').addEventListener('click', () => {
    window.i18n.toggle();
    render();
  });

  const isDev = () => !!(state.settings && state.settings.devMode);
  function applyMode() {
    document.body.classList.toggle('simple', !isDev());
  }

  function render() {
    applyMode();
    if (!['home', 'welcome', 'settings', 'library', 'lab', 'assets', ...LEARN].includes(state.page)) state.page = 'home';
    document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)));
    document.querySelectorAll('[data-tip]').forEach((el) => { el.title = t(el.dataset.tip); el.setAttribute('aria-label', t(el.dataset.tip)); });
    const navOf = LEARN.includes(state.page) ? 'learn' : state.page;
    document.querySelectorAll('#rail .nav').forEach((b) => { b.classList.toggle('active', b.dataset.page === navOf); b.setAttribute('aria-current', b.dataset.page === navOf ? 'page' : 'false'); });
    // 学技法: one tab, three steps (find on X → reverse → distill), shown as a sub-bar.
    const sub = document.getElementById('subnav');
    sub.hidden = navOf !== 'learn';
    if (!sub.hidden) put(sub, [['scout', 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M21 21l-5-5'], ['cands', 'M4 4h16v16H4zM4 9h16M9 9v11'], ['skills', 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3']].map(([pg, d], i) =>
      h('button', { class: `subtab ${state.page === pg ? 'on' : ''}`, 'aria-current': state.page === pg ? 'page' : 'false', onclick: () => setPage(pg) },
        h('span', { class: 'ico', html: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` }), t('learn.' + pg), i < 2 ? h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→') : null)));
    if (state.page !== 'lab') document.body.classList.remove('botopen');
    document.body.classList.toggle('learn', navOf === 'learn');
    document.documentElement.lang = window.i18n.lang;
    const noKey = state.settings && !state.settings.hasApiKey && state.settings.keySource === 'none';
    if (state.page === 'home' && noKey && !state.settings.onboarded && !state.skipWelcome) return renderWelcome();
    const pages = { assets: renderAssets, welcome: renderWelcome, home: renderHome, scout: renderScout, cands: renderCands, skills: renderSkills, library: state.libTab === 'remote' ? renderRemote : renderLibrary, settings: renderSettings, lab: () => window.renderLab(S) };
    (pages[state.page] || renderHome)();
  }

  // ---------- Home (simple mode): one input, a list of results ----------
  const ICON_CLIP = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M12.5 5.5 6.8 11.2a1.6 1.6 0 0 0 2.3 2.3l6-6a3.2 3.2 0 0 0-4.5-4.5l-6.2 6.2a4.8 4.8 0 0 0 6.8 6.8l5-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const ICON_GO = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const STAGE = { new: 'home.st.queued', downloading: 'home.st.download', downloaded: 'home.st.analyze', analyzing: 'home.st.analyze', analyzed: 'home.st.screen', screening: 'home.st.screen', screened: 'home.st.reverse', reversing: 'home.st.reverse' };

  const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;

  async function submitHome(payload) {
    const r = await guard(() => api['app:start'](payload));
    if (!r) return;
    if (r.kind === 'scout') {
      state.scout.running = true;
      state.scout.brief = payload.text;
      state.scout.lastLine = t('home.scoutStarting');
    }
    refreshHome();
  }

  function renderHome() {
    const s = state.settings || {};
    const noKey = !s.hasApiKey && s.keySource === 'none';
    let main;
    if (noKey) {
      const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
      // With an agent account the user's own agent directs from outside; the app itself has no model to call.
      main = s.accountMode === 'agent'
        ? h('div', { class: 'keycard nokey' },
          h('div', { class: 'botface idle', html: window.sslabBot ? window.sslabBot('idle', 40) : '' }),
          h('div', { class: 'grow' }, h('b', {}, tr('导演由你的 Agent 账户担任', 'Your agent account directs')), h('small', { class: 'muted' }, tr('在 Claude 或 Codex 里说，比如「在 SkillsLab 里新建一个 30 秒的短片实验」', 'Ask in Claude or Codex, e.g. “make a 30-second film experiment in SkillsLab”'))),
          h('button', { class: 'primary', onclick: () => setPage('settings') }, tr('查看连接', 'Connection')))
        : h('div', { class: 'keycard nokey' },
          h('div', { class: 'botface idle', html: window.sslabBot ? window.sslabBot('idle', 40) : '' }),
          h('b', { class: 'grow' }, tr('还没接上模型', 'No model connected yet')),
          h('button', { class: 'primary', onclick: () => setPage('welcome') }, tr('去连接', 'Connect')));
    } else {
      const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
      const mode = () => state.homeMode || 'make';
      const PH = { make: tr('说想拍的，例如：咖啡馆清晨，第一位客人', 'Say what to make, e.g. a café at dawn, the first customer'), learn: tr('贴一个视频链接，或拖进视频', 'Paste a video link, or drop a video') };
      const box = h('textarea', { id: 'homeinput', rows: 1, placeholder: PH[mode()], 'aria-label': PH[mode()] });
      box.value = state.homeDraft;
      const grow = () => {
        box.style.height = 'auto';
        box.style.height = Math.min(180, box.scrollHeight) + 'px';
      };
      const seg = h('div', { class: 'modeseg', role: 'group', 'aria-label': tr('模式', 'Mode') });
      const attach = h('button', { class: 'icon', 'aria-label': t('home.attach'), title: t('home.attach'), html: ICON_CLIP, onclick: () => guard(async () => { const c = await api['cand:addFile']({}); if (c) { state.homeMode = 'learn'; refreshHome(); } }) });
      const setMode = (m) => {
        state.homeMode = m;
        box.placeholder = PH[m];
        box.setAttribute('aria-label', PH[m]);
        attach.hidden = m !== 'learn';
        put(seg, [['make', tr('做片子', 'Make'), 'M23 7l-7 5 7 5zM1 5h15v14H1z'], ['learn', tr('学技法', 'Learn'), 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z']].map(([id, label, d]) =>
          h('button', { class: m === id ? 'on' : '', 'aria-pressed': String(m === id), onclick: () => { setMode(id); box.focus(); } },
            h('span', { class: 'ico', html: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` }), label)));
      };
      setMode(mode());
      const go = async () => {
        const text = box.value.trim();
        if (!text) return;
        state.homeDraft = '';
        box.value = '';
        grow();
        if (mode() === 'make' && !/^https?:\/\//i.test(text)) return window.labStart(S, text);
        await submitHome({ text });
      };
      box.addEventListener('input', () => {
        state.homeDraft = box.value;
        if (/^\s*https?:\/\//i.test(box.value) && mode() !== 'learn') setMode('learn');
        grow();
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          go();
        }
      });
      main = [
        h('div', { class: 'greet' }, h('div', { class: 'botface idle', html: window.sslabBot ? window.sslabBot('idle', 46) : '' }), h('div', { class: 'greetbubble' }, tr('今天拍点什么？', 'What are we making today?'))),
        h('div', { class: 'composer' }, seg, box, attach, h('button', { class: 'send', 'aria-label': t('home.go'), title: t('home.go'), html: ICON_GO, onclick: go })),
        h('div', { class: 'homealt' }, h('button', { class: 'linkish', onclick: () => window.labFootageStart && window.labFootageStart(S) },
          h('span', { class: 'ico', html: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6h20v12H2zM7 6v12M12 6v12M17 6v12"/></svg>' }),
          tr('用我拍的素材做片：选一批视频，加些技能，剪成 vlog 或别的', 'From my footage: pick videos, add skills, cut a vlog or anything else'))),
        h('div', { id: 'homecards', class: 'homecards' }),
      ];
      setTimeout(() => {
        grow();
        if (!document.activeElement || document.activeElement === document.body) box.focus();
      }, 0);
    }
    put($view, h('div', { class: 'home hub', id: 'home' },
      h('main', { class: 'homemain' }, main, h('div', { id: 'homedyn' }))));
    renderHomeCards();
    refreshHome();
  }

  // ---------- first run: connect a model gateway ----------
  const KEY_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 7a4 4 0 1 0-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 0 15 7z"/></svg>';
  const CAP = [['chat', 'M21 12a8 8 0 0 1-12 7l-6 2 2-6a8 8 0 1 1 16-3z', '对话', 'Chat'], ['image', 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6', '图像', 'Images'], ['video', 'M23 7l-7 5 7 5zM1 5h15v14H1z', '视频', 'Video'], ['listen', 'M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h-2', '听音', 'Listening']];
  const CAP_MISSING = { chat: ['没有对话模型：实验台和逆向用不了', 'No chat model: the Lab and Learn will not work'], image: ['没有图像模型：不出关键帧', 'No image model: no keyframes'], video: ['没有视频模型：不能出片', 'No video model: no clips'], listen: ['没有：跳过听音质检', 'None: sound QA is skipped'] };
  const prettyModel = (m) => ({ 'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'gpt-6.1-sol': 'GPT-6.1', 'gemini-3.1-pro-preview': 'Gemini 3.1 Pro', 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gpt-image-2.5-sunburst': 'GPT Image 2.5', 'doubao-seedance-2-5-260628': 'Seedance 2.5' }[m] || m);

  function renderWelcome() {
    const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
    const s = state.settings || {};
    const W = (state.welcome ||= { keys: [''], base: s.mediaBaseURL || s.defaultGateway || '', result: null, busy: false });
    const ico = (d, n = 20) => h('span', { class: 'ico', html: `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` });
    const r = W.result;
    const step2 = !!(r && r.ok);
    const say = W.busy ? tr('检查中…', 'Checking…') : step2 ? tr('连上了', 'Connected') : tr('先接上 MossHub', 'Connect MossHub first');
    let card;
    if (!step2) {
      const rows = W.keys.map((k, i) => {
        const inp = h('input', { type: 'password', value: k, placeholder: 'sk-…', autocomplete: 'off', spellcheck: 'false', 'aria-label': `Key ${i + 1}` });
        inp.addEventListener('input', () => { W.keys[i] = inp.value; });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) connect(); });
        const bad = r && r.keys && r.keys[i] && !r.keys[i].ok ? r.keys[i].error : '';
        return h('div', { class: 'wkey' },
          h('label', { class: `wfield ${bad ? 'bad' : ''}` }, inp,
            h('button', { class: 'wpaste', type: 'button', onclick: async () => { try { const t = await navigator.clipboard.readText(); if (t) { W.keys[i] = t.trim(); inp.value = W.keys[i]; } } catch {} } }, tr('粘贴', 'Paste')),
            W.keys.length > 1 ? h('button', { class: 'wpaste', type: 'button', 'aria-label': tr('删掉这个 Key', 'Remove this key'), onclick: () => { W.keys.splice(i, 1); renderWelcome(); } }, '×') : null),
          bad ? h('small', { class: 'werr' }, bad) : null);
      });
      const base = h('input', { type: 'text', value: W.base, placeholder: 'https://…/v1', 'aria-label': tr('接口地址', 'Endpoint') });
      base.addEventListener('input', () => { W.base = base.value; });
      const connect = () => guard(async () => {
        if (W.busy) return;
        W.busy = true; W.result = null; renderWelcome();
        try {
          const out = await api['settings:onboard']({ keys: W.keys.join('\n'), baseURL: W.base });
          if (out.settings) state.settings = out.settings;
          W.result = out;
          if (out.ok) W.model = out.model;
          else W.error = tr('这些 Key 都没连上', 'None of these keys worked');
        } catch (e) { W.error = e.message; } finally { W.busy = false; renderWelcome(); }
      });
      card = h('section', { class: 'wcard' },
        h('div', { class: 'whead' }, h('span', { class: 'ico', html: KEY_ICON }), h('b', {}, 'MossHub Key'), h('span', { class: 'grow' }), h('small', { class: 'muted' }, tr('可以填多个', 'one or more'))),
        rows,
        h('button', { class: 'wadd', type: 'button', onclick: () => { W.keys.push(''); renderWelcome(); } }, tr('+ 再加一个 Key', '+ Another key')),
        h('details', { class: 'wbase', open: !W.base }, h('summary', {}, W.base ? tr('接口地址 · 已填好', 'Endpoint · filled in') : tr('接口地址', 'Endpoint')), base),
        W.error && !W.busy ? h('p', { class: 'werr' }, W.error) : null,
        h('button', { class: 'wgo', disabled: W.busy, onclick: connect }, W.busy ? tr('检查中…', 'Checking…') : tr('连上', 'Connect')),
        h('div', { class: 'wlinks' },
          h('button', { class: 'linkish', onclick: () => { state.skipWelcome = true; setPage('settings'); } }, tr('用 Anthropic / OpenAI / Gemini 的 Key', 'Use an Anthropic / OpenAI / Gemini key')),
          h('button', { class: 'linkish', onclick: () => guard(async () => { state.settings = await api['settings:set']({ accountMode: 'agent', onboarded: true }); await api['agent:set']({ on: true }); setPage('settings'); }) }, tr('用我自己的 Claude 或 ChatGPT 账户', 'Use my own Claude or ChatGPT account')),
          h('button', { class: 'linkish', onclick: () => { state.skipWelcome = true; setPage('home'); } }, tr('稍后', 'Later'))));
    } else {
      const capCard = ([id, d, zh, en]) => {
        const have = r.caps[id] || [];
        return h('div', { class: `wcap ${have.length ? 'ok' : id === 'listen' ? 'soft' : 'no'}`, title: have.length ? have.join('、') : tr(...CAP_MISSING[id]) },
          ico(d, 22), h('b', {}, tr(zh, en)), h('small', {}, have.length ? have.map(prettyModel).slice(0, 2).join(' · ') : tr(...CAP_MISSING[id]).split('：')[0]));
      };
      card = h('section', { class: 'wcard' },
        h('div', { class: 'wcaps' }, CAP.map(capCard)),
        r.chat.length ? h('div', { class: 'wmodels' }, h('small', { class: 'muted' }, tr('导演用哪个模型', 'Director model')),
          h('div', { class: 'wchips' }, r.chat.slice(0, 5).map((m) => h('button', { class: `fchip big ${W.model === m ? 'on' : ''}`, 'aria-pressed': String(W.model === m), onclick: () => { W.model = m; renderWelcome(); } }, prettyModel(m))))) : null,
        h('div', { class: 'wkeys' }, r.keys.map((k) => h('div', { class: k.ok ? 'ok' : 'bad' }, h('i'), k.ok ? tr(`Key ${k.n} · ${k.models} 个模型`, `Key ${k.n} · ${k.models} models`) : `Key ${k.n} · ${k.error}`))),
        h('button', { class: 'wgo', onclick: () => guard(async () => {
          if (W.model && W.model !== state.settings.model) state.settings = await api['settings:set']({ model: W.model });
          state.welcome = null;
          setPage('home');
        }) }, tr('开始', 'Start')),
        h('div', { class: 'wlinks' }, h('button', { class: 'linkish', onclick: () => { W.result = null; renderWelcome(); } }, tr('换 Key', 'Change keys'))));
    }
    put($view, h('div', { class: 'welcome' },
      h('div', { class: 'greet' }, h('div', { class: `botface ${W.busy ? 'think' : step2 ? 'done' : 'talk'}`, html: window.sslabBot ? window.sslabBot(W.busy ? 'think' : step2 ? 'done' : 'talk', 46) : '' }), h('div', { class: 'greetbubble' }, say)),
      h('div', { class: 'wdots', 'aria-hidden': 'true' }, h('span', { class: 'on' }), h('span', { class: step2 ? 'on' : '' })),
      card));
    if (!step2) setTimeout(() => { const f = document.querySelector('.welcome .wfield input'); if (f && !f.value && document.activeElement === document.body) f.focus(); }, 0);
  }

  // Two doors with pictures: the latest experiment and the library.
  async function renderHomeCards() {
    const box = document.getElementById('homecards');
    if (!box) return;
    const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
    const [labs, cat] = await Promise.all([api['lab:list']().catch(() => []), api['lib:catalog']().catch(() => null)]);
    const last = (labs || [])[0];
    const pics = cat ? cat.skills.filter((x) => x.preview && x.preview.image).sort((a, b) => (b.preview.video ? 1 : 0) - (a.preview.video ? 1 : 0)).slice(0, 6) : [];
    const ico = (d) => h('span', { class: 'ico', html: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` });
    put(box,
      h('button', { class: 'door', onclick: () => setPage('lab') },
        h('div', { class: 'doorpic' }, last && last.poster ? h('img', { src: `sslab://ws/${last.poster}`, alt: '' }) : h('div', { class: 'ph' }, h('div', { class: 'botface big idle', html: window.sslabBot ? window.sslabBot('idle', 58) : '' })),
          last ? h('span', { class: 'doortag' }, `v${last.version || 1}`) : null,
          last && last.poster ? h('span', { class: 'doorplay', html: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z" fill="#fff"/></svg>' }) : null),
        h('div', { class: 'doorrow' }, ico('M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3'),
          h('b', {}, last ? tr(`继续：${last.title || last.brief || ''}`, `Continue: ${last.title || last.brief || ''}`) : tr('开始第一个实验', 'Start an experiment')))),
      h('button', { class: 'door', onclick: () => setPage('library') },
        h('div', { class: 'doorpic mosaic' }, pics.length ? pics.map((x) => h('img', { src: thumbOf(x.preview), alt: '' })) : h('div', { class: 'ph' })),
        h('div', { class: 'doorrow' }, ico('M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'), h('b', {}, tr('技能库', 'Skill library')), h('span', { class: 'muted' }, cat ? String(cat.skills.length) : ''))));
  }

  async function refreshHome() {
    const dyn = document.getElementById('homedyn');
    if (!dyn || state.page !== 'home') return;
    const [list, installedNames] = await Promise.all([guard(() => api['cand:list']()), guard(() => api['lib:installedNames']())]);
    const installed = new Set(installedNames || []);
    await Promise.all((list || []).filter((c) => c.cards && c.cards.length).map(async (c) => {
      const key = c.id + ':' + c.cards.length;
      if (state.cardCache[key]) return;
      const d = await guard(() => api['cand:get'](c.id));
      if (!d) return;
      const last = d.cardsData && d.cardsData[d.cardsData.length - 1];
      const f = d.analysisData && d.analysisData.frames && d.analysisData.frames[0];
      state.cardCache[key] = { card: last && last.card, frame: f && f.file };
    }));
    const sc = state.scout;
    const scoutRow = sc.running
      ? h('div', { class: 'scoutline', role: 'status' }, h('span', { class: 'dot on' }),
        h('span', { class: 'grow' }, h('b', {}, t('home.scouting')), ' ', sc.brief ? `「${sc.brief}」` : '', h('small', {}, sc.lastLine || '')),
        h('button', { class: 'ghost small', onclick: () => guard(() => api['scout:open']()) }, t('home.showBrowser')),
        h('button', { class: 'ghost small', onclick: () => guard(() => api['scout:stop']()) }, t('scout.stop')))
      : null;
    const askRow = sc.ask
      ? h('div', { class: 'askline', role: 'alert' }, h('span', { class: 'grow' }, sc.ask),
        h('button', { class: 'ghost small', onclick: () => guard(() => api['scout:open']()) }, t('home.showBrowser')),
        h('button', { class: 'primary small', onclick: () => guard(async () => { await api['scout:answer']('done'); sc.ask = null; refreshHome(); }) }, t('scout.answer')))
      : null;
    const items = (list || []).map((c) => resultCard(c, installed));
    state.homeEmpty = !items.length && !scoutRow && !askRow;
    const homeEl = document.getElementById('home');
    if (homeEl) homeEl.classList.toggle('empty', state.homeEmpty);
    put(dyn, scoutRow, askRow, items.length ? h('section', { class: 'results', 'aria-label': t('home.results') }, h('h2', { class: 'recent' }, t('home.recent')), items) : null);
  }

  function resultCard(c, installed) {
    const cache = c.cards && c.cards.length ? state.cardCache[c.id + ':' + c.cards.length] : null;
    const card = cache && cache.card;
    const src = c.source || {};
    const title = (card && card.title) || c.title || (src.author_handle ? '@' + src.author_handle : src.source_label || src.post_url || src.url || c.id);
    const thumb = cache && cache.frame ? h('img', { class: 'thumb', src: media(c.id, cache.frame), alt: '' }) : h('div', { class: 'thumb', 'aria-hidden': 'true' });
    const dur = c.analysis && c.analysis.duration;
    const segs = c.screen && !c.screen.skipped && c.screen.selected && c.screen.selected.length ? c.screen.selected : null;
    let under = null;
    if (c.busy || c.distilling) under = h('div', { class: 'bar', 'aria-hidden': 'true' });
    else if (segs && dur) {
      const strip = h('div', { class: 'segstrip', 'aria-label': t('home.segments') }, segs.map((g) => {
        const el = h('span', { title: `${mmss(g.start)}–${mmss(g.end)}${g.final != null ? ` · ${g.final}` : ''}` });
        el.style.left = `${(g.start / dur) * 100}%`;
        el.style.width = `${Math.max(1.5, ((g.end - g.start) / dur) * 100)}%`;
        return el;
      }));
      under = [strip, h('span', { class: 'segmeta' }, `${mmss(dur)} · ${t('home.picked').replace('{n}', segs.length)}`)];
    } else if (dur) under = h('span', { class: 'segmeta' }, mmss(dur));
    let body;
    let actions = [];
    let cls = 'result';
    if (c.skill) {
      cls += ' ready';
      body = h('p', { class: 'done' }, h('code', {}, c.skill));
      actions = [
        installed.has(c.skill)
          ? h('span', { class: 'installed' }, '✓ ' + t('home.installedLong'))
          : h('button', { class: 'primary small', onclick: () => guard(async () => { await api['skill:install'](c.skill); toast(t('home.installedToast')); refreshHome(); }) }, t('skills.install')),
        h('button', { class: 'ghost small', onclick: () => guard(async () => { const p = await api['skill:export'](c.skill); if (p) toast(p); }) }, t('skills.export')),
      ];
    } else if (c.distilling) {
      cls += ' busy';
      body = h('p', { class: 'progress' }, t('home.distilling'));
    } else if (c.status === 'error') {
      body = h('p', { class: 'err' }, c.error || t('common.error'));
      actions = [h('button', { class: 'ghost small', onclick: () => guard(async () => { await api['cand:run']({ id: c.id }); refreshHome(); }) }, t('home.retry'))];
    } else if (card && !c.busy) {
      cls += ' ready';
      body = [h('p', { class: 'oneline' }, card.one_line), h('p', { class: 'tags' }, (card.techniques || []).slice(0, 3).map((x) => x.name).join(' · '))];
      actions = state.feedbackFor === c.id ? [feedbackForm(c)] : [
        h('button', { class: 'primary small', onclick: (ev) => { ev.currentTarget.disabled = true; guard(async () => { await api['skill:fromCandidate']({ id: c.id }); refreshHome(); }); } }, t('home.approve')),
        h('button', { class: 'ghost small', onclick: () => { state.feedbackFor = c.id; refreshHome(); } }, t('home.notRight')),
      ];
    } else if (c.busy) {
      cls += ' busy';
      const pr = state.progress[c.id];
      body = h('p', { class: 'progress' }, t(STAGE[c.status] || 'home.st.queued') + (c.status === 'screening' && pr ? ` · ${pr}` : ''));
    } else {
      body = h('p', { class: 'progress' }, t('home.waiting'));
      actions = [h('button', { class: 'ghost small', onclick: () => guard(async () => { await api['cand:run']({ id: c.id }); refreshHome(); }) }, t('cand.reverse'))];
    }
    if (isDev()) actions.push(h('button', { class: 'ghost small', onclick: () => { state.selected = c.id; setPage('cands'); } }, t('home.details')));
    return h('article', { class: cls }, h('div', { class: 'thumbcol' }, thumb, under), h('div', { class: 'rbody' }, h('div', { class: 'rtitle' }, title), body, actions.length ? h('div', { class: 'ractions' }, actions) : null));
  }

  function feedbackForm(c) {
    const inp = h('input', { type: 'text', placeholder: t('home.feedbackPh'), 'aria-label': t('home.feedbackPh') });
    const submit = () => guard(async () => {
      if (!inp.value.trim()) return;
      await api['cand:run']({ id: c.id, steps: ['reverse'], feedback: inp.value.trim() });
      state.feedbackFor = null;
      refreshHome();
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) submit(); });
    setTimeout(() => inp.focus(), 0);
    return h('div', { class: 'feedback' }, inp, h('button', { class: 'primary small', onclick: submit }, t('home.redo')), h('button', { class: 'ghost small', onclick: () => { state.feedbackFor = null; refreshHome(); } }, t('home.cancel')));
  }

  // Drop a video anywhere on the home screen.
  document.addEventListener('dragover', (e) => {
    if (state.page !== 'home') return;
    e.preventDefault();
    document.body.classList.add('dragging');
  });
  document.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null) document.body.classList.remove('dragging');
  });
  document.addEventListener('drop', (e) => {
    document.body.classList.remove('dragging');
    if (state.page !== 'home') return;
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) submitHome({ filePath: api.pathForFile(f) });
  });

  // ---------- Scout ----------
  function renderScout() {
    const s = state.scout;
    const brief = h('textarea', { id: 'brief', rows: 3, placeholder: t('scout.briefPh') });
    brief.value = localStorage.getItem('sslab.brief') || '';
    brief.addEventListener('input', () => localStorage.setItem('sslab.brief', brief.value));
    const max = h('input', { type: 'number', min: 1, max: 30, value: (state.settings && state.settings.maxCandidates) || 6, class: 'narrow' });
    const noKey = state.settings && !state.settings.hasApiKey && state.settings.keySource === 'none';
    const logBox = h('div', { class: 'log', id: 'scoutlog' }, s.log.map(logLine));
    const head = h('header', { class: 'pagehead' }, h('h1', {}, t('scout.title')), h('p', {}, t('scout.sub')));
    const controls = h(
      'div',
      { class: 'card' },
      field(t('scout.brief'), brief),
      h(
        'div',
        { class: 'row' },
        field(t('scout.max'), max),
        h('div', { class: 'grow' }),
        h('button', { class: 'ghost', onclick: () => guard(() => api['scout:open']()) }, t('scout.login')),
        s.running
          ? h('button', { class: 'danger', onclick: () => guard(() => api['scout:stop']()) }, t('scout.stop'))
          : h(
              'button',
              {
                class: 'primary',
                disabled: noKey,
                onclick: () =>
                  guard(async () => {
                    s.log = [];
                    s.found = [];
                    s.usage = null;
                    await api['scout:start']({ brief: brief.value, maxCandidates: Number(max.value) });
                    s.running = true;
                    render();
                  }),
              },
              t('scout.start'),
            ),
      ),
      noKey ? h('p', { class: 'warn' }, t('scout.noKey')) : null,
    );
    const askPanel = s.ask
      ? h(
          'div',
          { class: 'card ask' },
          h('h3', {}, t('scout.ask')),
          h('p', {}, s.ask),
          (() => {
            const inp = h('input', { type: 'text', placeholder: t('scout.answerPh') });
            return h('div', { class: 'row' }, inp, h('button', { class: 'primary', onclick: () => guard(async () => { await api['scout:answer'](inp.value || 'done'); s.ask = null; render(); }) }, t('scout.answer')));
          })(),
        )
      : null;
    const found = h(
      'div',
      { class: 'card' },
      h('h3', {}, `${t('scout.found')} (${s.found.length})`),
      s.found.length
        ? h('ul', { class: 'found' }, s.found.map((c) => h('li', {}, h('a', { href: c.post_url }, `@${c.author_handle}`), ' — ', c.summary, h('br'), h('small', {}, c.technique_guess))))
        : h('p', { class: 'muted' }, '—'),
    );
    const status = h('div', { class: 'status' }, h('span', { class: `dot ${s.running ? 'on' : ''}` }), s.running ? t('scout.running') : t('scout.idle'), s.usage ? h('small', {}, ` · in ${fmt(s.usage.input + s.usage.cache_read + s.usage.cache_write)} / out ${fmt(s.usage.output)} tokens`) : null);
    put($view, head, controls, askPanel, h('div', { class: 'cols' }, h('div', { class: 'card grow' }, h('div', { class: 'row' }, h('h3', {}, t('scout.log')), h('div', { class: 'grow' }), status), logBox), found));
    logBox.scrollTop = logBox.scrollHeight;
  }

  function logLine(e) {
    const cls = { text: 'say', note: 'note', action: 'act', action_error: 'err', error: 'err', candidate: 'cand', ask_user: 'ask', done: 'done', status: 'st' }[e.type] || 'st';
    let txt = '';
    if (e.type === 'action') txt = `▸ ${e.name} ${e.input}`;
    else if (e.type === 'action_error') txt = `✕ ${e.name}: ${e.text}`;
    else if (e.type === 'candidate') txt = `★ @${e.candidate.author_handle} — ${e.candidate.summary}`;
    else if (e.type === 'done') txt = `✓ ${e.saved}`;
    else txt = e.text || e.question || '';
    return h('div', { class: `line ${cls}` }, txt);
  }

  // ---------- Candidates ----------
  async function renderCands() {
    const list = (await guard(() => api['cand:list']())) || [];
    const url = h('input', { type: 'text', placeholder: t('cands.urlPh') });
    const note = h('input', { type: 'text', placeholder: t('cands.note') });
    const add = h(
      'div',
      { class: 'addbar' },
      url,
      note,
      h('button', { class: 'primary', onclick: () => guard(async () => { const c = await api['cand:addUrl']({ url: url.value, note: note.value }); state.selected = c.id; renderCands(); }) }, t('cands.add')),
      h('button', { class: 'ghost', onclick: () => guard(async () => { const c = await api['cand:addFile']({ note: note.value }); if (c) { state.selected = c.id; renderCands(); } }) }, t('cands.file')),
    );
    const items = list.map((c) =>
      h(
        'button',
        { class: `item ${state.selected === c.id ? 'sel' : ''}`, onclick: () => { state.selected = c.id; renderCands(); } },
        h('div', { class: 'row' }, h('b', {}, c.title || (c.source.author_handle ? `@${c.source.author_handle}` : c.source.source_label || c.id)), h('div', { class: 'grow' }), c.review.approved ? h('span', { class: 'badge ok' }, '✓') : null, h('span', { class: `badge s-${c.status}` }, t('status.' + c.status))),
        h('small', {}, (c.source.summary || c.source.user_note || c.source.post_url || '').slice(0, 120)),
      ),
    );
    const left = h('aside', { class: 'list' }, items.length ? items : h('p', { class: 'muted pad' }, t('cands.empty')));
    const right = h('section', { class: 'detail', id: 'detail' }, h('p', { class: 'muted pad' }, t('cands.pick')));
    put($view, h('header', { class: 'pagehead' }, h('h1', {}, t('cands.title'))), add, h('div', { class: 'split' }, left, right));
    if (state.selected && list.some((c) => c.id === state.selected)) renderDetail(state.selected, right);
  }

  async function renderDetail(id, box) {
    const c = await guard(() => api['cand:get'](id));
    if (!c) return;
    const a = c.analysisData;
    const versions = c.cardsData || [];
    const vi = Math.min(state.candVersion[id] ?? versions.length - 1, versions.length - 1);
    const cur = versions[vi];
    const src = c.source;

    const actions = h(
      'div',
      { class: 'row actions' },
      c.busy
        ? h('button', { class: 'danger', onclick: () => guard(() => api['cand:stop'](id)) }, t('cand.stop'))
        : [
            !versions.length && c.media ? h('button', { class: 'primary', onclick: () => guard(async () => { await api['cand:run']({ id, steps: a ? ['reverse'] : ['analyze', 'reverse'] }); renderCands(); }) }, t('cand.reverse')) : null,
            h('button', { class: 'ghost', onclick: () => guard(async () => { await api['cand:run']({ id, steps: src.file ? ['analyze', 'reverse'] : ['fetch', 'analyze', 'reverse'] }); renderCands(); }) }, t('cand.rerun')),
          ],
      h('div', { class: 'grow' }),
      h('button', { class: 'ghost', onclick: () => api['cand:reveal'](id) }, t('cand.reveal')),
      h('button', { class: 'ghost danger-text', onclick: () => confirm(t('common.confirmDelete')) && guard(async () => { await api['cand:remove'](id); state.selected = null; renderCands(); }) }, t('cand.delete')),
    );

    const sourceCard = h(
      'div',
      { class: 'card' },
      h('h3', {}, t('cand.source')),
      src.post_url ? h('p', {}, h('a', { href: src.post_url }, src.post_url)) : src.url ? h('p', {}, h('a', { href: src.url }, src.url)) : h('p', {}, src.source_label || ''),
      src.post_text ? h('blockquote', {}, src.post_text) : null,
      src.why ? h('p', {}, h('b', {}, 'Why: '), src.why) : null,
      src.technique_guess ? h('p', {}, h('b', {}, 'Guess: '), src.technique_guess) : null,
      src.shared_prompt ? h('details', {}, h('summary', {}, 'Shared prompt'), h('pre', {}, src.shared_prompt)) : null,
      src.engagement ? h('p', { class: 'muted' }, [src.engagement.likes, src.engagement.reposts, src.engagement.views].filter(Boolean).join(' · ')) : null,
      c.error ? h('p', { class: 'warn' }, c.error) : null,
    );

    const videoCard = c.media
      ? h('div', { class: 'card media' }, h('video', { src: media(id, c.media.file), controls: true, preload: 'metadata', id: 'vid' }), a ? shotsBar(a) : null)
      : null;

    const framesCard = a && a.frames.length
      ? h(
          'div',
          { class: 'card' },
          h('h3', {}, `${t('cand.frames')} · ${a.duration}s · ${a.aspect} · ${a.shot_count} ${t('cand.shots')} · ${a.cuts_per_min}/min`),
          h('div', { class: 'frames' }, a.frames.map((f) => h('figure', { onclick: () => seek(f.t) }, h('img', { src: media(id, f.file), loading: 'lazy' }), h('figcaption', {}, `#${f.shot} · ${f.t.toFixed(1)}s`)))),
        )
      : null;

    const cardView = cur && cur.card ? renderCard(cur.card) : null;
    const versionBar = versions.length > 1
      ? h('div', { class: 'row' }, h('span', { class: 'muted' }, t('cand.version')), versions.map((v, i) => h('button', { class: `chip ${i === vi ? 'on' : ''}`, onclick: () => { state.candVersion[id] = i; renderDetail(id, box); } }, `v${v.v}`)))
      : null;

    const review = c.review || {};
    let rating = review.rating || 0;
    const stars = h('div', { class: 'stars' });
    const drawStars = () => stars.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', { class: n <= rating ? 'on' : '', onclick: () => { rating = n; drawStars(); } }, '★')));
    drawStars();
    const approve = h('input', { type: 'checkbox' });
    approve.checked = !!review.approved;
    const notes = h('textarea', { rows: 3 });
    notes.value = review.notes || '';
    const saveReview = () => api['cand:review']({ id, rating: rating || null, approved: approve.checked, notes: notes.value });
    const reviewCard = versions.length
      ? h(
          'div',
          { class: 'card review' },
          h('h3', {}, t('cand.review')),
          h('div', { class: 'row' }, h('span', {}, t('cand.rating')), stars, h('label', { class: 'check' }, approve, t('cand.approve'))),
          field(t('cand.notes'), notes),
          h(
            'div',
            { class: 'row' },
            h('button', { class: 'primary', onclick: () => guard(async () => { await saveReview(); toast(t('common.saved')); renderCands(); }) }, t('cand.save')),
            h('button', { class: 'ghost', disabled: c.busy, onclick: () => guard(async () => { await saveReview(); if (!notes.value.trim()) throw new Error(t('cand.notes')); await api['cand:run']({ id, steps: ['reverse'], feedback: notes.value }); renderCands(); }) }, t('cand.revise')),
          ),
        )
      : null;

    const draftCard = cur && cur.draftText ? h('div', { class: 'card' }, h('details', {}, h('summary', {}, t('cand.draft')), h('div', { class: 'md', html: window.md.render(cur.draftText) }))) : null;

    put(box, actions, h('div', { class: 'cols top' }, h('div', { class: 'grow' }, videoCard, sourceCard), h('div', { class: 'side' }, reviewCard)), screenCard(c.screenData, a), framesCard, versionBar, cardView, draftCard);
  }

  // Developer view of segment screening: coarse score per window, then the fine pass.
  function screenCard(sc, a) {
    if (!sc) return null;
    if (sc.skipped) return h('div', { class: 'card' }, h('h3', {}, t('cand.screen')), h('p', { class: 'muted' }, t('cand.screenShort')));
    const dur = sc.duration || (a && a.duration) || 1;
    const sel = sc.selected || [];
    const lane = h('div', { class: 'winlane' }, (sc.windows || []).map((w, i) => {
      const score = w.coarse && w.coarse.score;
      const el = h('button', { class: 'win', title: `${w.start}–${w.end}s · ${score ?? '—'} · ${(w.coarse && (w.coarse.why || w.coarse.error)) || ''}`, onclick: () => seek(w.start + 0.05) }, score ?? '—');
      el.style.left = `${(w.start / dur) * 100}%`;
      el.style.width = `${((w.end - w.start) / dur) * 100}%`;
      el.style.background = score == null ? 'var(--panel2)' : `rgba(10,10,10,${0.04 + (score / 10) * 0.3})`;
      el.style.top = i % 2 ? '24px' : '0';
      return el;
    }));
    const selLane = h('div', { class: 'sellane' }, sel.map((g) => {
      const el = h('span', { class: 'selbar', title: `${g.start}–${g.end}s` });
      el.style.left = `${(g.start / dur) * 100}%`;
      el.style.width = `${((g.end - g.start) / dur) * 100}%`;
      return el;
    }));
    const dims = [['cinematic', 'dim.cinematic'], ['emotion_narrative', 'dim.emotion'], ['completeness', 'dim.complete'], ['distinctiveness', 'dim.distinct'], ['reproducibility', 'dim.repro']];
    const rows = (sc.fine || []).slice().sort((x, y) => (y.final || 0) - (x.final || 0)).map((f) => {
      const picked = sel.some((g) => g.start === f.start && g.end === f.end);
      return h('tr', { class: picked ? 'picked' : '', onclick: () => seek(f.start + 0.05) },
        h('td', {}, picked ? '★' : ''), h('td', { class: 'mono' }, `${mmss(f.start)}–${mmss(f.end)}`), h('td', { class: 'mono' }, f.final ?? '—'),
        dims.map(([k]) => h('td', { class: 'mono' }, f.scores ? f.scores[k] : '—')),
        h('td', { class: 'nowrap' }, f.role || ''), h('td', { class: 'techcell' }, h('div', {}, f.technique || f.error || ''), f.why ? h('small', {}, f.why) : null));
    });
    return h('div', { class: 'card' },
      h('h3', {}, `${t('cand.screen')} · ${sc.model} · ${t('cand.window')} ${sc.window}s / ${t('cand.stride')} ${sc.stride}s · ${sc.usage ? sc.usage.calls : 0} ${t('cand.calls')}`),
      h('div', { class: 'lanes' }, lane, selLane),
      h('table', { class: 'shottable' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, t('cand.segment')), h('th', {}, t('cand.total')), dims.map(([, l]) => h('th', {}, t(l))), h('th', {}, t('cand.role')), h('th', {}, `${t('cand.techShort')} · ${t('cand.reason')}`))), h('tbody', {}, rows)));
  }

  function seek(time) {
    const v = document.getElementById('vid');
    if (v) {
      v.currentTime = time;
      v.play().catch(() => {});
    }
  }

  function shotsBar(a) {
    const bar = h('div', { class: 'shots' });
    for (const s of a.shots) {
      bar.append(h('button', { style: `flex:${Math.max(0.2, s.dur)}`, title: `#${s.idx} ${s.start}–${s.end}s`, onclick: () => seek(s.start + 0.05) }, String(s.idx)));
    }
    return bar;
  }

  function renderCard(k) {
    const list = (xs) => h('ul', {}, (xs || []).map((x) => h('li', {}, x)));
    return h(
      'div',
      { class: 'card cardview' },
      h('h2', {}, k.title),
      h('p', { class: 'lead' }, k.one_line),
      h('div', { class: 'kv' }, h('span', {}, `${k.format.aspect} · ${k.format.duration_s}s · ${k.format.shot_count} shots`), h('span', {}, k.format.pace)),
      h('h3', {}, t('cand.structure')),
      h('p', {}, h('b', {}, 'Hook: '), k.hook),
      h('p', { class: 'beats' }, (k.structure || []).join('  →  ')),
      h('h3', {}, t('cand.techniques')),
      h('div', { class: 'techs' }, (k.techniques || []).map((x) => h('div', { class: 'tech' }, h('b', {}, x.name, x.transferable ? '' : ' ·'), h('p', {}, x.how), x.evidence_shots && x.evidence_shots.length ? h('small', {}, `shots ${x.evidence_shots.join(', ')}`) : null))),
      h('h3', {}, t('cand.shots')),
      h('table', { class: 'shottable' }, h('thead', {}, h('tr', {}, ['#', 's', 'size', 'angle', 'camera', 'action', 'light', 'in', 'prompt'].map((x) => h('th', {}, x)))), h('tbody', {}, (k.shots || []).map((s) => h('tr', { onclick: () => seek(s.start_s + 0.05) }, h('td', {}, s.idx), h('td', {}, `${s.start_s.toFixed(1)}–${s.end_s.toFixed(1)}`), h('td', {}, s.shot_size), h('td', {}, s.angle), h('td', {}, s.camera_move), h('td', {}, s.subject_action), h('td', {}, s.lighting), h('td', {}, s.transition_in), h('td', { class: 'prompt' }, s.reconstruction_prompt))))),
      h('h3', {}, t('cand.prompts')),
      (k.skill_draft.prompt_templates || []).map((p) => h('div', { class: 'tpl' }, h('b', {}, p.name), h('pre', {}, p.template))),
      h('h3', {}, t('cand.plan')),
      list(k.reproduction_plan),
      h('h3', {}, t('cand.tools')),
      h('p', {}, `${(k.tool_guess.models || []).join(', ')} — ${k.tool_guess.pipeline} (${k.tool_guess.confidence})`),
      h('h3', {}, t('cand.unknown')),
      list(k.uncertainties),
    );
  }

  // ---------- Distill & my skills ----------
  async function renderSkills() {
    const [list, mine] = await Promise.all([guard(() => api['cand:list']()), guard(() => api['skill:list']())]);
    const usable = (list || []).filter((c) => c.cards && c.cards.length);
    const picks = new Set(usable.filter((c) => c.review && c.review.approved).map((c) => c.id));
    const intent = h('textarea', { rows: 2 });
    const target = h('select', {}, h('option', { value: '' }, t('skills.new')), (mine || []).map((s) => h('option', { value: s.name }, `${t('skills.update')}: ${s.name}`)));
    const rows = usable.map((c) => {
      const cb = h('input', { type: 'checkbox' });
      cb.checked = picks.has(c.id);
      cb.addEventListener('change', () => (cb.checked ? picks.add(c.id) : picks.delete(c.id)));
      return h('label', { class: 'pick' }, cb, h('span', {}, c.source.author_handle ? `@${c.source.author_handle}` : c.source.source_label || c.id), h('small', {}, `${c.review.rating ? '★'.repeat(c.review.rating) : ''} ${c.review.approved ? '✓' : ''} ${(c.source.summary || '').slice(0, 90)}`));
    });
    const btn = h('button', { class: 'primary' }, t('skills.distill'));
    btn.addEventListener('click', () =>
      guard(async () => {
        btn.disabled = true;
        btn.textContent = '…';
        try {
          const r = await api['skill:distill']({ ids: [...picks], userNote: intent.value, updateName: target.value || null });
          toast(`${t('common.done')}: ${r.name}`);
          renderSkills();
        } finally {
          btn.disabled = false;
          btn.textContent = t('skills.distill');
        }
      }),
    );
    const distillCard = h(
      'div',
      { class: 'card' },
      h('h3', {}, t('skills.pick')),
      rows.length ? h('div', { class: 'picks' }, rows) : h('p', { class: 'muted' }, t('skills.noApproved')),
      field(t('skills.intent'), intent),
      h('div', { class: 'row' }, target, h('div', { class: 'grow' }), btn),
    );
    const mineCards = (mine || []).map((s) =>
      h(
        'div',
        { class: 'card skill' },
        h('div', { class: 'row' }, h('h3', {}, s.name), s.provenance ? h('span', { class: 'badge' }, `v${s.provenance.version}`) : null, h('div', { class: 'grow' }),
          h('button', { class: 'primary', onclick: () => guard(async () => toast(`${t('skills.installed')} ${await api['skill:install'](s.name)}`)) }, t('skills.install')),
          h('button', { class: 'ghost', onclick: () => guard(async () => { const p = await api['skill:export'](s.name); if (p) toast(p); }) }, t('skills.export')),
          h('button', { class: 'ghost', onclick: () => api['skill:reveal'](s.name) }, t('skills.reveal')),
          h('button', { class: 'ghost danger-text', onclick: () => confirm(t('common.confirmDelete')) && guard(async () => { await api['skill:delete'](s.name); renderSkills(); }) }, t('skills.delete'))),
        s.provenance && s.provenance.sources ? h('p', { class: 'muted' }, s.provenance.sources.map((x) => (x.author ? '@' + x.author : x.title)).join(' · ')) : null,
        h('details', {}, h('summary', {}, 'SKILL.md'), h('div', { class: 'md', html: window.md.render(s.skill_md) })),
      ),
    );
    put($view, 
      h('header', { class: 'pagehead' }, h('h1', {}, t('skills.title')), h('p', {}, t('skills.sub'))),
      distillCard,
      h('h2', { class: 'section' }, t('skills.mine')),
      mineCards.length ? mineCards : h('p', { class: 'muted' }, t('skills.none')),
    );
  }

  // ---------- Assets: characters, settings and props kept across experiments; films collected ----------
  async function renderAssets() {
    const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
    const ico = (d, n = 16) => h('span', { class: 'ico', html: `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` });
    const kind = state.assetKind || 'character';
    const KINDS = [['character', tr('角色', 'Characters')], ['setting', tr('场景', 'Settings')], ['prop', tr('道具', 'Props')], ['film', tr('成片', 'Films')]];
    const [items, counts] = await Promise.all([api['assets:list']({ kind }).catch(() => []), Promise.all(KINDS.map(([k]) => api['assets:list']({ kind: k }).then((x) => x.length).catch(() => 0)))]);
    const wsUrl = (rel) => (rel ? `sslab://ws/${rel.split('/').map(encodeURIComponent).join('/')}` : null);
    const mainRef = (a) => ((a.refs || []).find((r) => r.main) || (a.refs || [])[0])?.file;
    let sel = items.find((x) => x.id === state.assetSel) || items[0];
    const grid = h('div', { class: 'assetgrid' });
    const detail = h('aside', { class: 'assetdetail', 'aria-label': tr('详情', 'Details') });
    const busy = (btn, label, fn) => guard(async () => { const old = btn.textContent; btn.disabled = true; btn.textContent = label; try { await fn(); } finally { btn.disabled = false; btn.textContent = old; } });
    const showDetail = (a) => {
      if (!a) return put(detail, h('p', { class: 'muted' }, kind === 'film' ? tr('还没有成片', 'No films yet') : tr('还没有资产：点「新建」，或在实验里把角色、场景存进来', 'Nothing yet: make one, or save characters and settings from an experiment')));
      if (kind === 'film') {
        return put(detail, h('video', { src: wsUrl(a.file), poster: wsUrl(a.poster), controls: true, class: 'assetvideo' }), h('b', {}, a.name), h('small', { class: 'muted' }, `v${a.version || 1}`),
          h('button', { class: 'primary', onclick: () => { localStorage.setItem('sslab.lab', a.id); setPage('lab'); } }, tr('打开这个实验', 'Open the experiment')));
      }
      const field = (k, label, rows = 2) => { const t = h('textarea', { rows, 'aria-label': label }); t.value = a[k] || ''; t.addEventListener('change', () => guard(async () => { await api['assets:save']({ id: a.id, [k]: t.value }); })); return h('label', { class: 'afield' }, h('small', { class: 'muted' }, label), t); };
      const refs = h('div', { class: 'arefs' }, (a.refs || []).map((r) => h('button', { class: `aref ${r.main ? 'main' : ''}`, title: r.main ? tr('主参考图', 'Main reference') : tr('设为主参考图', 'Make main'), onclick: () => guard(async () => { await api['assets:setMain'](a.id, r.file); renderAssets(); }) }, h('img', { src: wsUrl(r.file), alt: '' }))),
        h('button', { class: 'aref add', 'aria-label': tr('加参考图', 'Add a reference'), onclick: () => guard(async () => { await api['assets:addRef'](a.id, {}); renderAssets(); }) }, '+'));
      const outfits = kind === 'character' ? h('div', { class: 'afield' }, h('small', { class: 'muted' }, tr('服装', 'Outfits')),
        h('div', { class: 'chips' }, (a.outfits || []).map((o, i) => h('button', { class: `c ${o.default ? 'keep' : ''}`, title: o.look, onclick: () => guard(async () => { await api['assets:save']({ id: a.id, outfits: a.outfits.map((x, j) => ({ ...x, default: j === i })) }); renderAssets(); }) }, `${o.name || tr('服装', 'Outfit')}${o.default ? tr('（默认）', ' (default)') : ''}`)),
          h('button', { class: 'c addc', onclick: () => { const look = prompt(tr('这套服装（颜色、材质、配饰）', 'This outfit (colours, materials, accessories)')); if (look) guard(async () => { await api['assets:save']({ id: a.id, outfits: [...(a.outfits || []), { name: look.slice(0, 8), look, default: !(a.outfits || []).length }] }); renderAssets(); }); } }, tr('+ 服装', '+ Outfit')))) : null;
      const sheetBtn = h('button', { class: 'ghost' }, kind === 'character' ? tr('画定妆照', 'Draw a reference sheet') : tr('画参考图', 'Draw a reference'));
      sheetBtn.addEventListener('click', () => busy(sheetBtn, tr('画图中…', 'Drawing…'), async () => { await api['assets:sheet'](a.id); renderAssets(); }));
      const fillBtn = h('button', { class: 'ghost', disabled: !(a.refs || []).length }, tr('看图补全', 'Fill in from the picture'));
      fillBtn.addEventListener('click', () => busy(fillBtn, tr('看图中…', 'Looking…'), async () => { await api['assets:describe'](a.id); renderAssets(); }));
      const lab = localStorage.getItem('sslab.lab');
      put(detail,
        mainRef(a) ? h('img', { class: 'amain', src: wsUrl(mainRef(a)), alt: a.name }) : h('div', { class: 'amain ph' }, ico(kind === 'character' ? 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21c0-4 4-6 8-6s8 2 8 6' : 'M3 4h18v16H3z', 28)),
        refs,
        (() => { const n = h('input', { value: a.name || '', placeholder: tr('名字', 'Name'), 'aria-label': tr('名字', 'Name'), class: 'aname' }); n.addEventListener('change', () => guard(async () => { await api['assets:save']({ id: a.id, name: n.value }); renderAssets(); })); return n; })(),
        kind === 'character' ? [field('role', tr('身份', 'Role'), 1), field('identity', tr('外貌（不会变）', 'Fixed look')), outfits, field('voice', tr('声音', 'Voice'), 1)] : field('look', tr('样子', 'Look'), 3),
        h('small', { class: 'muted' }, (a.usedIn || []).length ? tr(`用在 ${a.usedIn.length} 个实验`, `Used in ${a.usedIn.length} experiments`) : tr('还没用过', 'Not used yet')),
        h('div', { class: 'row wrap' }, fillBtn, sheetBtn,
          kind === 'character' && lab ? h('button', { class: 'primary', onclick: () => guard(async () => { await api['lab:castFromAsset'](lab, { asset: a.id }); toast(tr(`${a.name} 进了当前实验`, `${a.name} joined the current experiment`)); }) }, tr('用在当前实验', 'Use in current experiment')) : null,
          h('button', { class: 'ghost danger-text', onclick: () => confirm(tr(`删掉「${a.name}」？`, `Delete "${a.name}"?`)) && guard(async () => { await api['assets:remove'](a.id); state.assetSel = null; renderAssets(); }) }, tr('删除', 'Delete'))));
    };
    put(grid, items.map((a) => {
      const img = kind === 'film' ? a.poster : mainRef(a);
      const el = h('button', { class: `assetcard ${sel && sel.id === a.id ? 'sel' : ''}`, onclick: () => { state.assetSel = a.id; sel = a; grid.querySelectorAll('.assetcard').forEach((c) => c.classList.toggle('sel', c === el)); showDetail(a); } },
        img ? h('img', { src: wsUrl(img), alt: '', loading: 'lazy' }) : h('div', { class: 'ph' }),
        h('b', {}, a.name || tr('未命名', 'Untitled')),
        h('small', { class: 'muted' }, kind === 'film' ? `v${a.version || 1}` : a.role || (a.usedIn || []).length ? tr(`${a.role || ''}${a.role && a.usedIn?.length ? ' · ' : ''}${a.usedIn?.length ? `${a.usedIn.length} 个实验` : ''}`, `${a.role || ''} ${a.usedIn?.length || ''}`) : tr('草稿', 'Draft')));
      return el;
    }));
    const create = (fromImage) => guard(async () => {
      const a = await api['assets:save']({ kind, name: '' });
      state.assetSel = a.id;
      if (fromImage) { await api['assets:addRef'](a.id, {}); if (kind === 'character') await api['assets:describe'](a.id).catch(() => null); }
      renderAssets();
    });
    put($view, h('div', { class: 'assetpage' },
      h('div', { class: 'assethead' }, h('div', {}, h('h1', {}, tr('资产', 'Assets')), h('p', { class: 'muted' }, tr('角色、场景、道具跨实验复用；成片自动收在这里', 'Characters, settings and props reused across experiments; films collected here'))), h('div', { class: 'grow' }),
        kind === 'film' ? null : h('button', { class: 'ghost', onclick: () => create(true) }, tr('从图片新建', 'From a picture')),
        kind === 'film' ? null : h('button', { class: 'primary', onclick: () => create(false) }, tr('+ 新建', '+ New'))),
      h('div', { class: 'assettabs', role: 'tablist' }, KINDS.map(([k, label], i) => h('button', { role: 'tab', 'aria-selected': String(k === kind), class: k === kind ? 'on' : '', onclick: () => { state.assetKind = k; state.assetSel = null; renderAssets(); } }, label, ' ', h('span', { class: 'muted' }, String(counts[i]))))),
      h('div', { class: 'assetbody' }, h('div', { class: 'assetmain' }, grid), detail)));
    showDetail(sel);
  }

  // ---------- Library ----------
  // A short display title from a skill description: the part before the first ：/（/。.
  const skillTitle = (s) => {
    if (s.title) return s.title;
    const d = String(s.description || '').replace(/^（草稿）/, '');
    const m = d.match(/^(.{2,40}?)(?:\s\/\s|（|：|:|。)/);
    return (m ? m[1] : d.slice(0, 24)).trim() || s.name;
  };
  const skillBlurb = (s) => s.blurb || String(s.description || '').replace(/^[^：:]{0,60}[：:]/, '').replace(/当用户提到.*$/, '').trim().slice(0, 120);

  async function importSkills(paths) {
    const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
    const ids = await guard(() => api['skill:import']({ paths }));
    if (!ids || !ids.length) return;
    toast(tr(`导入 ${ids.length} 个技能，正在分类`, `Imported ${ids.length}; filing them`));
    state.libPack = 'mine';
    state.libTarget = 'all';
    state.libSel = `mine:${ids[0].slice(5)}`;
    state.libFacet = {};
    renderLibrary();
  }

  // Labels of one of My skills, as toggles over the library vocabulary. Saving pins them.
  function editLabels(cat, x) {
    const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
    const cur = Object.fromEntries(Object.keys(cat.taxonomy).map((k) => [k, new Set((x.labels && x.labels[k]) || [])]));
    const body = Object.entries(cat.taxonomy).map(([k, tx]) => h('div', { class: 'lfacet' }, h('span', { class: 'flabel' }, tx.zh),
      h('div', { class: 'lvals' }, tx.values.map((v) => {
        const b = h('button', { class: `chip small ${cur[k].has(v) ? 'on' : ''}`, 'aria-pressed': String(cur[k].has(v)), onclick: () => { if (cur[k].has(v)) cur[k].delete(v); else if (cur[k].size < 4) cur[k].add(v); b.classList.toggle('on', cur[k].has(v)); b.setAttribute('aria-pressed', String(cur[k].has(v))); } }, k === 'stage' && cat.stageNames ? cat.stageNames[v] || v : v);
        return b;
      }))));
    const target = h('select', { 'aria-label': tr('技能大类', 'Skill category') }, h('option', { value: 'director' }, tr('导演技能', 'Director skills')), h('option', { value: 'remotion' }, tr('Remotion 动画技能', 'Remotion animation skills')));
    target.value = x.target || 'director';
    const dlg = h('dialog', { class: 'labeldlg', 'aria-label': tr('改分类', 'Edit labels') },
      h('h3', {}, x.title || x.name), h('label', {}, tr('技能大类', 'Skill category'), target), body,
      h('div', { class: 'row' }, h('div', { class: 'grow' }), h('button', { class: 'ghost', onclick: () => dlg.close() }, tr('取消', 'Cancel')),
        h('button', { class: 'primary', onclick: () => guard(async () => { await api['skill:setLabels']({ name: x.name, target: target.value, labels: Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, [...v]])) }); dlg.close(); renderLibrary(); }) }, tr('保存', 'Save'))));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  async function renderLibrary() {
    const [cat, installed] = await Promise.all([guard(() => api['lib:catalog']()), guard(() => api['lib:installedNames']())]);
    if (!cat) return;
    const classifying = new Set(cat.classifying || []);
    const inst = new Set(installed || []);
    const lang = window.i18n.lang;
    const tr = (zh, en) => (lang === 'en' ? en : zh);
    const res = (p) => `sslab://res/${p}`;
    state.libFacet = state.libFacet || {};
    const q = h('input', { type: 'search', placeholder: tr('搜技能、技法或效果，例如：子弹时间、口播钩子、BGM 卡点', t('lib.search')), value: state.libQuery || '', 'aria-label': t('lib.search') });
    const targetRow = h('div', { class: 'packtabs', role: 'tablist', 'aria-label': tr('技能大类', 'Skill category') });
    const tabsRow = h('div', { class: 'packtabs', role: 'tablist' });
    const facetRow = h('div', { class: 'facets' });
    const grid = h('div', { class: 'skillgrid previewgrid' });
    const detail = h('aside', { class: 'skilldetail', 'aria-label': t('lib.files') });
    const more = h('div', { class: 'moregrid' });
    const libbody = h('div', { class: 'libbody' }, h('div', {}, grid, more), detail);
    // 3D 长视频 gets its own workspace (longform3d.js) in place of the facets, grid and detail.
    const lfHost = h('div', { class: 'lfhost', hidden: true });
    let lfView = null;
    const isLongform = () => (state.libPack || 'all') === '3d-long-video' && typeof window.renderLongform3D === 'function';
    let limit = 60;
    const packName = (id) => {
      const p = cat.packs.find((x) => x.id === id);
      return p ? (p.title[lang] || p.title.en).replace(/（.*$|\s\(.*$/, '') : id;
    };
    const tax = cat.taxonomy || {};
    const facetKeys = ['use', 'craft', 'look', 'pipe'].filter((k) => tax[k]);
    const matches = (x, skip) => {
      const needle = q.value.trim().toLowerCase();
      const pack = state.libPack || 'all';
      if (state.libTarget && state.libTarget !== 'all' && x.target !== state.libTarget) return false;
      if (pack !== 'all' && x.pack !== pack) return false;
      if (needle && !`${x.title || ''} ${x.blurb || ''} ${x.name} ${x.description}`.toLowerCase().includes(needle)) return false;
      for (const k of facetKeys) if (k !== skip && state.libFacet[k] && !(x.labels && (x.labels[k] || []).includes(state.libFacet[k]))) return false;
      return true;
    };
    const card = (x) => {
      const pv = x.preview;
      let vid = null;
      const thumb = h('div', { class: `thumb ${pv && pv.ratio === '9:16' ? 'tall' : ''}` },
        pv && pv.image ? h('img', { src: thumbOf(pv), alt: '', loading: 'lazy' }) : h('div', { class: 'ph' }, skillTitle(x).slice(0, 2)),
        pv && pv.video && canFull() ? h('span', { class: 'badge play' }, tr('视频', 'video')) : null);
      const el = h('button', {
        class: `skillcard pcard ${state.libSel === x.path ? 'sel' : ''}`,
        onclick: () => { state.libSel = x.path; grid.querySelectorAll('.pcard').forEach((c) => c.classList.toggle('sel', c === el)); showLib(x); },
        onmouseenter: () => { if (pv && pv.video && canFull() && !vid) { vid = h('video', { src: fullOf(pv.video), muted: true, loop: true, autoplay: true, playsinline: true }); vid.muted = true; thumb.append(vid); } },
        onmouseleave: () => { if (vid) { vid.remove(); vid = null; } },
      },
        thumb,
        h('span', { class: 'kind' }, packName(x.pack), x.level === '进阶' ? ' · ' + tr('进阶', 'advanced') : ''),
        h('b', {}, skillTitle(x)),
        h('span', { class: 'blurb' }, skillBlurb(x)),
        h('span', { class: 'tags' }, [...((x.labels && x.labels.use) || []), ...((x.labels && x.labels.craft) || [])].slice(0, 3).map((g) => h('span', {}, g)),
          inst.has(x.name) ? h('span', { class: 'installed' }, '✓') : null,
          classifying.has(x.name) && x.pack === 'mine' ? h('span', { class: 'filing' }, tr('分类中', 'filing')) : null));
      return el;
    };
    const draw = () => {
      state.libQuery = q.value;
      const pack = state.libPack || 'all';
      const target = state.libTarget || 'all';
      put(targetRow, [['all', tr('全部技能', 'All skills')], ['director', tr('导演技能', 'Director skills')], ['remotion', tr('Remotion 动画技能', 'Remotion animation skills')]].map(([id, label]) =>
        h('button', { role: 'tab', 'aria-selected': String(id === target), class: id === target ? 'on' : '', onclick: () => { state.libTarget = id; state.libPack = 'all'; state.libFacet = {}; state.libSel = null; put(detail); limit = 60; draw(); } }, `${label} · ${id === 'all' ? cat.skills.length : cat.skills.filter(s => s.target === id).length}`)));
      const group = cat.skills.filter(s => target === 'all' || s.target === target);
      const counts = { all: group.length };
      group.forEach((x) => { counts[x.pack] = (counts[x.pack] || 0) + 1; });
      put(tabsRow, [['all', t('lib.all')], ...[...cat.packs].filter((p) => counts[p.id]).sort((a, b) => (b.id === 'mine') - (a.id === 'mine') || (b.id === '3d-long-video') - (a.id === '3d-long-video') || (counts[b.id] || 0) - (counts[a.id] || 0)).map((p) => [p.id, packName(p.id)])].map(([id, label]) =>
        h('button', { role: 'tab', 'aria-selected': String(pack === id), class: pack === id ? 'on' : '', onclick: () => { state.libPack = id; limit = 60; draw(); } }, label, ' ', h('span', {}, String(counts[id] || 0)))));
      const lf = isLongform();
      facetRow.hidden = lf;
      libbody.hidden = lf;
      lfHost.hidden = !lf;
      if (lf) {
        const items = cat.skills.filter((x) => x.pack === '3d-long-video' && (target === 'all' || x.target === target));
        if (lfView) lfView.update({ items, query: q.value });
        else {
          put(detail);
          lfView = window.renderLongform3D({ S, cat, items, inst, query: q.value, tr, skillTitle, skillBlurb, thumbOf, fullOf, canFull });
          put(lfHost, lfView.el);
        }
        return;
      }
      const leaving = !!lfView;
      if (lfView) { lfView.destroy(); lfView = null; put(lfHost); }
      const shown = state.libFacetOpen ? facetKeys : facetKeys.filter((k) => k === 'use' || state.libFacet[k]);
      put(facetRow, shown.map((k) => {
        const n = {};
        cat.skills.forEach((x) => { if (matches(x, k)) ((x.labels && x.labels[k]) || []).forEach((v) => { n[v] = (n[v] || 0) + 1; }); });
        const vals = tax[k].values.filter((v) => n[v] || state.libFacet[k] === v);
        if (!vals.length) return null;
        return h('div', { class: 'facet' }, h('span', { class: 'flabel' }, tax[k].zh),
          vals.map((v) => h('button', { class: `chip small ${state.libFacet[k] === v ? 'on' : ''}`, title: String(n[v] || 0), onclick: () => { state.libFacet[k] = state.libFacet[k] === v ? null : v; limit = 60; draw(); } }, v)));
      }), h('button', { class: 'chip small more', onclick: () => { state.libFacetOpen = !state.libFacetOpen; draw(); } }, state.libFacetOpen ? tr('收起', 'Less') : tr('更多筛选', 'More filters')));
      const list = cat.skills.filter((x) => matches(x)).sort((a, b) => (b.preview && b.preview.video ? 2 : b.preview ? 1 : 0) - (a.preview && a.preview.video ? 2 : a.preview ? 1 : 0));
      put(grid, list.slice(0, limit).map(card), list.length ? null : h('p', { class: 'muted' }, '—'));
      put(more, list.length > limit ? h('button', { class: 'ghost', onclick: () => { limit += 60; draw(); } }, tr(`再看 ${Math.min(60, list.length - limit)} 个（共 ${list.length}）`, `Show more (${list.length})`)) : null);
      // Back from the long-form workspace: refill the detail panel with this tab's first skill.
      if (leaving) { const s = list.find((x) => x.path === state.libSel) || list[0]; if (s) { state.libSel = s.path; grid.querySelectorAll('.pcard').forEach((c, i) => c.classList.toggle('sel', list[i] === s)); showLib(s); } }
    };
    const showLib = async (x) => {
      const [mdText, files] = await Promise.all([guard(() => api['lib:read'](`${x.path}/SKILL.md`)), guard(() => api['lib:files'](x.path))]);
      if (state.libSel !== x.path) return;
      const pv = x.preview;
      const labels = x.labels || {};
      put(detail,
        pv && pv.video && canFull() ? h('video', { class: 'pvideo', src: fullOf(pv.video), poster: thumbOf(pv), controls: true, loop: true, autoplay: true, muted: true })
          : pv && pv.image ? h('img', { class: 'pvideo', src: canFull() ? fullOf(pv.image) : thumbOf(pv), alt: '', onerror: (e) => { const t = thumbOf(pv); if (!e.target.src.endsWith(t)) e.target.src = t; } }) : null,
        h('span', { class: 'kind' }, packName(x.pack)),
        h('h2', {}, skillTitle(x)),
        x.blurb ? h('p', { class: 'lead' }, x.blurb) : null,
        h('div', { class: 'tags' }, Object.entries(labels).flatMap(([k, vs]) => (vs || []).map((v) => h('span', {}, k === 'stage' && cat.stageNames ? cat.stageNames[v] || v : v)))),
        h('span', { class: 'sname' }, x.name),
        h('div', { class: 'detailactions' },
          h('button', { class: 'primary', onclick: () => guard(async () => { const msg = await window.labAdd(S, x); toast(msg); }) }, tr('放进实验台', 'Add to Lab')),
          inst.has(x.name) ? h('span', { class: 'installed' }, '✓ ' + t('home.installedLong')) : h('button', { class: 'ghost', onclick: () => guard(async () => { await api['lib:install'](x.path); toast(t('home.installedToast')); renderLibrary(); }) }, t('skills.install')),
          x.pack === 'mine'
            ? [h('button', { class: 'ghost', onclick: () => editLabels(cat, x) }, tr('改分类', 'Edit labels')),
              h('button', { class: 'ghost', disabled: classifying.has(x.name), onclick: () => guard(async () => { await api['skill:classify'](x.name); classifying.add(x.name); renderLibrary(); }) }, classifying.has(x.name) ? tr('分类中…', 'Filing…') : tr('重新分类', 'Re-file'))]
            : h('button', { class: 'ghost', onclick: () => guard(async () => { await api['lib:fork'](x.path); toast(t('common.done')); }) }, t('lib.fork'))),
        h('details', { class: 'fullmd' }, h('summary', {}, tr('完整说明', 'Full skill'), h('span', { class: 'muted' }, ` · ${(files || []).length} ${tr('个文件', 'files')}`)), h('div', { class: 'md', html: window.md.render(mdText || '') })));
    };
    q.addEventListener('input', () => { limit = 60; draw(); });
    draw();
    const tabs = h('div', { class: 'row tabs' },
      h('button', { class: `chip ${state.libTab !== 'remote' ? 'on' : ''}`, onclick: () => { state.libTab = 'local'; renderLibrary(); } }, t('lib.title')),
      h('button', { class: `chip ${state.libTab === 'remote' ? 'on' : ''}`, onclick: () => { state.libTab = 'remote'; renderRemote(); } }, t('lib.remote')));
    const nPrev = cat.skills.filter((x) => x.preview).length;
    const importBtn = h('button', { class: 'primary importbtn', title: tr('SKILL.md、技能文件夹或 zip，导入后自动分类', 'SKILL.md, a skill folder or a zip; filed automatically'), onclick: () => importSkills([]) },
      h('span', { class: 'ico', html: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 21h16"/></svg>' }), tr('导入技能', 'Import'));
    const page = h('div', { class: 'libpage' },
      h('div', { class: 'libhead' }, h('div', {}, h('h1', {}, t('lib.title')),
        h('p', {}, tr(`${cat.skills.length} 个视频技能 · 悬停看预览 · 技能拖进来自动分类`, `${cat.skills.length} video skills · hover to preview · drop skills here to file them`))),
        h('label', { class: 'searchbox' }, q), importBtn),
      tabs, targetRow, tabsRow, facetRow, libbody, lfHost);
    // Drop SKILL.md files, skill folders or zips anywhere on the page.
    page.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); page.classList.add('dropping'); } });
    page.addEventListener('dragleave', (e) => { if (e.target === page) page.classList.remove('dropping'); });
    page.addEventListener('drop', (e) => {
      e.preventDefault();
      page.classList.remove('dropping');
      const paths = [...(e.dataTransfer?.files || [])].map((f) => api.pathForFile(f)).filter(Boolean);
      if (paths.length) importSkills(paths);
    });
    put($view, page);
    const available = cat.skills.filter(x => matches(x));
    const sel = available.find(x => x.path === state.libSel) || available.find(x => x.preview?.video) || available[0];
    if (sel && !isLongform()) { state.libSel = sel.path; draw(); showLib(sel); }
  }

  // Shared libraries published by you or your team (an OSS bucket, a CDN, a raw GitHub path).
  async function renderRemote() {
    const tabs = h('div', { class: 'row tabs' },
      h('button', { class: 'chip', onclick: () => { state.libTab = 'local'; renderLibrary(); } }, t('lib.title')),
      h('button', { class: 'chip on' }, t('lib.remote')));
    const body = h('div', {}, h('p', { class: 'muted' }, '…'));
    put($view, h('header', { class: 'pagehead' }, h('h1', {}, t('lib.remote')), h('p', {}, t('lib.remoteSub'))), tabs, body);
    const feeds = (await guard(() => api['lib:remote']())) || [];
    const installed = new Set((await guard(() => api['lib:installedNames']())) || []);
    const cards = feeds.map((f) => {
      if (!f.ok) return h('div', { class: 'card' }, h('h3', {}, f.url), h('p', { class: 'warn' }, f.error));
      const c = f.catalog;
      return h('div', { class: 'card' },
        h('div', { class: 'row' }, h('h3', {}, c.title), h('small', { class: 'muted' }, `${c.built || ''} · ${c.skills.length}`), h('div', { class: 'grow' }), h('small', { class: 'muted' }, new URL(f.url).hostname)),
        c.note ? h('p', { class: 'muted' }, c.note) : null,
        h('div', { class: 'libgrid' }, c.skills.map((s) => h('div', { class: 'libitem' },
          h('div', { class: 'row' }, h('b', {}, s.name), s.version ? h('span', { class: 'badge' }, s.version) : null, installed.has(s.name) ? h('span', { class: 'badge ok' }, t('lib.installedBadge')) : null, h('div', { class: 'grow' }),
            s.zip ? h('button', { class: 'ghost small', onclick: () => guard(async () => { const r = await api['lib:remoteInstall']({ url: s.zip, name: s.name, sha256: s.sha256, into: 'mine' }); toast(`${t('lib.fork')}: ${r.dir}`); }) }, t('lib.fork')) : null,
            s.zip ? h('button', { class: 'primary small', onclick: () => guard(async () => { const r = await api['lib:remoteInstall']({ url: s.zip, name: s.name, sha256: s.sha256, into: 'claude' }); toast(`${t('skills.installed')} ${r.dir}`); renderRemote(); }) }, t('lib.install')) : null),
          h('small', {}, s.description.slice(0, 220)),
          h('small', { class: 'muted' }, [s.files ? `${s.files} files` : '', s.size ? `${Math.round(s.size / 1024)} kB` : '', s.sha256 ? 'sha256 ✓' : t('lib.noDigest')].filter(Boolean).join(' · '))))),
      );
    });
    const urls = h('textarea', { rows: 2 });
    urls.value = (state.settings && state.settings.registryUrls || []).join('\n');
    put(body, cards.length ? cards : h('p', { class: 'muted' }, '—'),
      h('div', { class: 'card' }, field(t('lib.feeds'), urls),
        h('div', { class: 'row' }, h('div', { class: 'grow' }), h('button', { class: 'ghost', onclick: () => guard(async () => { state.settings = await api['settings:set']({ registryUrls: urls.value.split(/\s+/).filter(Boolean) }); renderRemote(); }) }, t('set.save')))));
  }

  // ---------- Settings ----------
  // ---------- updates ----------
  // The card on the settings page; filled again in place on each 'update' event, so it never
  // re-renders the settings form around it.
  function fillUpdateCard(card) {
    const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
    const u = state.update || {};
    const s = state.settings || {};
    const follow = /-/.test(u.current || '') ? 'beta' : 'stable';
    const chName = (c) => (c === 'beta' ? tr('测试版', 'Beta') : tr('正式版', 'Stable'));
    const status = !u.enabled ? tr('这个版本不检查更新（开发运行）。', 'This build does not check for updates (development run).')
      : u.status === 'checking' ? tr('正在检查……', 'Checking…')
      : u.status === 'available' ? (u.required ? tr(`需要更新到 ${u.latest}`, `Update to ${u.latest} required`) : tr(`有新版本 ${u.latest}`, `${u.latest} is available`)) + (u.needsSystem ? tr(`，需要系统 ${u.needsSystem} 或更新`, `, needs system ${u.needsSystem} or later`) : '') + (u.skipped ? tr('（已跳过）', ' (skipped)') : '')
      : u.status === 'none' ? tr('已经是最新版本', 'You’re up to date')
      : u.status === 'error' ? tr(`没能检查：${u.error}`, `Couldn’t check: ${u.error}`) : '';
    const auto = h('input', { type: 'checkbox', disabled: !u.enabled });
    auto.checked = s.autoCheckUpdates !== false;
    auto.addEventListener('change', () => guard(async () => { state.settings = await api['settings:set']({ autoCheckUpdates: auto.checked }); }));
    const ch = h('select', { disabled: !u.enabled }, [['', tr(`跟随当前版本（${chName(follow)}）`, `Follow this build (${chName(follow)})`)], ['beta', chName('beta')], ['stable', chName('stable')]].map(([v, l]) => h('option', { value: v }, l)));
    ch.value = s.updateChannel || '';
    ch.addEventListener('change', () => guard(async () => { state.settings = await api['settings:set']({ updateChannel: ch.value }); await api['update:check'](); }));
    // In-app download and install (P1): 'nsis' / 'bundle' install themselves, 'open' hands over the
    // verified file, 'browser' opens the link.
    const d = u.download && u.download.version === u.latest ? u.download : null;
    const inApp = u.asset && u.mode && u.mode !== 'browser';
    const selfInstall = u.mode === 'nsis' || u.mode === 'bundle';
    const pct = d && d.total ? Math.min(100, Math.round((d.got / d.total) * 100)) : 0;
    const dlLine = !d ? '' : d.status === 'downloading' ? tr(`正在下载 ${u.latest}… ${pct}%`, `Downloading ${u.latest}… ${pct}%`)
      : d.status === 'ready' ? (selfInstall ? (u.installOnQuit ? tr(`${u.latest} 已下载，退出 App 时自动安装`, `${u.latest} is downloaded and installs when you quit`) : tr(`${u.latest} 已下载，重启即可安装`, `${u.latest} is downloaded; restart to install`)) : tr(`${u.latest} 已下载并校验`, `${u.latest} is downloaded and verified`))
      : d.status === 'error' ? tr(`下载没成功：${d.error}`, `Download failed: ${d.error}`) : '';
    const li = u.lastInstall;
    const lastLine = li && li.outcome === 'installed' && li.version === u.current ? tr(`已从 ${li.from} 更新到 ${li.version}`, `Updated from ${li.from} to ${li.version}`) : '';
    let action = null;
    if (u.status === 'installing') action = null;
    else if (d && d.status === 'downloading') action = h('button', { class: 'ghost', onclick: () => guard(() => api['update:cancel']()) }, tr('取消', 'Cancel'));
    else if (d && d.status === 'ready') action = h('span', { class: 'row' },
      h('button', { class: 'primary', onclick: () => guard(() => api['update:install']()) }, selfInstall ? tr('重启并安装', 'Restart and install') : tr('打开安装包', 'Open the installer')),
      selfInstall && u.installOnQuit ? h('button', { class: 'ghost', onclick: () => guard(() => api['update:cancel']()) }, tr('退出时不安装', 'Don’t install on quit')) : null);
    else if (u.status === 'available' && inApp) action = h('button', { class: 'primary', onclick: () => guard(() => api['update:download']()) }, selfInstall ? tr(`下载并安装 ${u.latest}`, `Download and install ${u.latest}`) : tr(`下载 ${u.latest}`, `Download ${u.latest}`));
    else if (u.status === 'available' && (u.asset || u.page)) action = h('button', { class: 'primary', onclick: () => guard(() => api['update:open']()) }, u.asset ? tr(`下载 ${u.latest}`, `Download ${u.latest}`) : tr('打开发布页', 'Open release page'));
    put(card,
      h('h3', {}, tr('更新', 'Updates')),
      h('div', { class: 'row updrow' },
        h('div', { class: 'grow' }, h('b', {}, `SkillsLab Studio ${u.current || ''}`),
          h('div', { class: `muted ${u.status === 'available' ? 'updnew' : ''}` }, u.status === 'installing' ? tr('正在重启并安装……', 'Restarting to install…') : dlLine || status),
          d && d.status === 'downloading' ? h('div', { class: 'updbar' }, h('i', { style: `width:${pct}%` })) : null,
          lastLine ? h('div', { class: 'muted' }, lastLine) : null),
        action,
        h('button', { class: 'ghost', disabled: !u.enabled || u.status === 'checking', onclick: () => guard(() => api['update:check']()) }, tr('检查更新', 'Check now'))),
      u.status === 'available' && u.notes?.length ? h('ul', { class: 'updnotes' }, u.notes.map((n) => h('li', {}, n))) : null,
      h('div', { class: 'grid2' },
        field(tr('更新通道', 'Channel'), ch),
        h('label', { class: 'check' }, auto, tr('自动检查更新', 'Check for updates automatically'))),
      h('small', { class: 'muted' }, tr('上次检查：', 'Last checked: ') + (u.lastCheck ? new Date(u.lastCheck).toLocaleString() : tr('还没有', 'never'))));
  }
  function markUpdate() {
    const u = state.update;
    const b = document.querySelector('#rail .navset');
    if (b) b.classList.toggle('dot', !!(u && u.status === 'available' && (!u.skipped || u.required)));
    const card = document.getElementById('updcard');
    if (card) fillUpdateCard(card);
  }

  async function renderSettings() {
    const s = (state.settings = await guard(() => api['settings:get']()));
    const tools = await guard(() => api['tools:status']());
    const agent = (await api['agent:status']().catch(() => null)) || { on: false, port: 47821, clients: [], listening: false };
    const traceStats = (await api['traces:stats']().catch(() => null)) || { on: false, files: 0, bytes: 0, turns: 0, projects: 0 };
    if (!s) return;
    const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
    const inp = (k, type = 'text', attrs = {}) => {
      const el = h('input', { type, ...attrs });
      if (type === 'checkbox') el.checked = !!s[k];
      else el.value = s[k] ?? '';
      el.dataset.k = k;
      return el;
    };
    const sel = (k, opts) => {
      const el = h('select', {}, opts.map(([v, l]) => h('option', { value: v }, l)));
      el.value = s[k];
      el.dataset.k = k;
      return el;
    };
    const ico = (d, n = 18) => h('span', { class: 'ico', html: `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` });
    const I = { gate: 'M15 7a4 4 0 1 0-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 0 15 7z', key: 'M3 11h18v10H3zM7 11V7a5 5 0 0 1 10 0v4', agent: 'M12 3a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c0-4 4-6 8-6s8 2 8 6M19 4l2 2-2 2', ok: 'M5 12l5 5L20 7', no: 'M6 6l12 12M18 6L6 18' };
    const efforts = ['low', 'medium', 'high', 'xhigh', 'max'].map((x) => [x, x]);
    const save = () => guard(async () => {
      const patch = {};
      $view.querySelectorAll('[data-k]').forEach((el) => {
        const k = el.dataset.k;
        patch[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
      });
      patch.extraHosts = [...$view.querySelectorAll('.hosts input[type=checkbox]')].filter((c) => c.checked).map((c) => c.value);
      state.settings = await api['settings:set'](patch);
      toast(t('common.saved'));
    });

    // ---------- 模型与账户: how the director thinks ----------
    const mode = s.accountMode || (s.provider === 'gateway' ? 'gateway' : s.hasApiKey ? 'apikey' : agent.on ? 'agent' : 'gateway');
    const setMode = (m) => guard(async () => {
      const patch = { accountMode: m };
      if (m === 'apikey' && s.provider === 'gateway') Object.assign(patch, { provider: 'anthropic', baseURL: '' });
      state.settings = await api['settings:set'](patch);
      renderSettings();
    });
    const mossOk = s.provider === 'gateway' && s.hasApiKey;
    const keyOk = s.provider !== 'gateway' && s.hasApiKey;
    const lastSeen = agent.clients?.length ? agent.clients[agent.clients.length - 1] : null;
    const tiles = [
      ['gateway', I.gate, tr('MossHub', 'MossHub'), tr('一个 Key 全包：对话、图像、视频、声音', 'One key for chat, images, video and sound'), mossOk ? tr('已连接', 'Connected') : tr('未连接', 'Not connected'), mossOk],
      ['apikey', I.key, tr('自己的 API Key', 'Your own API key'), tr('Anthropic、OpenAI、Gemini 或其他兼容接口', 'Anthropic, OpenAI, Gemini or any compatible endpoint'), keyOk ? `${(s.providers?.[s.provider]?.label || s.provider).split('（')[0]} · ${s.model}` : tr('没有填 Key', 'No key yet'), keyOk],
      ['agent', I.agent, tr('我的 Agent 账户', 'My agent account'), tr('让你自己的 Claude 或 ChatGPT（Codex）当导演，用你的套餐', 'Your own Claude or ChatGPT (Codex) directs, on your plan'), !agent.on ? tr('连接没打开', 'Connection off') : lastSeen ? tr(`${lastSeen.name} 已连上`, `${lastSeen.name} connected`) : tr('等你的 Agent 连进来', 'Waiting for your agent'), agent.on && !!lastSeen],
    ];
    const tileRow = h('div', { class: 'acctiles', role: 'radiogroup', 'aria-label': tr('导演用谁来想', 'Who directs') }, tiles.map(([id, d, title, sub, st, ok]) =>
      h('button', { class: `acctile ${mode === id ? 'on' : ''}`, role: 'radio', 'aria-checked': String(mode === id), onclick: () => mode !== id && setMode(id) },
        h('span', { class: 'acci' }, ico(d, 20)), h('b', {}, title), h('small', {}, sub),
        h('span', { class: `accst ${ok ? 'ok' : ''}` }, ico(ok ? I.ok : I.no, 12), st))));

    let detail;
    if (mode === 'gateway') {
      detail = h('div', { class: 'accdetail' },
        h('p', { class: 'muted' }, mossOk ? tr(`主 Key 已连接，生成用 ${s.mediaKeyCount || 0} 个 Key。`, `Main key connected; ${s.mediaKeyCount || 0} generation key(s).`) : tr('填一个 MossHub Key，对话和生成就都能用了。', 'Paste a MossHub key and both chat and generation work.')),
        h('div', { class: 'row' },
          h('button', { class: 'primary', onclick: () => { state.welcome = null; setPage('welcome'); } }, mossOk ? tr('重新连接', 'Reconnect') : tr('连接 MossHub', 'Connect MossHub')),
          mossOk ? h('button', { class: 'ghost', onclick: () => guard(async () => { const r = await api['settings:testKey'](); toast(`${r.model}: ${r.text}`); }) }, t('set.test')) : null));
    } else if (mode === 'apikey') {
      const key = h('input', { type: 'password', placeholder: t('set.keyPh'), autocomplete: 'off' });
      const choices = Object.entries(s.providers || {}).filter(([id]) => id !== 'gateway').map(([id, p]) => [id, p.label]);
      const provider = h('select', { 'aria-label': tr('服务', 'Service') }, choices.map(([v, l]) => h('option', { value: v }, l)));
      provider.value = s.provider === 'gateway' ? 'anthropic' : s.provider;
      provider.addEventListener('change', () => guard(async () => {
        const pv = (s.providers || {})[provider.value] || {};
        state.settings = await api['settings:set']({ provider: provider.value, baseURL: pv.base || '', model: pv.model || s.model });
        renderSettings();
      }));
      detail = h('div', { class: 'accdetail' },
        h('div', { class: 'grid2' },
          field(tr('服务', 'Service'), provider, tr('其他兼容 OpenAI 的接口也选「OpenAI 兼容」，再改地址', 'For any other OpenAI-compatible endpoint, pick OpenAI-compatible and change the address')),
          field(t('set.key'), h('div', { class: 'row' }, key, h('button', { class: 'primary', onclick: () => guard(async () => { state.settings = await api['settings:setKey'](key.value); key.value = ''; toast(t('common.saved')); renderSettings(); }) }, t('set.saveKey'))), keyOk ? '✓' : '✕'),
          field(t('set.base'), inp('baseURL', 'text', { placeholder: s.providers?.[s.provider]?.base || 'https://api.anthropic.com' })),
          field(t('set.model'), (() => { const el = inp('model', 'text', { list: 'modelids' }); return h('div', {}, el, h('datalist', { id: 'modelids' }, ['claude-opus-5-5', 'claude-sonnet-5-5', 'gpt-6.1-sol', 'gemini-3.1-pro-preview', 'gemini-3.8-flash'].map((m) => h('option', { value: m })))); })()),
          field(t('set.auth'), sel('authMode', [['x-api-key', 'x-api-key'], ['bearer', 'Authorization: Bearer']]))),
        h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => guard(async () => { const r = await api['settings:testKey'](); toast(`${r.model}: ${r.text}`); }) }, t('set.test')),
          h('small', { class: 'muted' }, tr('X 侦察只能用 Anthropic；其余功能哪家都行。', 'X scouting needs Anthropic; everything else works with any of them.'))));
    } else {
      const clients = [['claude-desktop', 'Claude Desktop'], ['claude-code', 'Claude Code'], ['codex', tr('Codex（ChatGPT）', 'Codex (ChatGPT)')]];
      const cur = state.agentClient || 'claude-desktop';
      const pre = h('pre', { class: 'agentpre' }, '…');
      api['agent:preview'](cur).then((x) => { pre.textContent = x; }).catch(() => {});
      const howTo = {
        'claude-desktop': tr('一键写进 Claude Desktop 的配置（原文件会备份），然后重启 Claude Desktop。', 'Write it into Claude Desktop’s config (the old file is backed up), then restart Claude Desktop.'),
        'claude-code': tr('复制这条命令，在终端里运行一次。', 'Copy this command and run it once in a terminal.'),
        codex: tr('复制这段，加到 ~/.codex/config.toml 里。ChatGPT 网页版和桌面版暂时连不了本机，用 Codex。', 'Copy this into ~/.codex/config.toml. ChatGPT on the web and desktop cannot reach this computer yet; use Codex.'),
      }[cur];
      const onBox = h('input', { type: 'checkbox' });
      onBox.checked = !!agent.on;
      onBox.addEventListener('change', () => guard(async () => { await api['agent:set']({ on: onBox.checked }); renderSettings(); }));
      const portBox = h('input', { type: 'number', value: String(agent.port || 47821), min: '1024', max: '65535', class: 'portin', 'aria-label': tr('端口', 'Port') });
      portBox.addEventListener('change', () => guard(async () => { await api['agent:set']({ port: Number(portBox.value) }); renderSettings(); }));
      const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? tr('刚刚', 'just now') : m < 60 ? tr(`${m} 分钟前`, `${m} min ago`) : tr(`${Math.round(m / 60)} 小时前`, `${Math.round(m / 60)} h ago`); };
      detail = h('div', { class: 'accdetail' },
        h('label', { class: 'check big' }, onBox, h('b', {}, tr('允许这台电脑上的 Agent 连接 SkillsLab', 'Let agents on this computer connect to SkillsLab'))),
        agent.on ? h('p', { class: `agentst ${agent.error ? 'err' : agent.listening ? 'ok' : ''}` },
          agent.error ? agent.error : agent.listening
            ? [tr(`正在本机 127.0.0.1:${agent.port} 等待连接`, `Listening on 127.0.0.1:${agent.port}`), lastSeen ? tr(` · ${lastSeen.name} 连上过（${ago(lastSeen.seen)}）`, ` · ${lastSeen.name} connected (${ago(lastSeen.seen)})`) : '', agent.lastCall ? tr(` · 最近：${agent.lastCall.tool}`, ` · last: ${agent.lastCall.tool}`) : ''].join('')
            : tr('启动中……', 'Starting…')) : null,
        agent.on ? h('div', { class: 'agentsetup' },
          h('div', { class: 'segtabs', role: 'tablist' }, clients.map(([id, label]) => h('button', { class: id === cur ? 'on' : '', role: 'tab', 'aria-selected': String(id === cur), onclick: () => { state.agentClient = id; renderSettings(); } }, label))),
          h('p', { class: 'muted' }, howTo),
          pre,
          h('div', { class: 'row' },
            cur === 'claude-desktop' && agent.desktop ? h('button', { class: 'primary', onclick: () => guard(async () => { const f = await api['agent:installDesktop'](); if (f) toast(tr('已写入，重启 Claude Desktop 后生效', 'Written; restart Claude Desktop')); }) }, tr('一键加到 Claude Desktop', 'Add to Claude Desktop')) : null,
            h('button', { class: cur === 'claude-desktop' && agent.desktop ? 'ghost' : 'primary', onclick: () => guard(async () => { await api['agent:copy'](cur); toast(tr('已复制（含连接口令）', 'Copied (with the connection token)')); }) }, tr('复制', 'Copy')),
            h('div', { class: 'grow' }),
            h('small', { class: 'muted' }, tr('端口', 'Port')), portBox,
            h('button', { class: 'ghost', title: tr('换一个连接口令，之前的配置都会失效', 'New token; earlier setups stop working'), onclick: () => guard(async () => { if (!confirm(tr('换口令后，已经配好的 Agent 都要重新复制配置。继续？', 'Agents already set up will need the new setup. Continue?'))) return; await api['agent:rotate'](); renderSettings(); }) }, tr('换口令', 'New token'))),
          h('p', { class: 'muted small' }, tr('连上以后，在你的 Agent 里直接说，比如：「在 SkillsLab 里新建一个 30 秒的咖啡馆短片实验，规划好给我看」。它能读写实验、查技能库、检查连续性；要花钱生成时，SkillsLab 会先弹窗问你。', 'Once connected, just ask your agent, e.g. “make a 30-second café film experiment in SkillsLab and show me the plan”. It can read and write experiments, search skills and check continuity; before anything costs money, SkillsLab asks you.'))) : null,
        h('p', { class: 'muted small' }, tr('SkillsLab 不登录、也不保存你的 Claude 或 ChatGPT 账户：是你的 Agent 连到这台电脑上的 SkillsLab，用量算在你自己的套餐里。连接只对本机开放，要带口令。', 'SkillsLab never signs in to or stores your Claude or ChatGPT account: your agent connects to SkillsLab on this computer, on your own plan. The connection is local-only and needs a token.')));
    }
    // What works with this setup.
    const caps = [
      [tr('规划和对话', 'Planning & chat'), mode === 'agent' ? agent.on : s.hasApiKey, mode === 'agent' ? tr('你的 Agent', 'your agent') : (s.providers?.[s.provider]?.label || '').split('（')[0]],
      [tr('图像', 'Images'), s.mediaKeyCount > 0, s.imageModel],
      [tr('视频（带对白音效）', 'Video (with sound)'), s.mediaKeyCount > 0, s.videoModel],
      [tr('剪自己的素材', 'Cutting your footage'), true, tr('本机，不花钱', 'local, free')],
      [tr('联网搜索', 'Web search'), s.webSearch !== false && (mode === 'agent' || s.hasApiKey), ''],
    ];
    const capRow = h('div', { class: 'caps' }, caps.map(([name, ok, note]) => h('span', { class: `cap ${ok ? 'ok' : ''}`, title: note || '' }, ico(ok ? I.ok : I.no, 12), name)));
    const acctSec = h('section', { class: 'setsec', id: 'set-acct' },
      h('h2', {}, tr('模型与账户', 'Models & accounts')),
      h('p', { class: 'muted' }, tr('导演（规划、对话、看素材）用谁来想，选一种。画面和声音的生成在下一节单独设置。', 'Pick who does the director’s thinking (planning, chat, looking at footage). Generating pictures and sound is set up in the next section.')),
      tileRow, h('div', { class: 'card form' }, detail), capRow);

    // ---------- 画面和声音 ----------
    const mediaKey = h('textarea', { rows: 2, placeholder: tr('MossHub Key，可以填多个（每行一个），每个 Key 能用的模型不同时会自动分配', 'MossHub keys, one per line; calls are routed to a key that can use the model'), autocomplete: 'off' });
    const genSec = h('section', { class: 'setsec', id: 'set-gen' },
      h('h2', {}, tr('画面和声音', 'Pictures & sound')),
      h('p', { class: 'muted' }, mode === 'agent'
        ? tr('你的 Agent 负责规划；出定妆照、关键帧、视频和配乐仍要一个生成用的 Key。只剪自己拍的素材不需要。', 'Your agent plans; reference sheets, keyframes, video and music still need a generation key. Cutting your own footage does not.')
        : tr('定妆照、关键帧、带对白音效的视频和配乐，都通过 MossHub 这类网关生成。选 MossHub 时主 Key 会自动用上。', 'Reference sheets, keyframes, video with sound and music are generated through a MossHub-style gateway; with MossHub the main key is used.')),
      h('div', { class: 'card form' },
        field(tr('生成用 Key', 'Generation keys'), h('div', { class: 'row' }, mediaKey,
          h('button', { class: 'primary', onclick: () => guard(async () => { state.settings = await api['settings:setMediaKey'](mediaKey.value); mediaKey.value = ''; toast(t('common.saved')); renderSettings(); }) }, t('set.saveKey')),
          h('button', { class: 'ghost', onclick: () => guard(async () => { const m = await api['media:models'](); toast(tr(`可用模型 ${m.length} 个：`, `${m.length} models: `) + m.slice(0, 8).join(', ')); }) }, t('set.test'))),
          s.mediaKeyCount ? `✓ ${s.mediaKeyCount} ${tr('个 Key', 'key(s)')}${s.mediaKeyShared ? tr('（使用主 Key）', ' (main key)') : ''}` : '✕'),
        h('div', { class: 'grid2' },
          field(tr('接口地址', 'Endpoint'), inp('mediaBaseURL', 'text', { placeholder: tr('网关的 /v1 地址', 'The gateway /v1 address') })),
          field(tr('图像模型', 'Image model'), inp('imageModel')),
          field(tr('视频模型（含原生音频）', 'Video model (native audio)'), inp('videoModel')),
          field(tr('视频分辨率', 'Video resolution'), sel('videoResolution', [['1080p', '1080p'], ['720p', '720p'], ['480p', '480p']])),
          field(tr('听音检查模型', 'Listening model'), inp('listenModel'))),
        h('details', { class: 'setmore' }, h('summary', {}, tr('搜索、预览和预算', 'Search, previews and budget')),
          h('div', { class: 'grid2' },
            h('label', { class: 'check' }, inp('webSearch', 'checkbox'), tr('导演可以联网搜索（查参考片、事实、趋势）', 'The director may search the web (references, facts, trends)')),
            field(tr('搜索用的模型（留空自动选）', 'Search model (empty: automatic)'), inp('searchModel', 'text', { placeholder: 'gpt-6.1-sol / claude-opus-5-5' })),
            field(tr('预览资源地址（大图和预览视频）', 'Preview address (full stills and clips)'), inp('previewBaseURL', 'text', { placeholder: s.previewSource === 'remote' ? tr('已内置', 'built in') : 'https://…' })),
            field(tr('实验预算', 'Lab budget'), inp('labBudget', 'number')),
            field(tr('单张图价格（可选，用于估算）', 'Price per image (optional)'), inp('priceImage', 'number', { step: '0.01' })),
            field(tr('每秒视频价格（可选）', 'Price per video second (optional)'), inp('priceVideoSecond', 'number', { step: '0.01' }))))));

    // ---------- 我的导演 ----------
    const personaSec = h('section', { class: 'setsec', id: 'set-persona' },
      h('h2', {}, tr('我的导演', 'My director')),
      h('div', { class: 'card personacard' }, h('span', { class: 'botface', html: window.sslabBot ? window.sslabBot('done', 40) : '' }),
        h('div', { class: 'grow' }, h('p', { class: 'muted' }, tr('从你的实验里学口味和经验，下次规划时直接用上。', 'Learns your taste and what worked from your experiments, and uses it next time.'))),
        h('button', { class: 'primary', onclick: () => window.openPersona(S) }, tr('打开', 'Open'))));

    // ---------- 学技法 ----------
    const screenKey = h('input', { type: 'password', placeholder: t('set.screenKeyPh'), autocomplete: 'off' });
    const optional = ['youtube.com', 'youtu.be', 'bilibili.com', 'github.com', 'reddit.com', 'vimeo.com', 'instagram.com', 'tiktok.com', 'xiaohongshu.com'];
    const hostBoxes = optional.map((hst) => { const cb = h('input', { type: 'checkbox', value: hst }); cb.checked = (s.extraHosts || []).includes(hst); return h('label', { class: 'check' }, cb, hst); });
    const learnSec = h('section', { class: 'setsec', id: 'set-learn' },
      h('h2', {}, tr('学技法', 'Learn')),
      h('div', { class: 'card form' },
        h('div', { class: 'grid2' },
          field(t('set.language'), sel('language', [['Chinese', '中文'], ['English', 'English'], ['Japanese', '日本語']])),
          field(t('set.scoutEffort'), sel('scoutEffort', efforts)),
          field(t('set.analysisEffort'), sel('analysisEffort', efforts)),
          field(t('set.maxCands'), inp('maxCandidates', 'number')),
          field(t('set.maxTurns'), inp('maxTurns', 'number')),
          field(t('set.maxFrames'), inp('maxFrames', 'number')),
          h('label', { class: 'check' }, inp('autoReverse', 'checkbox'), t('set.auto'))),
        field(t('set.hosts'), h('div', { class: 'hosts' }, h('span', { class: 'muted' }, 'x.com · twitter.com · t.co · twimg.com +'), hostBoxes)),
        h('details', { class: 'setmore' }, h('summary', {}, t('set.screen')),
          h('p', { class: 'muted' }, t('set.screenHint')),
          h('label', { class: 'check' }, inp('screenEnabled', 'checkbox'), t('set.screenOn')),
          h('div', { class: 'grid2' },
            field(t('set.screenBase'), inp('screenBaseURL', 'text', { placeholder: 'https://your-gateway.example.com/v1' })),
            field(t('set.screenModel'), inp('screenModel', 'text', { placeholder: 'gemini-3.8-flash' })),
            field(t('set.screenWindow'), inp('screenWindow', 'number')),
            field(t('set.screenStride'), inp('screenStride', 'number')),
            field(t('set.screenTopK'), inp('screenTopK', 'number'))),
          field(t('set.screenKey'), h('div', { class: 'row' }, screenKey,
            h('button', { class: 'primary', onclick: () => guard(async () => { state.settings = await api['settings:setScreenKey'](screenKey.value); screenKey.value = ''; toast(t('common.saved')); renderSettings(); }) }, t('set.saveKey')),
            h('button', { class: 'ghost', onclick: () => guard(async () => { const r = await api['settings:testScreen'](); toast(`${r.model}: ${r.text}`); }) }, t('set.test'))), s.hasScreenKey ? '✓' : '✕'))));

    // ---------- 存储和工具 ----------
    const ws = inp('workspace');
    const sd = inp('skillsInstallDir');
    const storeSec = h('section', { class: 'setsec', id: 'set-store' },
      h('h2', {}, tr('存储和工具', 'Storage & tools')),
      h('div', { class: 'card form' },
        field(t('set.workspace'), h('div', { class: 'row' }, ws, h('button', { class: 'ghost', onclick: async () => { const d = await api['app:pickDir'](); if (d) ws.value = d; } }, t('set.pick')))),
        field(t('set.skillsDir'), h('div', { class: 'row' }, sd, h('button', { class: 'ghost', onclick: async () => { const d = await api['app:pickDir'](); if (d) sd.value = d; } }, t('set.pick')))),
        field(t('set.tools'), h('div', {}, h('div', {}, tools && tools.ffmpeg ? `ffmpeg: ${tools.ffmpeg}` : t('set.ffmpegMissing')), h('div', {}, tools && tools.ytdlp ? `yt-dlp: ${tools.ytdlp}` : t('set.ytdlpMissing')), h('small', { class: 'muted' }, `v${tools ? tools.version : ''}`)))));

    // ---------- 数据：完整对话轨迹 ----------
    const traceBox = h('input', { type: 'checkbox' });
    traceBox.checked = !!s.saveTraces;
    traceBox.addEventListener('change', () => guard(async () => { state.settings = await api['settings:set']({ saveTraces: traceBox.checked }); renderSettings(); }));
    const mb = (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
    const dataSec = h('section', { class: 'setsec', id: 'set-data' },
      h('h2', {}, tr('数据', 'Data')),
      h('div', { class: 'card form' },
        h('label', { class: 'check big' }, traceBox, h('b', {}, tr('保存完整对话轨迹', 'Keep full conversation traces'))),
        h('p', { class: 'muted small' }, tr('打开后，导演每一轮对话、重新规划、看素材和生成，都会把发给模型的完整内容、模型原样的回复（含思考过程）、用量和耗时存进实验文件夹；你的 Agent 通过本机连接调用的每个工具也一起记下。图片和声音只记大小。只存在这台电脑上，导出时才会打包。', 'When on, every director turn, replan, footage look and generation keeps the complete request sent to the model, its raw reply (thinking included), usage and time in the experiment\'s folder; tool calls from your agent over the local connection are kept too. Images and sound are recorded by size only. It stays on this computer until you export it.')),
        h('div', { class: 'row tracerow' },
          h('span', { class: 'muted small' }, traceStats.files ? tr(`已保存 ${traceStats.turns} 轮 · ${traceStats.projects} 个实验 · ${mb(traceStats.bytes)}`, `${traceStats.turns} turns · ${traceStats.projects} experiments · ${mb(traceStats.bytes)}`) : tr('还没有保存的轨迹', 'No traces yet')),
          h('div', { class: 'grow' }),
          h('button', { class: 'primary', disabled: !traceStats.files, onclick: () => guard(async () => { const r = await api['traces:export'](); if (r) toast(tr(`已导出 ${r.files} 个文件、${r.experiments.length} 个实验`, `Exported ${r.files} files from ${r.experiments.length} experiments`)); }) }, tr('一键导出', 'Export')),
          h('button', { class: 'ghost', disabled: !traceStats.files, onclick: () => guard(async () => { await api['traces:clear'](); renderSettings(); }) }, tr('清空', 'Clear'))),
        h('p', { class: 'muted small' }, tr('导出是一个 zip：所有轨迹、相关实验的对话和规划（project.json）、侦察记录、「我的导演」记忆，外加一份说明文件。', 'The export is a zip: all traces, each experiment\'s chat and plan (project.json), scouting logs, the My director memory, and a manifest.'))));

    // ---------- 更新 · 开发者 ----------
    const updCard = h('div', { class: 'card form', id: 'updcard' });
    fillUpdateCard(updCard);
    const dev = h('input', { type: 'checkbox' });
    dev.checked = !!s.devMode;
    dev.addEventListener('change', () => guard(async () => { state.settings = await api['settings:set']({ devMode: dev.checked }); render(); }));
    const updSec = h('section', { class: 'setsec', id: 'set-upd' }, h('h2', {}, tr('更新', 'Updates')), updCard);
    const devSec = h('section', { class: 'setsec', id: 'set-dev' }, h('h2', {}, tr('开发者', 'Developer')),
      h('div', { class: 'card' }, h('label', { class: 'check' }, dev, h('b', {}, t('set.dev'))), h('p', { class: 'muted devhint' }, t('set.devHint'))));

    const secs = [['set-acct', tr('模型与账户', 'Models & accounts')], ['set-gen', tr('画面和声音', 'Pictures & sound')], ['set-persona', tr('我的导演', 'My director')], ['set-learn', tr('学技法', 'Learn')], ['set-store', tr('存储和工具', 'Storage & tools')], ['set-data', tr('数据', 'Data')], ['set-upd', tr('更新', 'Updates')], ['set-dev', tr('开发者', 'Developer')]];
    put($view,
      h('header', { class: 'pagehead' }, h('h1', {}, t('set.title'))),
      h('nav', { class: 'setnav', 'aria-label': tr('设置分区', 'Sections') }, secs.map(([id, label]) => h('button', { onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, label))),
      acctSec, genSec, personaSec, learnSec, storeSec, dataSec, updSec, devSec,
      h('div', { class: 'setsave' }, h('small', { class: 'muted' }, tr('改完输入框里的内容记得保存；开关和按钮会马上生效。', 'Text fields need Save; switches and buttons take effect at once.')), h('div', { class: 'grow' }), h('button', { class: 'primary', onclick: save }, t('set.save'))));
  }

  // ---------- events from main ----------
  let candRefresh = null;
  let libRefresh = null;
  api.onEvent((e) => {
    // The agent connection changed (on/off, a client connected): refresh Settings unless the user is typing there.
    if (e.type === 'agent' && state.page === 'settings' && !(document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))) renderSettings();
    const s = state.scout;
    if (e.scope === 'scout') {
      if (e.type === 'usage') s.usage = e.usage;
      else if (e.type === 'scout_end') {
        s.running = false;
        s.ask = null;
      } else if (e.type === 'ask_user') {
        s.ask = e.question;
        s.log.push(e);
      } else if (e.type === 'candidate') {
        s.found.push(e.candidate);
        s.log.push(e);
      } else if (e.type !== 'scout_window' && e.type !== 'log') s.log.push(e);
      if (s.log.length > 800) s.log.splice(0, 200);
      if (state.page === 'scout') {
        if (['usage', 'action', 'text', 'note', 'action_error', 'status'].includes(e.type) && document.getElementById('scoutlog')) {
          const box = document.getElementById('scoutlog');
          if (e.type !== 'usage') {
            box.append(logLine(e));
            box.scrollTop = box.scrollHeight;
          }
          const st = document.querySelector('.status small');
          if (st && s.usage) st.textContent = ` · in ${fmt(s.usage.input + s.usage.cache_read + s.usage.cache_write)} / out ${fmt(s.usage.output)} tokens`;
        } else renderScout();
      }
    }
    if (e.scope === 'scout' && ['action', 'text', 'candidate'].includes(e.type)) {
      state.scout.lastLine = e.type === 'action' ? e.name : e.type === 'candidate' ? '★ ' + (e.candidate.summary || '') : String(e.text || '').slice(0, 120);
    }
    if (e.type === 'progress' && (e.stage === 'coarse' || e.stage === 'fine')) {
      state.progress[e.id] = `${t(e.stage === 'coarse' ? 'home.coarse' : 'home.fine')} ${e.done}/${e.total}`;
      if (state.page === 'home') {
        clearTimeout(candRefresh);
        candRefresh = setTimeout(refreshHome, 250);
      }
    }
    if (state.page === 'home' && (e.type === 'cand' || (e.scope === 'scout' && e.type !== 'usage'))) {
      clearTimeout(candRefresh);
      candRefresh = setTimeout(refreshHome, 250);
    }
    if (e.type === 'cand' && state.page === 'cands') {
      clearTimeout(candRefresh);
      candRefresh = setTimeout(renderCands, 300);
    }
    if (e.type === 'error' && e.scope !== 'scout') toast(e.text, 'error');
    if (e.type === 'update') {
      state.update = e.state;
      markUpdate();
    }
    if (e.type === 'lab' && window.labOnEvent) window.labOnEvent(S, e);
    if (e.type === 'directorx:returned' && window.labOnEvent) window.labOnEvent(S, e);
    if (e.type === 'persona' && window.personaOnEvent) window.personaOnEvent(e);
    if (e.type === 'tools') {
      const tr = (zh, en) => (window.i18n.lang === 'en' ? en : zh);
      if (e.status === 'downloading') { const pct = e.total ? Math.round((e.got / e.total) * 100) : 0; if (Date.now() - (state.ffToast || 0) > 4000 || pct >= 100) { state.ffToast = Date.now(); toast(tr(`第一次用，正在下载 ffmpeg ${pct}%`, `First use: downloading ffmpeg ${pct}%`)); } }
      else if (e.status === 'ready' && state.ffToast) { state.ffToast = 0; toast(tr('ffmpeg 好了', 'ffmpeg is ready')); }
      else if (e.status === 'failed') toast(tr(`ffmpeg 下载失败：${e.error}`, `ffmpeg download failed: ${e.error}`), 'error');
    }
    if (e.type === 'skill' && e.stage === 'classify' && e.status !== 'running' && state.page === 'library') {
      clearTimeout(libRefresh);
      libRefresh = setTimeout(renderLibrary, 400);
    }
  });

  (async () => {
    state.settings = await guard(() => api['settings:get']());
    const st = await guard(() => api['scout:status']());
    if (st) state.scout.running = st.running;
    state.update = await guard(() => api['update:state']());
    render();
    markUpdate();
  })();
})();
