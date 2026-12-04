// Code that runs inside an Electron isolated world in the scout tab. The page's own scripts
// cannot see or tamper with this world, but it shares the DOM. Element references (ref_N)
// live here: they are assigned once per element and never renumbered, so references the
// model holds stay valid until the element leaves the document.

function pageAgent(cmd, arg) {
  const W = window;
  if (!W.__sslab) W.__sslab = { byId: new Map(), ids: new WeakMap(), next: 1 };
  const S = W.__sslab;
  const vw = W.innerWidth;
  const vh = W.innerHeight;

  const INTERACTIVE = new Set([
    'link', 'button', 'textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'slider', 'menuitem',
    'menuitemcheckbox', 'menuitemradio', 'tab', 'option', 'switch', 'spinbutton', 'listbox',
  ]);
  const LANDMARK = new Set([
    'heading', 'img', 'video', 'article', 'navigation', 'main', 'dialog', 'list', 'listitem', 'region',
    'banner', 'complementary', 'contentinfo', 'form', 'search', 'table', 'row', 'cell', 'tablist', 'menu',
    'alert', 'status', 'time', 'figure',
  ]);

  function refOf(el) {
    let id = S.ids.get(el);
    if (!id) {
      id = 'ref_' + S.next++;
      S.ids.set(el, id);
      S.byId.set(id, el);
    }
    return id;
  }

  function roleOf(el) {
    const explicit = (el.getAttribute('role') || '').split(/\s+/)[0];
    if (explicit && explicit !== 'presentation' && explicit !== 'none' && explicit !== 'generic') return explicit;
    const tag = el.tagName.toLowerCase();
    switch (tag) {
      case 'a': return el.hasAttribute('href') ? 'link' : '';
      case 'button': return 'button';
      case 'summary': return 'button';
      case 'textarea': return 'textbox';
      case 'select': return el.multiple ? 'listbox' : 'combobox';
      case 'option': return 'option';
      case 'img': return el.getAttribute('alt') ? 'img' : '';
      case 'video': return 'video';
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': return 'heading';
      case 'article': return 'article';
      case 'nav': return 'navigation';
      case 'main': return 'main';
      case 'dialog': return 'dialog';
      case 'ul': case 'ol': return 'list';
      case 'li': return 'listitem';
      case 'form': return 'form';
      case 'table': return 'table';
      case 'time': return 'time';
      case 'figure': return 'figure';
      case 'input': {
        const t = (el.getAttribute('type') || 'text').toLowerCase();
        if (t === 'hidden') return '';
        if (t === 'checkbox') return 'checkbox';
        if (t === 'radio') return 'radio';
        if (t === 'range') return 'slider';
        if (t === 'number') return 'spinbutton';
        if (['submit', 'button', 'reset', 'image'].includes(t)) return 'button';
        if (t === 'search') return 'searchbox';
        return 'textbox';
      }
    }
    if (el.isContentEditable && el.getAttribute('contenteditable') !== null) return 'textbox';
    return '';
  }

  function clean(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  function nameOf(el, role) {
    const aria = el.getAttribute('aria-label');
    if (aria) return clean(aria, 160);
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((n) => n.innerText).join(' ');
      if (t.trim()) return clean(t, 160);
    }
    if (el.tagName === 'IMG') return clean(el.getAttribute('alt'), 160);
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
      const lab = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      return clean((lab && lab.innerText) || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name'), 120);
    }
    if (role === 'link' || role === 'button' || role === 'heading' || role === 'tab' || role === 'menuitem' ||
        role === 'option' || role === 'checkbox' || role === 'radio' || role === 'switch' || role === 'time') {
      const t = el.innerText || el.textContent;
      if (t && t.trim()) return clean(t, 160);
    }
    if (role === 'textbox' && el.isContentEditable) return clean(el.getAttribute('aria-placeholder') || el.innerText, 120);
    return clean(el.getAttribute('title'), 160);
  }

  function visible(el, all) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    if (all) return true;
    return r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
  }

  function directText(el) {
    let t = '';
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent;
    return clean(t, 300);
  }

  function describe(el, role, name) {
    let line = `${role} "${name.replace(/"/g, "'")}" [${refOf(el)}]`;
    if (role === 'link') {
      const href = el.getAttribute('href') || '';
      if (href && !href.startsWith('javascript:')) line += ` href=${clean(href, 160)}`;
    }
    if (role === 'textbox' || role === 'searchbox' || role === 'combobox') {
      const v = el.isContentEditable ? el.innerText : el.value;
      if (v) line += ` value="${clean(v, 120).replace(/"/g, "'")}"`;
    }
    if (role === 'checkbox' || role === 'radio' || role === 'switch') {
      const c = el.checked ?? el.getAttribute('aria-checked') === 'true';
      line += c ? ' checked' : ' unchecked';
    }
    const tid = el.getAttribute('data-testid');
    if (tid) line += ` testid=${clean(tid, 60)}`;
    return line;
  }

  function readPage({ filter, depth, ref }) {
    const all = filter === 'all';
    const interactiveOnly = filter === 'interactive';
    const maxDepth = Math.max(1, Math.min(40, Number(depth) || 15));
    let root = document.body;
    if (ref) {
      root = S.byId.get(ref);
      if (!root || !root.isConnected) return { error: `${ref} is stale or not found on the current page. Re-read the page to get fresh references.` };
    }
    const lines = [];
    let chars = 0;
    let truncated = false;
    const LIMIT = 50000;
    function push(s) {
      if (truncated) return;
      if (chars + s.length + 1 > LIMIT) { truncated = true; return; }
      lines.push(s);
      chars += s.length + 1;
    }
    function walk(el, d) {
      if (truncated || !el || el.nodeType !== 1) return;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'SVG' || tag === 'svg') return;
      if (el.getAttribute('aria-hidden') === 'true') return;
      const role = roleOf(el);
      let emitted = false;
      if (role) {
        const wanted = !interactiveOnly || INTERACTIVE.has(role);
        if (wanted && visible(el, all)) {
          const name = nameOf(el, role);
          const indent = interactiveOnly ? '' : '  '.repeat(Math.min(d, maxDepth));
          push(indent + describe(el, role, name));
          emitted = true;
          // Leaf-like controls: their text is already in the name.
          if (INTERACTIVE.has(role) && !el.querySelector('a[href],button,input,textarea,select,[role="button"],[role="link"],[role="option"],[role="menuitem"]')) return;
        }
      } else if (!interactiveOnly) {
        const t = directText(el);
        if (t.length >= 2 && visible(el, all)) push('  '.repeat(Math.min(d, maxDepth)) + `text "${t.replace(/"/g, "'")}"`);
      }
      const nd = emitted ? d + 1 : d;
      if (nd > maxDepth + 25) return;
      for (const c of el.children) walk(c, nd);
      if (el.shadowRoot) for (const c of el.shadowRoot.children) walk(c, nd);
    }
    walk(root, 0);
    let text = lines.join('\n');
    if (!text) text = interactiveOnly ? '(no visible interactive elements)' : '(empty page)';
    if (truncated) text += `\n[Output truncated at ${LIMIT} characters. Narrow the read with a smaller depth, filter "interactive", or a ref.]`;
    return { text };
  }

  function find({ query }) {
    const words = String(query || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
    if (!words.length) return { error: 'find needs a non-empty query.' };
    const scored = [];
    for (const el of document.querySelectorAll('*')) {
      const role = roleOf(el);
      if (!role) continue;
      if (!visible(el, true)) continue;
      const name = nameOf(el, role);
      const hay = `${role} ${name} ${el.getAttribute('placeholder') || ''} ${el.getAttribute('data-testid') || ''}`.toLowerCase();
      let s = 0;
      for (const w of words) if (hay.includes(w)) s += 1;
      if (s > 0) {
        if (INTERACTIVE.has(role)) s += 0.5;
        const r = el.getBoundingClientRect();
        if (r.top >= 0 && r.top < vh) s += 0.25;
        scored.push([s, el, role, name]);
      }
    }
    scored.sort((a, b) => b[0] - a[0]);
    const out = scored.slice(0, 20).map(([, el, role, name]) => describe(el, role, name));
    return { text: out.length ? out.join('\n') : `(no elements match "${clean(query, 80)}")` };
  }

  function pageText() {
    const main = document.querySelector('main') || document.body;
    let t = (main.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    if (t.length > 50000) t = t.slice(0, 50000) + '\n[Truncated at 50,000 characters.]';
    return { text: t || '(no visible text)' };
  }

  function infoOf(el) {
    if (!el) return null;
    const target = el.closest('a[href],button,[role],input,textarea,select,[contenteditable="true"],[data-testid]') || el;
    const role = roleOf(target) || target.tagName.toLowerCase();
    let testid = target.getAttribute('data-testid') || '';
    if (!testid) {
      const t2 = el.closest('[data-testid]');
      if (t2) testid = t2.getAttribute('data-testid');
    }
    return {
      role,
      tag: target.tagName.toLowerCase(),
      name: nameOf(target, role),
      testid,
      href: target.getAttribute('href') || '',
      editable: !!target.isContentEditable,
    };
  }

  function resolve({ ref, scroll }) {
    const el = S.byId.get(ref);
    if (!el || !el.isConnected) return { error: `${ref} is stale or not found on the current page. Re-read the page to get fresh references.` };
    let r = el.getBoundingClientRect();
    if (scroll !== false && (r.top < 0 || r.bottom > vh || r.left < 0 || r.right > vw)) {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      r = el.getBoundingClientRect();
    }
    if (r.width < 1 || r.height < 1) return { error: `${ref} is not visible (zero size). Re-read the page.` };
    const x = Math.round(Math.min(vw - 1, Math.max(0, r.left + r.width / 2)));
    const y = Math.round(Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
    return { x, y, info: infoOf(el) };
  }

  function atPoint({ x, y }) {
    return { info: infoOf(document.elementFromPoint(x, y)) };
  }

  function focused() {
    const el = document.activeElement;
    if (!el || el === document.body) return { info: null };
    return { info: infoOf(el) };
  }

  function formInput({ ref, value }) {
    const el = S.byId.get(ref);
    if (!el || !el.isConnected) return { error: `${ref} is stale or not found on the current page. Re-read the page to get fresh references.` };
    const tag = el.tagName;
    if (tag === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
      if (el.checked !== !!value) el.click();
      return { text: `Set ${ref} to ${el.checked ? 'checked' : 'unchecked'}.` };
    }
    if (tag === 'SELECT') {
      const v = String(value);
      const opt = [...el.options].find((o) => o.value === v) || [...el.options].find((o) => o.text.trim() === v);
      if (!opt) return { error: `No option "${clean(v, 60)}" in ${ref}.` };
      el.value = opt.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { text: `Selected "${clean(opt.text, 60)}" in ${ref}.` };
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      const proto = tag === 'INPUT' ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      el.focus();
      setter.call(el, String(value));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { text: `Set ${ref} value.` };
    }
    return { error: `${ref} is not a form field; click it and use type instead.` };
  }

  function scrollTo({ ref }) {
    const el = S.byId.get(ref);
    if (!el || !el.isConnected) return { error: `${ref} is stale or not found on the current page. Re-read the page to get fresh references.` };
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    return { text: `Scrolled ${ref} into view.` };
  }

  // Structured view of X posts on the page: used to fill candidate metadata.
  function xPosts({ limit }) {
    const out = [];
    for (const art of document.querySelectorAll('article[data-testid="tweet"]')) {
      if (out.length >= (limit || 20)) break;
      const textEl = art.querySelector('[data-testid="tweetText"]');
      const timeEl = art.querySelector('time');
      const statusA = timeEl && timeEl.closest('a[href*="/status/"]');
      const userEl = art.querySelector('[data-testid="User-Name"]');
      const handleA = userEl && [...userEl.querySelectorAll('a[href^="/"]')].find((a) => /^\/[A-Za-z0-9_]{1,15}$/.test(a.getAttribute('href')));
      const stat = (id) => {
        const b = art.querySelector(`[data-testid="${id}"]`);
        return b ? clean(b.getAttribute('aria-label') || b.innerText, 60) : '';
      };
      out.push({
        url: statusA ? new URL(statusA.getAttribute('href'), location.origin).toString() : '',
        handle: handleA ? handleA.getAttribute('href').slice(1) : '',
        display_name: userEl ? clean(userEl.innerText.split('\n')[0], 80) : '',
        time: timeEl ? timeEl.getAttribute('datetime') : '',
        text: textEl ? textEl.innerText.slice(0, 4000) : '',
        has_video: !!art.querySelector('video,[data-testid="videoPlayer"],[data-testid="videoComponent"]'),
        has_image: !!art.querySelector('[data-testid="tweetPhoto"] img'),
        replies: stat('reply'),
        reposts: stat('retweet'),
        likes: stat('like'),
        views: clean((art.querySelector('a[href$="/analytics"]') || {}).innerText || '', 30),
      });
    }
    return { posts: out };
  }

  switch (cmd) {
    case 'read_page': return readPage(arg || {});
    case 'find': return find(arg || {});
    case 'get_page_text': return pageText();
    case 'resolve': return resolve(arg || {});
    case 'at_point': return atPoint(arg || {});
    case 'focused': return focused();
    case 'form_input': return formInput(arg || {});
    case 'scroll_to': return scrollTo(arg || {});
    case 'x_posts': return xPosts(arg || {});
    case 'viewport': return { width: vw, height: vh, scrollY: W.scrollY, url: location.href, title: document.title };
    default: return { error: `unknown page command ${cmd}` };
  }
}

export const PAGE_AGENT_SOURCE = pageAgent.toString();

/** Build the code string for one call; args are passed as JSON, never interpolated as code. */
export function pageCall(cmd, arg) {
  return `(${PAGE_AGENT_SOURCE})(${JSON.stringify(cmd)}, ${JSON.stringify(arg ?? {})})`;
}
