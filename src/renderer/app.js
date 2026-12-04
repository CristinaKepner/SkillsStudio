/* SkillsLab Studio renderer. Plain DOM, no framework; all text goes through textContent or the
   escaping Markdown renderer. */
(function () {
  const api = window.sslab;
  const t = (k) => window.i18n.t(k);
  const $view = document.getElementById('view');

  const state = {
    page: localStorage.getItem('sslab.page') || 'scout',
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

  // ---------- navigation ----------
  function setPage(p) {
    state.page = p;
    localStorage.setItem('sslab.page', p);
    render();
  }
  document.querySelectorAll('#rail .nav').forEach((b) => b.addEventListener('click', () => setPage(b.dataset.page)));
  document.getElementById('lang').addEventListener('click', () => {
    window.i18n.toggle();
    render();
  });

  function render() {
    document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)));
    document.querySelectorAll('#rail .nav').forEach((b) => b.classList.toggle('active', b.dataset.page === state.page));
    document.documentElement.lang = window.i18n.lang;
    const pages = { scout: renderScout, cands: renderCands, skills: renderSkills, library: state.libTab === 'remote' ? renderRemote : renderLibrary, settings: renderSettings };
    (pages[state.page] || renderScout)();
  }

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
        h('div', { class: 'row' }, h('b', {}, c.source.author_handle ? `@${c.source.author_handle}` : c.source.source_label || c.id), h('div', { class: 'grow' }), c.review.approved ? h('span', { class: 'badge ok' }, '✓') : null, h('span', { class: `badge s-${c.status}` }, t('status.' + c.status))),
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

    put(box, actions, h('div', { class: 'cols top' }, h('div', { class: 'grow' }, videoCard, sourceCard), h('div', { class: 'side' }, reviewCard)), framesCard, versionBar, cardView, draftCard);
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

  // ---------- Library ----------
  async function renderLibrary() {
    const [cat, installed] = await Promise.all([guard(() => api['lib:catalog']()), guard(() => api['lib:installedNames']())]);
    if (!cat) return;
    const inst = new Set(installed || []);
    const q = h('input', { type: 'search', placeholder: t('lib.search'), value: state.libQuery || '' });
    const grid = h('div', { class: 'libgrid' });
    const detail = h('section', { class: 'libdetail' });
    const lang = window.i18n.lang;
    const draw = () => {
      const needle = q.value.trim().toLowerCase();
      state.libQuery = q.value;
      put(grid, 
        ...cat.packs.map((p) => {
          const skills = cat.skills.filter((s) => s.pack === p.id && (!needle || `${s.name} ${s.description}`.toLowerCase().includes(needle)));
          if (!skills.length) return h('span');
          return h('div', { class: 'pack' }, h('h3', {}, p.title[lang] || p.title.en), skills.map((s) =>
            h('button', { class: `libitem ${state.libSel === s.path ? 'sel' : ''}`, onclick: () => { state.libSel = s.path; draw(); showLib(s); } },
              h('div', { class: 'row' }, h('b', {}, s.name), h('div', { class: 'grow' }), inst.has(s.name) ? h('span', { class: 'badge ok' }, t('lib.installedBadge')) : null),
              h('small', {}, s.description.slice(0, 160)))));
        }),
      );
    };
    const showLib = async (s) => {
      const [mdText, files] = await Promise.all([guard(() => api['lib:read'](`${s.path}/SKILL.md`)), guard(() => api['lib:files'](s.path))]);
      put(detail, 
        h('div', { class: 'row' }, h('h2', {}, s.name), h('div', { class: 'grow' }),
          h('button', { class: 'primary', onclick: () => guard(async () => { toast(`${t('skills.installed')} ${await api['lib:install'](s.path)}`); renderLibrary(); }) }, t('lib.install')),
          h('button', { class: 'ghost', onclick: () => guard(async () => { await api['lib:fork'](s.path); toast(t('common.done')); }) }, t('lib.fork'))),
        h('details', {}, h('summary', {}, `${t('lib.files')} (${(files || []).length})`), h('ul', { class: 'files' }, (files || []).map((f) => h('li', {}, f)))),
        h('div', { class: 'md', html: window.md.render(mdText || '') }),
      );
    };
    q.addEventListener('input', draw);
    draw();
    const tabs = h('div', { class: 'row tabs' },
      h('button', { class: `chip ${state.libTab !== 'remote' ? 'on' : ''}`, onclick: () => { state.libTab = 'local'; renderLibrary(); } }, t('lib.title')),
      h('button', { class: `chip ${state.libTab === 'remote' ? 'on' : ''}`, onclick: () => { state.libTab = 'remote'; renderRemote(); } }, t('lib.remote')));
    put($view, h('header', { class: 'pagehead' }, h('h1', {}, t('lib.title')), h('p', {}, t('lib.sub'))), tabs, q, h('div', { class: 'split lib' }, h('aside', { class: 'list' }, grid), detail));
    const sel = state.libSel && cat.skills.find((s) => s.path === state.libSel);
    if (sel) showLib(sel);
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
  async function renderSettings() {
    const s = (state.settings = await guard(() => api['settings:get']()));
    const tools = await guard(() => api['tools:status']());
    if (!s) return;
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
    const key = h('input', { type: 'password', placeholder: t('set.keyPh'), autocomplete: 'off' });
    const efforts = ['low', 'medium', 'high', 'xhigh', 'max'].map((x) => [x, x]);
    const optional = ['youtube.com', 'youtu.be', 'bilibili.com', 'github.com', 'reddit.com', 'vimeo.com', 'instagram.com', 'tiktok.com', 'xiaohongshu.com'];
    const hostBoxes = optional.map((hst) => {
      const cb = h('input', { type: 'checkbox', value: hst });
      cb.checked = (s.extraHosts || []).includes(hst);
      return h('label', { class: 'check' }, cb, hst);
    });
    const ws = inp('workspace');
    const sd = inp('skillsInstallDir');
    const form = h(
      'div',
      { class: 'card form' },
      field(t('set.key'), h('div', { class: 'row' }, key, h('button', { class: 'primary', onclick: () => guard(async () => { state.settings = await api['settings:setKey'](key.value); key.value = ''; toast(t('common.saved')); renderSettings(); }) }, t('set.saveKey')), h('button', { class: 'ghost', onclick: () => guard(async () => { const r = await api['settings:testKey'](); toast(`${r.model}: ${r.text}`); }) }, t('set.test'))), `${s.hasApiKey ? '✓ ' + s.keySource : '✕'} — ${t('set.keyHint')}`),
      h('div', { class: 'grid2' },
        field(t('set.base'), inp('baseURL', 'text', { placeholder: 'https://api.anthropic.com' })),
        field(t('set.auth'), sel('authMode', [['x-api-key', 'x-api-key'], ['bearer', 'Authorization: Bearer']])),
        field(t('set.model'), sel('model', s.models.map((m) => [m.id, m.label]))),
        field(t('set.language'), sel('language', [['Chinese', '中文'], ['English', 'English'], ['Japanese', '日本語']])),
        field(t('set.scoutEffort'), sel('scoutEffort', efforts)),
        field(t('set.analysisEffort'), sel('analysisEffort', efforts)),
        field(t('set.maxCands'), inp('maxCandidates', 'number')),
        field(t('set.maxTurns'), inp('maxTurns', 'number')),
        field(t('set.maxFrames'), inp('maxFrames', 'number')),
        h('label', { class: 'check' }, inp('autoReverse', 'checkbox'), t('set.auto'))),
      field(t('set.hosts'), h('div', { class: 'hosts' }, h('span', { class: 'muted' }, 'x.com · twitter.com · t.co · twimg.com +'), hostBoxes)),
      field(t('set.workspace'), h('div', { class: 'row' }, ws, h('button', { class: 'ghost', onclick: async () => { const d = await api['app:pickDir'](); if (d) ws.value = d; } }, t('set.pick')))),
      field(t('set.skillsDir'), h('div', { class: 'row' }, sd, h('button', { class: 'ghost', onclick: async () => { const d = await api['app:pickDir'](); if (d) sd.value = d; } }, t('set.pick')))),
      field(t('set.tools'), h('div', {}, h('div', {}, tools && tools.ffmpeg ? `ffmpeg: ${tools.ffmpeg}` : t('set.ffmpegMissing')), h('div', {}, tools && tools.ytdlp ? `yt-dlp: ${tools.ytdlp}` : t('set.ytdlpMissing')), h('small', { class: 'muted' }, `v${tools ? tools.version : ''}`))),
      h('div', { class: 'row' }, h('div', { class: 'grow' }), h('button', {
        class: 'primary',
        onclick: () => guard(async () => {
          const patch = {};
          form.querySelectorAll('[data-k]').forEach((el) => {
            const k = el.dataset.k;
            patch[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
          });
          patch.extraHosts = hostBoxes.map((l) => l.querySelector('input')).filter((c) => c.checked).map((c) => c.value);
          state.settings = await api['settings:set'](patch);
          toast(t('common.saved'));
        }),
      }, t('set.save'))),
    );
    put($view, h('header', { class: 'pagehead' }, h('h1', {}, t('set.title'))), form);
  }

  // ---------- events from main ----------
  let candRefresh = null;
  api.onEvent((e) => {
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
    if (e.type === 'cand' && state.page === 'cands') {
      clearTimeout(candRefresh);
      candRefresh = setTimeout(renderCands, 300);
    }
    if (e.type === 'error' && e.scope !== 'scout') toast(e.text, 'error');
  });

  (async () => {
    state.settings = await guard(() => api['settings:get']());
    const st = await guard(() => api['scout:status']());
    if (st) state.scout.running = st.running;
    render();
  })();
})();
