// Translate the browser toolset's key strings ("Enter", "ctrl+a", "Backspace Backspace")
// into Chrome DevTools Protocol Input.dispatchKeyEvent parameters. Pure, unit tested.

const NAMED = {
  enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  return: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  tab: { key: 'Tab', code: 'Tab', vk: 9 },
  escape: { key: 'Escape', code: 'Escape', vk: 27 },
  esc: { key: 'Escape', code: 'Escape', vk: 27 },
  backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  delete: { key: 'Delete', code: 'Delete', vk: 46 },
  space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  arrowup: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  arrowdown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  arrowright: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  up: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  down: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  right: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  home: { key: 'Home', code: 'Home', vk: 36 },
  end: { key: 'End', code: 'End', vk: 35 },
  pageup: { key: 'PageUp', code: 'PageUp', vk: 33 },
  pagedown: { key: 'PageDown', code: 'PageDown', vk: 34 },
  page_up: { key: 'PageUp', code: 'PageUp', vk: 33 },
  page_down: { key: 'PageDown', code: 'PageDown', vk: 34 },
};
for (let i = 1; i <= 12; i++) NAMED['f' + i] = { key: 'F' + i, code: 'F' + i, vk: 111 + i };

const MODIFIERS = {
  alt: 1, option: 1,
  ctrl: 2, control: 2,
  meta: 4, cmd: 4, command: 4, super: 4, win: 4,
  shift: 8,
};
const MOD_KEYS = {
  1: { key: 'Alt', code: 'AltLeft', vk: 18 },
  2: { key: 'Control', code: 'ControlLeft', vk: 17 },
  4: { key: 'Meta', code: 'MetaLeft', vk: 91 },
  8: { key: 'Shift', code: 'ShiftLeft', vk: 16 },
};

function charKey(ch) {
  const upper = ch.toUpperCase();
  if (/^[a-z]$/i.test(ch)) return { key: ch, code: 'Key' + upper, vk: upper.charCodeAt(0), text: ch };
  if (/^[0-9]$/.test(ch)) return { key: ch, code: 'Digit' + ch, vk: ch.charCodeAt(0), text: ch };
  const punct = {
    '/': ['Slash', 191], '.': ['Period', 190], ',': ['Comma', 188], '-': ['Minus', 189], '=': ['Equal', 187],
    ';': ['Semicolon', 186], "'": ['Quote', 222], '[': ['BracketLeft', 219], ']': ['BracketRight', 221],
    '\\': ['Backslash', 220], '`': ['Backquote', 192],
  };
  if (punct[ch]) return { key: ch, code: punct[ch][0], vk: punct[ch][1], text: ch };
  return { key: ch, code: '', vk: 0, text: ch };
}

/** Parse one chord such as "ctrl+shift+t" into {modifiers, key}. Throws on unknown names. */
export function parseChord(chord) {
  const parts = chord.split('+').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) throw new Error(`Empty key chord "${chord}".`);
  let modifiers = 0;
  const modList = [];
  for (const p of parts.slice(0, -1)) {
    const m = MODIFIERS[p.toLowerCase()];
    if (!m) throw new Error(`Unknown modifier "${p}" in "${chord}".`);
    modifiers |= m;
    modList.push(m);
  }
  const last = parts[parts.length - 1];
  const lower = last.toLowerCase();
  let main;
  if (NAMED[lower]) main = NAMED[lower];
  else if (MODIFIERS[lower]) main = MOD_KEYS[MODIFIERS[lower]];
  else if ([...last].length === 1) main = charKey(last);
  else throw new Error(`Unknown key "${last}" in "${chord}".`);
  return { modifiers, modList, main };
}

/**
 * Turn a key string into the ordered list of CDP Input.dispatchKeyEvent param objects.
 * Text is only attached when no ctrl/meta/alt modifier is held (otherwise it is a shortcut).
 */
export function keyEvents(text, repeat = 1) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Key text is empty.');
  const n = Math.max(1, Math.min(100, Number.isFinite(repeat) ? Math.floor(repeat) : 1));
  const chords = text.trim().split(/\s+/);
  const parsed = chords.map(parseChord);
  const events = [];
  for (let r = 0; r < n; r++) {
    for (const { modifiers, modList, main } of parsed) {
      let held = 0;
      for (const m of modList) {
        held |= m;
        const k = MOD_KEYS[m];
        events.push({ type: 'rawKeyDown', key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: held });
      }
      const shortcut = (modifiers & (1 | 2 | 4)) !== 0;
      const down = {
        type: main.text && !shortcut ? 'keyDown' : 'rawKeyDown',
        key: main.key,
        code: main.code,
        windowsVirtualKeyCode: main.vk,
        modifiers,
      };
      if (main.text && !shortcut) {
        down.text = modifiers & 8 && main.text.length === 1 ? main.text.toUpperCase() : main.text;
        down.unmodifiedText = main.text;
      }
      events.push(down);
      events.push({ type: 'keyUp', key: main.key, code: main.code, windowsVirtualKeyCode: main.vk, modifiers });
      for (const m of [...modList].reverse()) {
        held &= ~m;
        const k = MOD_KEYS[m];
        events.push({ type: 'keyUp', key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: held });
      }
    }
  }
  return events;
}

/** CDP modifier bitmask for a "shift" / "ctrl+shift" modifiers string on clicks. */
export function modifierMask(mods) {
  if (!mods) return 0;
  let mask = 0;
  for (const p of String(mods).split('+')) {
    const m = MODIFIERS[p.trim().toLowerCase()];
    if (!m) throw new Error(`Unknown modifier "${p}".`);
    mask |= m;
  }
  return mask;
}
