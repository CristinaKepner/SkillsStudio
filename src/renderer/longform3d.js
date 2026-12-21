/* SkillsLab Studio — the 3D long-form video workspace (Skill Library › 3D 长视频).
   A catalogue of long-form white-model cases on the left; on the right a theatre with switchable
   time-aligned tracks (side-by-side, pure L2 white model, full original, contact sheet), a segment
   and shot timeline synced with playback, and an inspector over every data file of the case
   (shots + anchors, director dialogue, node prompts, Blender solution.py, SKILL.md).

   Plain DOM, no framework. Text goes through textContent; only window.md.render output (which
   escapes) is set as HTML. Long tracks are served by sslab://pv/longform/… with HTTP Range
   passthrough, so the player scrubs a 13-minute film without loading it into memory.

   Optional catalogue field per item (all keys optional; without it the view falls back to the
   10 s preview clip and still):
     longform: { coverage: 'full' | 'clip', fullDuration: seconds, fps, width, height,
                 tracks: { compare, whitebox, original, sheet },       // longform/… paths
                 manifest: 'longform/<id>/manifest.json',               // segments + shots
                 fullDialogue: 'longform/<id>/dialogue.md', fullPrompts: 'longform/<id>/prompts.jsonl',
                 dialogueTurns, promptCount }                                                */
(function () {
  const TRACKS = [
    ['compare', '并排对比', 'Side by side'],
    ['whitebox', '纯 L2 白模', 'L2 white model'],
    ['original', '完整原片', 'Full original'],
    ['sheet', '对比拼图', 'Contact sheet'],
  ];
  const TABS = [
    ['shots', '分镜与锚点', 'Shots & anchors'],
    ['dialogue', '创作对话', 'Dialogue'],
    ['prompts', '节点提示词', 'Prompts'],
    ['code', '3D 轨迹代码', 'Blender code'],
    ['skill', '完整 SKILL.md', 'Full SKILL.md'],
  ];
  const SPEEDS = [0.5, 1, 1.5, 2];
  const DONE = /^(done|ok|pass|passed|complete|completed|rendered|verified|full)$/i;
  const FAIL = /^(fail|failed|error|rejected)$/i;

  const pad = (n, w = 2) => String(Math.max(0, Math.floor(n))).padStart(w, '0');
  const clock = (s) => { s = Math.max(0, Number(s) || 0); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`; };
  const timecode = (s, fps) => { s = Math.max(0, Number(s) || 0); return `${pad(s / 60)}:${pad(s % 60)}.${pad((s % 1) * fps)}`; };
  const secs = (s) => `${(Number(s) || 0).toFixed(2)}s`;
  // Caption text marks on-screen lettering as <text>…</text>; show it as quoted lettering.
  const plain = (s) => String(s || '').replace(/<text>([\s\S]*?)<\/text>/g, '「$1」');
  const num = (re, s) => { const m = re.exec(String(s || '')); return m ? Number(m[1]) : null; };
  const parseJSON = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }

  /** Wrap case-insensitive matches of `needle` in <mark> inside el's text nodes. */
  function highlight(el, needle) {
    if (!needle) return 0;
    const lower = needle.toLowerCase();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.toLowerCase().includes(lower)) nodes.push(n);
    let hits = 0;
    for (const n of nodes) {
      const text = n.nodeValue;
      const frag = document.createDocumentFragment();
      let i = 0;
      for (let j = text.toLowerCase().indexOf(lower); j >= 0; j = text.toLowerCase().indexOf(lower, i)) {
        frag.append(text.slice(i, j));
        const m = document.createElement('mark');
        m.textContent = text.slice(j, j + needle.length);
        frag.append(m);
        hits++;
        i = j + needle.length;
      }
      frag.append(text.slice(i));
      n.replaceWith(frag);
    }
    return hits;
  }

  /** Minimal Python highlighting into DOM nodes (comments, strings, keywords, numbers). */
  const PY = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\b(def|class|import|from|return|for|in|if|elif|else|while|with|as|try|except|finally|None|True|False|and|or|not|lambda|yield|pass|break|continue|global|nonlocal|raise|is|assert|del)\b|(\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b)/g;
  function pyNodes(src) {
    const frag = document.createDocumentFragment();
    let last = 0;
    PY.lastIndex = 0;
    for (let m = PY.exec(src); m; m = PY.exec(src)) {
      if (m.index > last) frag.append(src.slice(last, m.index));
      const span = document.createElement('span');
      span.className = m[1] ? 'py-c' : m[2] ? 'py-s' : m[3] ? 'py-k' : 'py-n';
      span.textContent = m[0];
      frag.append(span);
      last = PY.lastIndex;
    }
    frag.append(src.slice(last));
    return frag;
  }

  /** Flova dialogue markdown → { head, turns: [{ n, role, user, body }] }. */
  function parseDialogue(md) {
    const text = String(md || '');
    const re = /^##\s*Turn\s*(\d+)\s*[·•:-]\s*(.+)$/gm;
    const marks = [];
    for (let m = re.exec(text); m; m = re.exec(text)) marks.push({ at: m.index, end: m.index + m[0].length, n: Number(m[1]), role: m[2].trim() });
    const head = marks.length ? text.slice(0, marks[0].at) : text;
    const turns = marks.map((m, i) => ({
      n: m.n,
      role: m.role,
      user: /用户|user|human/i.test(m.role),
      body: text.slice(m.end, i + 1 < marks.length ? marks[i + 1].at : text.length).replace(/^\s*\n|\n?\s*-{3,}\s*$/g, '').trim(),
    }));
    return { head, turns };
  }

  /** Prompts sample JSON ({prompts: [...]}) or full JSONL → a flat list of prompt records. */
  function parsePrompts(text, jsonl) {
    if (!text) return [];
    if (!jsonl) {
      const d = parseJSON(text);
      return Array.isArray(d) ? d : (d && Array.isArray(d.prompts) ? d.prompts : []);
    }
    return String(text).split('\n').map((l) => parseJSON(l.trim())).filter((x) => x && typeof x === 'object');
  }
  const promptText = (p) => String(p.prompt_text ?? p.prompt ?? p.text ?? '');
  const promptType = (p) => String(p.asset_type || p.type || p.kind || 'other').toLowerCase();

  /** Shots for the timeline: the manifest's global list, else per-segment lists offset by the segment start, else caption_v3. */
  function timelineShots(manifest, caption) {
    if (manifest && Array.isArray(manifest.shots) && manifest.shots.length) return manifest.shots;
    const segs = (manifest && manifest.segments) || [];
    if (segs.some((s) => Array.isArray(s.shots) && s.shots.length)) {
      return segs.flatMap((s) => (s.shots || []).map((sh) => {
        const rel = Number(sh.end_time) <= Number(s.duration_s || s.end_s - s.start_s || Infinity) + 0.01;
        const off = rel ? Number(s.start_s) || 0 : 0;
        return { ...sh, start_time: Number(sh.start_time) + off, end_time: Number(sh.end_time) + off, seg_id: s.seg_id };
      }));
    }
    return (caption && caption.caption_v3 && caption.caption_v3.shots) || [];
  }

  window.renderLongform3D = function renderLongform3D(ctx) {
    const { S, inst, tr, skillTitle, skillBlurb, thumbOf, fullOf, canFull } = ctx;
    const { h, put, api, guard, toast, state } = S;
    let items = ctx.items || [];
    let query = ctx.query || '';

    const lf = (x) => x.longform || {};
    const isFlova = (x) => x.dataset === 'flova-whitebox-l2';
    const isFull = (x) => lf(x).coverage === 'full';
    const srcDur = (x) => lf(x).fullDuration || num(/原片\s*([\d.]+)\s*s/, x.description) || num(/Flova\s*([\d.]+)\s*s/, x.blurb);
    const dialogueTurns = (x) => lf(x).dialogueTurns || num(/(\d+)\s*轮对话/, x.blurb) || num(/对话\s*(\d+)\s*轮/, x.description);
    const promptCount = (x) => lf(x).promptCount || num(/(\d+)\s*(?:条\s*)?提示词/, x.blurb) || num(/提示词\s*(\d+)\s*条/, x.description);
    const shotCount = (x) => num(/(\d+)\s*镜/, x.blurb);
    const durBadge = (x) => (lf(x).fullDuration ? clock(lf(x).fullDuration) : '10s');
    const sourceName = (x) => (isFlova(x) ? tr('Flova 长片', 'Flova long-form') : tr('影视剧', 'Film & TV'));
    const coveragePill = (x) => (isFull(x) ? h('span', { class: 'lf-pill ok' }, tr('全片白模 ✓', 'Full white model ✓')) : h('span', { class: 'lf-pill' }, tr('10s 白模', '10s white model')));
    const statsLine = (x) => {
      const bits = [];
      const d = dialogueTurns(x); if (d) bits.push(tr(`${d} 轮对话`, `${d} turns`));
      const p = promptCount(x); if (p) bits.push(tr(`${p} 提示词`, `${p} prompts`));
      const s = shotCount(x); if (s) bits.push(tr(`${s} 镜`, `${s} shots`));
      const o = srcDur(x); if (o && !lf(x).fullDuration) bits.push(tr(`原片 ${clock(o)}`, `source ${clock(o)}`));
      return bits.join(' · ');
    };

    // ---------- skeleton ----------
    const filters = [
      ['all', tr('全部', 'All'), () => true],
      ['flova', tr('Flova 长片', 'Flova'), isFlova],
      ['film', tr('影视剧', 'Film & TV'), (x) => x.dataset === 'whitebox-l2'],
      ['full', tr('全片白模', 'Full white model'), isFull],
    ];
    const local = h('input', { type: 'search', class: 'lf-search', placeholder: tr('在长片里搜：片名、人物、场景', 'Search titles, people, places'), value: state.lfQuery || '', 'aria-label': tr('搜索长片', 'Search long-form') });
    const pills = h('div', { class: 'lf-filters', role: 'tablist' });
    const list = h('div', { class: 'lf-list', role: 'listbox', 'aria-label': tr('长片目录', 'Long-form catalogue') });
    const count = h('span', { class: 'lf-count' });
    const side = h('aside', { class: 'lf-side' },
      h('div', { class: 'lf-sidehead' }, h('b', {}, tr('长片目录', 'Long-form catalogue')), count),
      h('button', { class: 'wb-local', title: tr('可同时选择一个视频和一个机位 JSON', 'You can select a video and a camera JSON together'), onclick: () => guard(() => window.openWhitebox(S, tr)) },
        tr('＋ 从视频重建 / 打开 4D', '+ Reconstruct video / Open 4D')),
      local, pills, list);
    const stage = h('section', { class: 'lf-stage', 'aria-live': 'polite' });
    const el = h('div', { class: 'lf' }, side, stage);

    // ---------- catalogue ----------
    const visible = () => {
      const f = filters.find((x) => x[0] === (state.lfFilter || 'all')) || filters[0];
      const needles = [query, local.value].map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
      return items.filter((x) => f[2](x) && needles.every((n) => `${x.title || ''} ${x.blurb || ''} ${x.name} ${x.description || ''}`.toLowerCase().includes(n)));
    };
    function drawList() {
      state.lfQuery = local.value;
      put(pills, filters.map(([id, label, fn]) => h('button', {
        role: 'tab', 'aria-selected': String((state.lfFilter || 'all') === id), class: `chip small ${(state.lfFilter || 'all') === id ? 'on' : ''}`,
        onclick: () => { state.lfFilter = id; drawList(); },
      }, label, ' ', h('span', {}, String(items.filter(fn).length)))));
      const shown = visible();
      count.textContent = `${shown.length} / ${items.length}`;
      put(list, shown.length ? shown.map((x) => {
        const pv = x.preview || {};
        return h('button', {
          class: `lf-card ${sel && sel.path === x.path ? 'on' : ''}`, role: 'option', 'aria-selected': String(!!(sel && sel.path === x.path)), 'data-path': x.path,
          onclick: () => select(x),
        },
          h('span', { class: 'lf-thumb' }, pv.image || pv.thumb ? h('img', { src: thumbOf(pv), alt: '', loading: 'lazy' }) : h('span', { class: 'ph' }, skillTitle(x).slice(0, 2)),
            h('span', { class: 'lf-dur' }, durBadge(x))),
          h('span', { class: 'lf-cardbody' },
            h('b', {}, skillTitle(x)),
            h('span', { class: 'lf-cardmeta' }, h('span', { class: 'lf-src' }, isFlova(x) ? 'Flova' : tr('影视', 'Film')), coveragePill(x)),
            statsLine(x) ? h('span', { class: 'lf-stats' }, statsLine(x)) : null));
      }) : h('p', { class: 'muted lf-empty' }, tr('没有匹配的长片', 'No matching cases')));
    }
    local.addEventListener('input', drawList);

    // ---------- the selected case ----------
    let sel = null;
    let token = 0; // bumps on each selection; stale async loads drop their results
    let video = null;
    let cur = null; // per-case view state

    function stopVideo() {
      if (!video) return;
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch {}
      video = null;
    }

    function trackSources(x) {
      const pv = x.preview || {};
      const t = lf(x).tracks || {};
      const full = canFull();
      return {
        compare: t.compare || (full && pv.video) || null,
        whitebox: t.whitebox || null,
        original: t.original || null,
        sheet: t.sheet || (pv.image ? pv.image : null),
      };
    }
    const aligned = (x, k) => k === 'compare' || k === 'whitebox' || (k === 'original' && isFull(x));

    function select(x) {
      if (!x) { stopVideo(); put(stage, h('div', { class: 'lf-blank muted' }, tr('左侧选一条长片', 'Pick a case on the left'))); return; }
      sel = x;
      state.lfSel = x.path;
      list.querySelectorAll('.lf-card').forEach((c) => { const on = c.dataset.path === x.path; c.classList.toggle('on', on); c.setAttribute('aria-selected', String(on)); });
      const my = ++token;
      stopVideo();
      const srcs = trackSources(x);
      const first = ['compare', 'whitebox', 'original', 'sheet'].find((k) => srcs[k]) || null;
      cur = { x, my, srcs, track: first, speed: 1, caption: null, manifest: null, files: null, seg: null, shots: [], tab: state.lfTab || 'shots', fps: Number(lf(x).fps) || 24, cache: {} };
      drawStage();
      loadCase(cur);
    }

    async function loadCase(c) {
      const { x } = c;
      const [capText, files, manText] = await Promise.all([
        api['lib:read'](`${x.path}/caption_v3.json`).catch(() => null),
        api['lib:files'](x.path).catch(() => []),
        lf(x).manifest ? api['lib:readLongform'](lf(x).manifest).catch(() => null) : null,
      ]);
      if (c.my !== token) return;
      c.caption = parseJSON(capText);
      c.files = files || [];
      c.manifest = parseJSON(manText);
      if (c.manifest && c.manifest.fps) c.fps = Number(c.manifest.fps) || c.fps;
      c.shots = timelineShots(c.manifest, c.caption);
      drawTimeline();
      drawInspector();
    }

    // ---------- stage: header, theatre, timeline, inspector ----------
    let $frame, $tracks, $toolbar, $tc, $fc, $dur, $timeline, $segrail, $shotrail, $playhead, $hud, $tabs, $pane;
    function drawStage() {
      const { x } = cur;
      const res = (/(\d{3,4}×\d{3,4})/.exec(`${x.blurb || ''} ${x.description || ''}`) || [])[1] || null;
      const head = h('header', { class: 'lf-head' },
        h('div', { class: 'lf-headtext' },
          h('span', { class: 'kind' }, tr('3D 长视频 · L2 白模轨迹', '3D long-form · L2 white-model trajectory')),
          h('h2', {}, skillTitle(x)),
          h('div', { class: 'lf-pills' },
            h('span', { class: 'lf-pill' }, sourceName(x)),
            h('span', { class: 'lf-pill mono' }, lf(x).fullDuration ? tr(`全长 ${clock(lf(x).fullDuration)}`, `full ${clock(lf(x).fullDuration)}`) : srcDur(x) ? tr(`原片 ${clock(srcDur(x))} · 白模 10s`, `source ${clock(srcDur(x))} · 10s model`) : '10s'),
            coveragePill(x),
            res ? h('span', { class: 'lf-pill mono' }, res) : null,
            x.preview && x.preview.ratio ? h('span', { class: 'lf-pill mono' }, x.preview.ratio) : null)),
        h('div', { class: 'lf-actions' },
          h('button', { class: 'primary small wb-explore', onclick: () => guard(() =>
            window.openWhitebox(S, tr, x, video?.currentTime || 0, cur.track === 'original' && !isFull(x))) },
            isFull(x) ? tr('进入 3D 导演台', 'Explore in 3D') : tr('探索 10 秒白模', 'Explore 10 s in 3D')),
          h('button', { class: 'small', onclick: () => guard(async () => { toast(await window.labAdd(S, x)); }) }, tr('放进实验台', 'Add to Lab')),
          inst.has(x.name) ? h('span', { class: 'installed' }, '✓ ' + tr('已装到 Claude Code', 'In Claude Code'))
            : h('button', { class: 'small', onclick: (e) => guard(async () => { await api['lib:install'](x.path); inst.add(x.name); e.target.replaceWith(h('span', { class: 'installed' }, '✓ ' + tr('已装到 Claude Code', 'In Claude Code'))); toast(tr('已安装到 Claude Code', 'Installed to Claude Code')); }) }, tr('安装到 Claude Code', 'Install to Claude Code')),
          h('button', { class: 'ghost small', onclick: () => guard(async () => { await api['lib:fork'](x.path); toast(tr('已复制到我的技能', 'Copied to My skills')); }) }, tr('复制到我的技能', 'Copy to My skills'))));
      const blurb = skillBlurb(x).replace(/^[^：:]{0,60}[：:]/, '');

      $tracks = h('div', { class: 'lf-tracks', role: 'tablist', 'aria-label': tr('轨道', 'Tracks') });
      $frame = h('div', { class: 'lf-frame' });
      $tc = h('span', { class: 'lf-tc mono' }, '00:00.00');
      $fc = h('span', { class: 'lf-fc mono' }, 'F 000 / 000');
      $dur = h('span', { class: 'lf-durlabel mono muted' }, '');
      $toolbar = h('div', { class: 'lf-toolbar' });
      $segrail = h('div', { class: 'lf-segrail', hidden: true });
      $playhead = h('span', { class: 'lf-playhead' });
      $shotrail = h('div', { class: 'lf-shotrail', title: tr('点击跳转', 'Click to seek') });
      $hud = h('div', { class: 'lf-hud' });
      $timeline = h('div', { class: 'lf-timeline' }, $segrail, $shotrail, $hud);
      $tabs = h('div', { class: 'lf-itabs', role: 'tablist' });
      $pane = h('div', { class: 'lf-pane' });
      put(stage, head, blurb ? h('p', { class: 'lf-lead' }, blurb) : null,
        h('div', { class: 'lf-theatre' }, $tracks, $frame, $toolbar),
        $timeline,
        h('div', { class: 'lf-inspector' }, $tabs, $pane));
      drawTracks();
      mountTrack(cur.track, 0, false);
      drawToolbar();
      drawTimeline();
      drawInspector();
    }

    function drawTracks() {
      put($tracks, TRACKS.map(([k, zh, en]) => {
        const has = !!cur.srcs[k];
        return h('button', {
          role: 'tab', class: cur.track === k ? 'on' : '', 'aria-selected': String(cur.track === k), disabled: !has,
          title: has ? (aligned(cur.x, k) ? tr('与其他时间对齐轨道同步时间', 'time-aligned') : '') : tr('这条长片还没有发布这条轨道', 'Not published for this case yet'),
          onclick: () => switchTrack(k),
        }, tr(zh, en));
      }));
    }

    function switchTrack(k) {
      if (!cur.srcs[k] || k === cur.track) return;
      const keep = video && aligned(cur.x, cur.track) && aligned(cur.x, k) ? video.currentTime : 0;
      const playing = !!(video && !video.paused);
      cur.track = k;
      drawTracks();
      mountTrack(k, keep, playing);
      drawToolbar();
    }

    function mountTrack(k, at, play) {
      stopVideo();
      const rel = k && cur.srcs[k];
      const pv = cur.x.preview || {};
      if (!rel) {
        put($frame, pv.image || pv.thumb ? h('img', { class: 'lf-media', src: thumbOf(pv), alt: '' }) : h('div', { class: 'lf-noplay muted' }, tr('没有可播放的轨道', 'No playable track')),
          canFull() ? null : h('span', { class: 'lf-note' }, tr('设置里填好预览资源地址后可以播放视频', 'Set a preview address in Settings to play video')));
        return;
      }
      if (k === 'sheet') {
        put($frame, h('img', { class: 'lf-media', src: canFull() || /^longform\//.test(rel) ? fullOf(rel) : thumbOf(pv), alt: tr('对比拼图', 'Contact sheet'), onerror: (e) => { const t = thumbOf(pv); if (t && !e.target.src.endsWith(t)) e.target.src = t; } }));
        return;
      }
      const short = !/^longform\//.test(rel); // the 10 s preview clip loops like a gif; long tracks wait for play
      video = h('video', { class: 'lf-media', src: fullOf(rel), poster: thumbOf(pv), controls: true, preload: 'metadata', playsinline: true, loop: short, autoplay: short, muted: short });
      video.muted = short;
      video.playbackRate = cur.speed;
      const v = video;
      v.addEventListener('loadedmetadata', () => {
        if (v !== video) return;
        if (at) { try { v.currentTime = Math.min(at, Math.max(0, v.duration - 0.05)); } catch {} }
        v.playbackRate = cur.speed;
        if (play) v.play().catch(() => {});
        tick();
        drawTimeline();
      });
      v.addEventListener('timeupdate', () => { if (v === video) tick(); });
      v.addEventListener('seeked', () => { if (v === video) tick(); });
      v.addEventListener('ratechange', () => { if (v === video && v.playbackRate !== cur.speed) { cur.speed = v.playbackRate; drawToolbar(); } });
      v.addEventListener('error', () => { if (v === video) $frame.append(h('span', { class: 'lf-note' }, tr('这条轨道暂时无法播放（未发布或网络不可达）', 'This track cannot play right now (not published or offline)'))); });
      // Smooth frame counter while playing.
      let rvfc = 0;
      const frameLoop = () => { rvfc = 0; if (v !== video) return; tick(); if (!v.paused) rvfc = v.requestVideoFrameCallback(frameLoop); };
      v.addEventListener('play', () => { if (!v.requestVideoFrameCallback) return; if (rvfc) v.cancelVideoFrameCallback(rvfc); rvfc = v.requestVideoFrameCallback(frameLoop); });
      put($frame, v);
    }

    function drawToolbar() {
      put($toolbar,
        h('div', { class: 'lf-speeds', role: 'group', 'aria-label': tr('播放速度', 'Speed') }, SPEEDS.map((s) => h('button', {
          class: cur.speed === s ? 'on' : '', 'aria-pressed': String(cur.speed === s),
          onclick: () => { cur.speed = s; if (video) video.playbackRate = s; drawToolbar(); },
        }, `${s}×`))),
        h('div', { class: 'lf-step' },
          h('button', { title: tr('上一帧', 'Previous frame'), 'aria-label': tr('上一帧', 'Previous frame'), disabled: !video, onclick: () => step(-1) }, '‹'),
          h('button', { title: tr('下一帧', 'Next frame'), 'aria-label': tr('下一帧', 'Next frame'), disabled: !video, onclick: () => step(1) }, '›')),
        h('span', { class: 'grow' }),
        $fc, $tc, $dur);
      tick();
    }
    function step(d) {
      if (!video) return;
      video.pause();
      video.currentTime = Math.max(0, Math.min(video.duration || 0, (Math.round(video.currentTime * cur.fps) + d) / cur.fps + 1e-4));
    }
    function seek(t) {
      if (!video) {
        // From the still, jump into the first playable time-aligned track.
        const k = ['compare', 'whitebox', 'original'].find((kk) => cur.srcs[kk] && aligned(cur.x, kk));
        if (!k) return;
        cur.track = k; drawTracks(); mountTrack(k, t, false); drawToolbar();
        return;
      }
      const go = () => { try { video.currentTime = Math.max(0, Math.min(Number(t) || 0, (video.duration || Infinity) - 0.02)); } catch {} };
      if (video.readyState >= 1) go(); else video.addEventListener('loadedmetadata', go, { once: true });
    }

    // ---------- timeline ----------
    const total = () => {
      const d = video && isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const segEnd = ((cur.manifest && cur.manifest.segments) || []).reduce((m, s) => Math.max(m, Number(s.end_s) || 0), 0);
      const shotEnd = cur.shots.reduce((m, s) => Math.max(m, Number(s.end_time) || 0), 0);
      return d || segEnd || shotEnd || 10;
    };
    // The shot rail zooms in when the annotated shots cover only the start of a long track.
    const railSpan = () => {
      const T = total();
      const shotEnd = cur.shots.reduce((m, s) => Math.max(m, Number(s.end_time) || 0), 0);
      return shotEnd > 0 && shotEnd < T * 0.5 ? shotEnd : T;
    };
    const activeIndex = (arr, t, a, b) => arr.findIndex((s, i) => t >= Number(s[a]) && (t < Number(s[b]) || i === arr.length - 1 && t <= Number(s[b]) + 0.05));

    function drawTimeline() {
      if (!cur || !$timeline) return;
      const T = total();
      const segs = (cur.manifest && cur.manifest.segments) || [];
      $segrail.hidden = segs.length <= 1;
      if (segs.length > 1) {
        put($segrail, h('span', { class: 'lf-raillabel' }, tr('段', 'Seg')), segs.map((s, i) => h('button', {
          class: `lf-seg ${cur.seg === s.seg_id ? 'on' : ''}`, 'data-seg': s.seg_id,
          title: `${s.seg_id} · ${clock(s.start_s)}–${clock(s.end_s)} · ${s.frame_count || Math.round((s.duration_s || 0) * cur.fps)} ${tr('帧', 'frames')} · ${s.status || ''}`,
          onclick: () => { cur.seg = s.seg_id; seek(Number(s.start_s) || 0); drawTimeline(); if (cur.tab === 'code' || cur.tab === 'shots') drawInspector(); },
        }, h('i', { class: `dot ${DONE.test(s.status || '') ? 'ok' : FAIL.test(s.status || '') ? 'bad' : ''}` }), `S${pad(i + 1)} ${clock(s.start_s)}`)));
      }
      const shots = cur.shots;
      const span = railSpan();
      put($shotrail,
        h('span', { class: 'lf-raillabel' }, tr('镜', 'Shot')),
        h('div', { class: 'lf-railtrack', onclick: (e) => { if (e.target.closest('.lf-shot')) return; const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * span); } },
          shots.map((s, i) => {
            const a = Number(s.start_time) || 0;
            const b = Math.max(a, Number(s.end_time) || a);
            const w = ((b - a) / span) * 100;
            return h('button', {
              class: 'lf-shot', 'data-i': String(i), title: `${tr('镜', 'Shot')} ${s.shot_index || i + 1} · ${secs(a)}–${secs(b)}`,
              style: `left:${(a / span) * 100}%;width:${Math.max(0.4, w)}%`,
              onclick: () => seek(a + 0.001),
            }, w >= 1.6 ? h('span', {}, String(s.shot_index || i + 1)) : null);
          }),
          $playhead),
        span < T - 0.01 ? h('span', { class: 'lf-zoom mono', title: tr('镜头标注只覆盖这一段，镜头轨已放大', 'Shots cover only this span; the rail is zoomed in') }, `${clock(0)}–${clock(span)} / ${clock(T)}`) : null);
      tick();
    }

    function tick() {
      if (!cur || !$tc) return;
      const t = video ? video.currentTime || 0 : 0;
      const d = video && isFinite(video.duration) ? video.duration : 0;
      const fps = cur.fps;
      const totalF = Math.max(0, Math.round(d * fps));
      const w = Math.max(3, String(totalF).length);
      $tc.textContent = timecode(t, fps);
      $fc.textContent = `F ${pad(Math.min(totalF, Math.floor(t * fps + 1e-6)), w)} / ${pad(totalF, w)} @ ${fps}fps`;
      $dur.textContent = d ? tr(`轨道 ${clock(d)}`, `track ${clock(d)}`) : '';
      const span = railSpan();
      $playhead.style.left = `${Math.min(100, (t / span) * 100)}%`;
      $playhead.hidden = t > span + 0.05;
      // Active shot, live HUD and inspector cards.
      const shots = cur.shots;
      const i = shots.length ? activeIndex(shots, t, 'start_time', 'end_time') : -1;
      if (i !== cur.shotIdx) {
        cur.shotIdx = i;
        $shotrail.querySelectorAll('.lf-shot').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === i));
        $pane.querySelectorAll('.lf-shotcard').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === i));
        const s = shots[i];
        put($hud, s ? [
          h('span', { class: 'lf-hudidx mono' }, `${tr('镜', 'SHOT')} ${pad(s.shot_index || i + 1)} / ${pad(shots.length)}`),
          h('span', { class: 'lf-hudtime mono' }, `${secs(s.start_time)} – ${secs(s.end_time)}`),
          s.seg_id ? h('span', { class: 'lf-hudtime mono' }, s.seg_id) : null,
          h('p', {}, plain(s.description)),
        ] : h('p', { class: 'muted' }, shots.length ? tr('这个时间点没有标注镜头（白模只覆盖开头 10 秒）', 'No annotated shot here (the white model covers the first 10 s)') : cur.files ? tr('这条长片没有分镜数据', 'No shot data for this case') : tr('正在读取分镜…', 'Loading shots…')));
      }
      const segs = (cur.manifest && cur.manifest.segments) || [];
      if (segs.length > 1) {
        const si = activeIndex(segs, t, 'start_s', 'end_s');
        $segrail.querySelectorAll('.lf-seg').forEach((b, j) => b.classList.toggle('live', j === si));
      }
    }

    // ---------- inspector ----------
    const hasFile = (name) => (cur.files || []).includes(name);
    function drawInspector() {
      if (!cur || !$tabs) return;
      put($tabs, TABS.map(([k, zh, en]) => h('button', {
        role: 'tab', class: cur.tab === k ? 'on' : '', 'aria-selected': String(cur.tab === k), 'data-tab': k,
        onclick: () => { cur.tab = k; state.lfTab = k; drawInspector(); },
      }, tr(zh, en), k === 'dialogue' && !hasFile('flova_dialogue_excerpt.md') && !lf(cur.x).fullDialogue ? h('i', { class: 'lf-off' }, '—') : null)));
      cur.shotIdx = undefined;
      const pane = { shots: paneShots, dialogue: paneDialogue, prompts: panePrompts, code: paneCode, skill: paneSkill }[cur.tab] || paneShots;
      pane(cur);
      tick();
    }
    const loading = () => put($pane, h('p', { class: 'muted lf-loading' }, tr('读取中…', 'Loading…')));
    const empty = (zh, en) => h('div', { class: 'lf-emptystate' }, h('b', {}, tr(zh, en)));

    /** Read a bundled case file once per selection. */
    async function readCase(c, name) {
      const key = `case:${name}`;
      if (!(key in c.cache)) c.cache[key] = hasFile(name) ? await api['lib:read'](`${c.x.path}/${name}`).catch(() => null) : null;
      return c.cache[key];
    }
    async function readLong(c, rel) {
      const key = `lf:${rel}`;
      if (!(key in c.cache)) c.cache[key] = await api['lib:readLongform'](rel);
      return c.cache[key];
    }

    async function paneShots(c) {
      let cap = c.caption;
      const seg = c.seg && ((c.manifest && c.manifest.segments) || []).find((s) => s.seg_id === c.seg);
      let segNote = null;
      if (seg && seg.caption_path) {
        loading();
        const t = await guard(() => readLong(c, seg.caption_path));
        if (c.my !== token || c.tab !== 'shots') return;
        if (parseJSON(t)) { cap = parseJSON(t); segNote = h('p', { class: 'lf-segnote' }, tr(`正在看 ${seg.seg_id} 的分镜（${clock(seg.start_s)}–${clock(seg.end_s)}，镜头时间为段内时间）`, `Showing ${seg.seg_id} (${clock(seg.start_s)}–${clock(seg.end_s)}; times are within the segment)`), h('button', { class: 'ghost small', onclick: () => { c.seg = null; drawTimeline(); drawInspector(); } }, tr('回到整片', 'Back to whole'))); }
      }
      if (!cap) { put($pane, c.files ? empty('这条长片没有 caption_v3.json', 'No caption_v3.json for this case') : h('p', { class: 'muted lf-loading' }, tr('读取中…', 'Loading…'))); return; }
      const v3 = cap.caption_v3 || {};
      const audit = cap.audit || {};
      const shots = segNote ? (v3.shots || []) : c.shots.length ? c.shots : (v3.shots || []);
      const offset = segNote ? Number(seg.start_s) || 0 : 0;
      put($pane,
        segNote,
        h('div', { class: 'lf-meta' },
          h('span', { class: 'lf-pill mono' }, `tier ${cap.tier || audit.tier || 'L2'}`),
          audit.proxy_verified ? h('span', { class: 'lf-pill ok' }, tr('代理校验通过', 'proxy verified')) : null,
          h('span', { class: 'lf-pill' }, tr(`${shots.length} 镜`, `${shots.length} shots`)),
          h('span', { class: 'lf-pill' }, tr(`${(audit.subjects || []).length} 组锚点`, `${(audit.subjects || []).length} anchors`))),
        v3.overview ? h('section', { class: 'lf-block' }, h('h4', {}, tr('画面总览', 'Overview')), h('p', {}, plain(v3.overview))) : null,
        h('section', { class: 'lf-block' }, h('h4', {}, tr('逐镜分镜 · 点击跳转', 'Shots · click to seek')),
          h('div', { class: 'lf-shotcards' }, shots.map((s, i) => h('button', {
            class: 'lf-shotcard', 'data-i': String(segNote ? -1 : i),
            onclick: () => seek(offset + (Number(s.start_time) || 0) + 0.001),
          },
            h('span', { class: 'lf-shothead' }, h('b', { class: 'mono' }, `#${pad(s.shot_index || i + 1)}`), h('span', { class: 'mono muted' }, `${secs(offset + Number(s.start_time))} – ${secs(offset + Number(s.end_time))}`), h('span', { class: 'lf-len mono' }, secs(Number(s.end_time) - Number(s.start_time)))),
            h('span', { class: 'lf-shotdesc' }, plain(s.description)))))),
        (audit.subjects || []).length ? h('section', { class: 'lf-block' }, h('h4', {}, tr('空间实体锚点', 'Spatial anchors')),
          h('div', { class: 'lf-anchors' }, audit.subjects.map((s, i) => h('div', { class: 'lf-anchor' },
            h('span', { class: 'lf-anchorn mono' }, `A${i + 1}`),
            h('div', {}, h('b', {}, plain(s.anchor)), h('p', {}, plain(s.appearance))))))) : null,
        cap.reference_role ? h('section', { class: 'lf-callout' }, h('h4', {}, tr('白模参考的用法（reference_role）', 'How to use the white-model reference')), h('p', {}, plain(cap.reference_role))) : null,
        (audit.omitted_conflicts || []).length ? h('section', { class: 'lf-block' }, h('h4', {}, tr('白模省略与取舍', 'Omissions & conflicts')),
          h('ul', { class: 'lf-omit' }, audit.omitted_conflicts.map((s) => h('li', {}, plain(s))))) : null,
        v3.watermark ? h('p', { class: 'lf-foot muted' }, tr('画面文字/水印：', 'On-screen text: '), plain(v3.watermark)) : null);
    }

    async function paneDialogue(c) {
      const fullRel = lf(c.x).fullDialogue;
      if (!hasFile('flova_dialogue_excerpt.md') && !fullRel) {
        put($pane, h('div', { class: 'lf-emptystate' }, h('b', {}, tr('这条是影视剧片段，没有创作对话', 'This is a film clip; there is no director dialogue')),
          h('p', { class: 'muted' }, tr('Flova 长片才带多轮导演对话。看看「分镜与锚点」和「3D 轨迹代码」。', 'Only Flova cases carry multi-turn director dialogue. See Shots & anchors and Blender code.'))));
        return;
      }
      loading();
      const md = c.dialogueFull || await readCase(c, 'flova_dialogue_excerpt.md');
      if (c.my !== token || c.tab !== 'dialogue') return;
      const { head, turns } = parseDialogue(md);
      const search = h('input', { type: 'search', class: 'lf-search', placeholder: tr('在对话里搜关键词', 'Search the dialogue'), value: c.dialogueQ || '' });
      const hits = h('span', { class: 'muted lf-hits' });
      const box = h('div', { class: 'lf-chat' });
      let limit = 40;
      const draw = () => {
        c.dialogueQ = search.value;
        const n = search.value.trim();
        const shown = turns.filter((t) => !n || `${t.role}\n${t.body}`.toLowerCase().includes(n.toLowerCase()));
        let total = 0;
        put(box, shown.slice(0, limit).map((t) => {
          const body = h('div', { class: 'md', html: window.md.render(t.body || '') });
          total += highlight(body, n);
          return h('div', { class: `lf-turn ${t.user ? 'user' : 'bot'}` }, h('span', { class: 'lf-who mono' }, `T${pad(t.n)} · ${t.role}`), h('div', { class: 'lf-bubble' }, body));
        }), shown.length > limit ? h('button', { class: 'ghost small lf-more', onclick: () => { limit += 40; draw(); } }, tr(`再看 ${Math.min(40, shown.length - limit)} 轮（共 ${shown.length}）`, `Show more (${shown.length})`)) : null,
        shown.length ? null : h('p', { class: 'muted' }, tr('没有匹配的对话', 'No matching turns')));
        hits.textContent = n ? tr(`${shown.length} 轮 · ${total} 处`, `${shown.length} turns · ${total} hits`) : tr(`${turns.length} 轮`, `${turns.length} turns`);
      };
      search.addEventListener('input', () => { limit = 40; draw(); });
      const loadBtn = fullRel && !c.dialogueFull ? h('button', { class: 'small', onclick: (e) => guard(async () => {
        e.target.disabled = true; e.target.textContent = tr('加载中…', 'Loading…');
        const t = await readLong(c, fullRel);
        if (c.my !== token) return;
        if (!t) { e.target.textContent = tr('完整对话还没有发布', 'Full dialogue not published yet'); return; }
        c.dialogueFull = t;
        paneDialogue(c);
      }) }, tr('加载完整未截断对话', 'Load the full, untruncated dialogue')) : null;
      put($pane,
        h('div', { class: 'lf-panebar' }, search, hits, h('span', { class: 'grow' }), c.dialogueFull ? h('span', { class: 'lf-pill ok' }, tr('完整对话', 'full dialogue')) : h('span', { class: 'lf-pill' }, tr('节选', 'excerpt')), loadBtn),
        head.trim() ? h('div', { class: 'md lf-dialoguehead', html: window.md.render(head) }) : null,
        box);
      draw();
    }

    async function panePrompts(c) {
      const fullRel = lf(c.x).fullPrompts;
      if (!hasFile('flova_prompts_sample.json') && !fullRel) {
        put($pane, h('div', { class: 'lf-emptystate' }, h('b', {}, tr('这条是影视剧片段，没有节点提示词', 'This is a film clip; there are no node prompts')),
          h('p', { class: 'muted' }, tr('影视剧白模的文字依据在「分镜与锚点」里。', 'For film clips the text lives in Shots & anchors.'))));
        return;
      }
      loading();
      const raw = c.promptsFull ? null : await readCase(c, 'flova_prompts_sample.json');
      if (c.my !== token || c.tab !== 'prompts') return;
      const meta = c.promptsFull ? null : parseJSON(raw);
      const all = c.promptsFull || parsePrompts(raw, false);
      const types = ['all', 'video', 'image', 'audio'];
      const n = (k) => (k === 'all' ? all.length : all.filter((p) => promptType(p) === k).length);
      const search = h('input', { type: 'search', class: 'lf-search', placeholder: tr('搜提示词、节点名、模型', 'Search prompts, nodes, models'), value: c.promptQ || '' });
      const pillsRow = h('div', { class: 'lf-typepills' });
      const box = h('div', { class: 'lf-prompts' });
      const draw = () => {
        c.promptQ = search.value;
        const type = c.promptType || 'all';
        put(pillsRow, types.map((k) => h('button', { class: `chip small ${type === k ? 'on' : ''}`, disabled: k !== 'all' && !n(k), onclick: () => { c.promptType = k; draw(); } }, k === 'all' ? tr('全部', 'All') : k, ' ', h('span', {}, String(n(k))))));
        const q = search.value.trim().toLowerCase();
        const shown = all.filter((p) => (type === 'all' || promptType(p) === type) && (!q || `${p.name || ''} ${p.node_id || ''} ${p.model || ''} ${promptText(p)}`.toLowerCase().includes(q)));
        put(box, shown.slice(0, 200).map((p, i) => {
          const text = promptText(p);
          const bodyEl = h('p', { class: 'lf-ptext' }, text);
          highlight(bodyEl, search.value.trim());
          return h('article', { class: 'lf-prompt' },
            h('div', { class: 'lf-phead' },
              h('span', { class: `lf-type t-${promptType(p)}` }, promptType(p)),
              h('b', { class: 'mono' }, p.name || p.node_id || `#${i + 1}`),
              h('span', { class: 'muted mono' }, [p.duration ? `${p.duration}s` : null, p.resolution, p.model ? `model ${p.model}` : null].filter(Boolean).join(' · ')),
              h('span', { class: 'grow' }),
              h('button', { class: 'ghost small', onclick: async () => toast(await copyText(text) ? tr('已复制提示词', 'Prompt copied') : tr('复制失败', 'Copy failed')) }, tr('复制', 'Copy'))),
            h('div', { class: 'lf-pbody', onclick: (e) => e.currentTarget.classList.toggle('open') }, bodyEl));
        }), shown.length ? (shown.length > 200 ? h('p', { class: 'muted' }, tr(`只列前 200 条，共 ${shown.length} 条；用搜索缩小范围`, `First 200 of ${shown.length}; search to narrow`)) : null) : h('p', { class: 'muted' }, tr('没有匹配的提示词', 'No matching prompts')));
      };
      search.addEventListener('input', draw);
      const loadBtn = fullRel && !c.promptsFull ? h('button', { class: 'small', onclick: (e) => guard(async () => {
        e.target.disabled = true; e.target.textContent = tr('加载中…', 'Loading…');
        const t = await readLong(c, fullRel);
        if (c.my !== token) return;
        const list = parsePrompts(t, /\.jsonl$/.test(fullRel));
        if (!list.length) { e.target.textContent = tr('全量提示词还没有发布', 'Full prompts not published yet'); return; }
        c.promptsFull = list;
        panePrompts(c);
      }) }, tr('加载全量提示词', 'Load all prompts')) : null;
      put($pane,
        h('div', { class: 'lf-panebar' }, search, h('span', { class: 'grow' }),
          c.promptsFull ? h('span', { class: 'lf-pill ok' }, tr(`全量 ${all.length} 条`, `all ${all.length}`)) : h('span', { class: 'lf-pill' }, meta && meta.total_prompts_in_work ? tr(`样例 ${all.length} / 全作品 ${meta.total_prompts_in_work}`, `sample ${all.length} of ${meta.total_prompts_in_work}`) : tr(`样例 ${all.length}`, `sample ${all.length}`)),
          loadBtn),
        pillsRow, box);
      draw();
    }

    async function paneCode(c) {
      const segs = (c.manifest && c.manifest.segments) || [];
      const seg = c.seg && segs.find((s) => s.seg_id === c.seg);
      loading();
      let src = null;
      let label = 'solution.py';
      if (seg && seg.solution_path) {
        src = await guard(() => readLong(c, seg.solution_path));
        label = `${seg.seg_id}/solution.py`;
      } else src = await readCase(c, 'solution.py');
      if (c.my !== token || c.tab !== 'code') return;
      const picker = segs.length > 1 ? h('select', {
        class: 'lf-segpick', 'aria-label': tr('选择段', 'Segment'),
        onchange: (e) => { c.seg = e.target.value || null; const s = segs.find((z) => z.seg_id === c.seg); if (s) seek(Number(s.start_s) || 0); drawTimeline(); drawInspector(); },
      }, h('option', { value: '' }, tr('整片 · 内置 solution.py', 'Whole · bundled solution.py')),
      segs.map((s) => { const o = h('option', { value: s.seg_id }, `${s.seg_id} · ${clock(s.start_s)}–${clock(s.end_s)}${s.solution_path ? '' : tr('（无代码）', ' (no code)')}`); if (s.seg_id === c.seg) o.selected = true; return o; })) : null;
      const cmd = 'blender --background --factory-startup --python solution.py';
      if (!src) {
        put($pane, h('div', { class: 'lf-panebar' }, picker), empty('这一段还没有发布 solution.py', 'No solution.py published for this segment'));
        return;
      }
      const lines = src.split('\n').length;
      const code = h('code', {});
      code.append(pyNodes(src));
      put($pane,
        h('div', { class: 'lf-panebar' }, picker, h('b', { class: 'mono' }, label), h('span', { class: 'muted mono' }, tr(`${lines} 行 · ${(src.length / 1024).toFixed(1)} KB`, `${lines} lines · ${(src.length / 1024).toFixed(1)} KB`)), h('span', { class: 'grow' }),
          h('button', { class: 'small', onclick: async () => toast(await copyText(src) ? tr('已复制 solution.py', 'solution.py copied') : tr('复制失败', 'Copy failed')) }, tr('复制代码', 'Copy code'))),
        h('div', { class: 'lf-cmd' }, h('span', { class: 'muted' }, 'Blender 5.2.2 LTS'), h('code', { class: 'mono' }, cmd),
          h('button', { class: 'ghost small', onclick: async () => toast(await copyText(cmd) ? tr('已复制命令', 'Command copied') : tr('复制失败', 'Copy failed')) }, tr('复制', 'Copy'))),
        h('pre', { class: 'lf-code' }, code));
    }

    async function paneSkill(c) {
      loading();
      const md = await readCase(c, 'SKILL.md');
      if (c.my !== token || c.tab !== 'skill') return;
      const viewer = h('div', { class: 'lf-fileview' });
      const go = { 'caption_v3.json': 'shots', 'flova_dialogue_excerpt.md': 'dialogue', 'flova_prompts_sample.json': 'prompts', 'solution.py': 'code' };
      put($pane,
        h('div', { class: 'lf-files' }, h('span', { class: 'muted' }, tr(`${(c.files || []).length} 个内置文件：`, `${(c.files || []).length} bundled files:`)),
          (c.files || []).map((f) => h('button', { class: 'chip small', onclick: () => guard(async () => {
            if (go[f]) { c.tab = go[f]; state.lfTab = c.tab; drawInspector(); return; }
            const t = await readCase(c, f);
            put(viewer, h('div', { class: 'lf-panebar' }, h('b', { class: 'mono' }, f), h('span', { class: 'grow' }), h('button', { class: 'ghost small', onclick: () => put(viewer) }, tr('收起', 'Close'))),
              /\.md$/.test(f) ? h('div', { class: 'md', html: window.md.render(t || '') }) : h('pre', { class: 'lf-code' }, t || ''));
          }) }, f))),
        viewer,
        h('div', { class: 'md lf-skillmd', html: window.md.render(md || '') }));
    }

    // ---------- public ----------
    drawList();
    const start = items.find((x) => x.path === state.lfSel) || visible()[0] || items[0];
    select(start || null);
    return {
      el,
      update(next) {
        if (next.items) items = next.items;
        if (next.query != null) query = next.query;
        drawList();
        if (!sel || !items.some((x) => x.path === sel.path)) select(visible()[0] || items[0] || null);
      },
      destroy() { token++; stopVideo(); },
    };
  };

  // Exposed for tests and the console.
  window.renderLongform3D.parseDialogue = parseDialogue;
  window.renderLongform3D.parsePrompts = parsePrompts;
})();
