// URL policy and the consequential-action gate for the scout browser.
// Pure functions: no Electron imports, so they can be unit tested with node --test.

export const DEFAULT_ALLOWED_HOSTS = [
  'x.com',
  'twitter.com',
  't.co',
  'twimg.com',
];

// Hosts a user can opt into from Settings.
export const OPTIONAL_HOSTS = [
  'youtube.com',
  'youtu.be',
  'bilibili.com',
  'github.com',
  'reddit.com',
  'vimeo.com',
  'instagram.com',
  'tiktok.com',
  'xiaohongshu.com',
];

const HISTORY_KEYWORDS = new Set(['back', 'forward', 'reload']);

function hostMatches(host, allowed) {
  host = host.toLowerCase().replace(/\.$/, '');
  return allowed.some((a) => host === a || host.endsWith('.' + a));
}

function isPrivateHost(host) {
  host = host.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host.startsWith('[')) return true; // IPv6 literals: refuse outright
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * Normalise and check a URL the agent (or a page) wants to open.
 * Returns {ok:true, url} | {ok:true, history:'back'|'forward'|'reload'} | {ok:false, reason}.
 */
export function checkUrl(raw, allowedHosts = DEFAULT_ALLOWED_HOSTS) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, reason: 'Empty URL.' };
  const s = raw.trim();
  if (HISTORY_KEYWORDS.has(s.toLowerCase())) return { ok: true, history: s.toLowerCase() };
  let candidate = s;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) candidate = 'https://' + candidate;
  let u;
  try {
    u = new URL(candidate);
  } catch {
    return { ok: false, reason: `Could not parse URL: ${s.slice(0, 200)}` };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return { ok: false, reason: 'Navigation refused. Only http and https URLs are allowed.' };
  }
  if (u.username || u.password) return { ok: false, reason: 'Navigation refused. URLs with credentials are not allowed.' };
  if (isPrivateHost(u.hostname)) return { ok: false, reason: 'Navigation refused. Local and private network addresses are blocked.' };
  if (!hostMatches(u.hostname, allowedHosts)) {
    return {
      ok: false,
      reason: `Navigation refused. ${u.hostname} is not on the allowlist (${allowedHosts.join(', ')}). The user can add sites in Settings.`,
    };
  }
  return { ok: true, url: u.toString() };
}

/** Strip query strings and fragments from a URL before showing it to the model (tokens, tracking). */
export function sanitizeUrlForModel(raw) {
  try {
    const u = new URL(raw);
    // Keep the query for search pages; it carries the search terms, not secrets.
    const keepQuery = /(^|\.)x\.com$|(^|\.)twitter\.com$/.test(u.hostname) && u.pathname.startsWith('/search');
    const out = u.origin + u.pathname + (keepQuery ? u.search : '');
    return out.replace(/[\u0000-\u001f\u2028\u2029]/g, ' ').slice(0, 2000);
  } catch {
    return String(raw).replace(/[\u0000-\u001f\u2028\u2029]/g, ' ').slice(0, 2000);
  }
}

export function sanitizeTitle(t) {
  return String(t || '').replace(/[\u0000-\u001f\u2028\u2029]/g, ' ').trim().slice(0, 300);
}

// Actions that change the user's account or publish something. The scout is read-only research,
// so any click that lands on one of these needs an explicit yes from the user.
const RISKY_TESTIDS = [
  'like', 'unlike', 'retweet', 'unretweet', 'retweetConfirm', 'reply', 'tweetButton', 'tweetButtonInline',
  'confirmationSheetConfirm', 'sendDMFromProfile', 'dmComposerSendButton', 'block', 'unblock', 'mute',
  'bookmark', 'removeBookmark', 'deleteTweet', 'follow', 'unfollow',
];
const RISKY_WORDS = /\b(like|unlike|repost|retweet|reply|post|tweet|follow|unfollow|send|delete|remove|block|mute|report|subscribe|bookmark|log ?out|sign ?out|pay|buy|purchase|confirm)\b|点赞|喜欢|转发|转推|回复|发布|发帖|发送|关注|删除|屏蔽|静音|举报|订阅|收藏|退出登录|付款|购买|确认/i;

/**
 * Decide whether an element the agent is about to click needs user confirmation.
 * `info` comes from the page script: {role, name, testid, tag, href, editable}.
 */
export function riskOfElement(info) {
  if (!info) return null;
  const testid = String(info.testid || '');
  if (testid && RISKY_TESTIDS.some((t) => testid === t || testid.endsWith('-' + t) || testid.startsWith(t))) {
    return `data-testid="${testid}"`;
  }
  // Links only navigate; the URL policy covers them. Buttons and menu items can act.
  const role = String(info.role || '');
  if (role === 'link' && info.href) return null;
  const label = `${info.name || ''}`.slice(0, 200);
  if ((role === 'button' || role === 'menuitem' || role === 'switch' || info.tag === 'button') && RISKY_WORDS.test(label)) {
    return `${role || info.tag} "${label}"`;
  }
  return null;
}

/** Typing into a compose box on X (or any editable that is a post/DM composer) needs confirmation. */
export function riskOfTyping(focusInfo) {
  if (!focusInfo) return null;
  const testid = String(focusInfo.testid || '');
  if (/tweetTextarea|dmComposer|replyTextarea|composer/i.test(testid)) return `compose box (${testid})`;
  if (focusInfo.editable && /post|tweet|reply|message|发帖|回复|私信/i.test(`${focusInfo.name || ''}`)) {
    return `editable "${String(focusInfo.name).slice(0, 80)}"`;
  }
  return null;
}
