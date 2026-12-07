/**
 * Was every line of a script spoken? A take is transcribed and its words compared with the script, line by
 * line, on letters and digits alone (punctuation, case and [sigh]-style tags dropped). The script and the
 * transcript are aligned as wholes (the longest common subsequence, in order), so a line is credited only with
 * letters heard between the lines around it: a paraphrased line cannot borrow from the next one, and a missing
 * line finds nothing left to match.
 */

export function speakable(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Above this many cells the whole alignment would cost too much memory; lines are then matched one window at a time. */
const MAX_CELLS = 40_000_000;

/** For each line, the share of its letters heard in order (0–1); a line with nothing to say counts as heard. */
export function lineCoverage(lines: string[], heard: string): number[] {
  const want = lines.map((l) => Array.from(speakable(l)));
  const said = Array.from(speakable(heard));
  const script = want.flat();
  if (!script.length) return lines.map(() => 1);
  const hit = (script.length + 1) * (said.length + 1) <= MAX_CELLS ? alignWhole(script, said) : alignByWindow(want, said);
  const out: number[] = [];
  let at = 0;
  for (const w of want) {
    let n = 0;
    for (let k = at; k < at + w.length; k++) n += hit[k]!;
    out.push(w.length ? n / w.length : 1);
    at += w.length;
  }
  return out;
}

/**
 * Which script letters the longest common subsequence keeps. Scores run in two rows; the path is kept as two bits
 * a cell (diagonal, up, left) and walked back from the end.
 */
function alignWhole(a: string[], b: string[]): Uint8Array {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const path = new Uint8Array(Math.ceil(((n + 1) * w) / 4));
  const set = (i: number, j: number, d: number) => {
    const c = i * w + j;
    path[c >> 2]! |= d << ((c & 3) * 2);
  };
  const get = (i: number, j: number) => {
    const c = i * w + j;
    return (path[c >> 2]! >> ((c & 3) * 2)) & 3;
  };
  let prev = new Uint32Array(w);
  let row = new Uint32Array(w);
  for (let i = 1; i <= n; i++) {
    row[0] = 0;
    for (let j = 1; j <= m; j++) {
      if (a[i - 1] === b[j - 1]) {
        row[j] = prev[j - 1]! + 1;
        set(i, j, 1);
      } else if (prev[j]! >= row[j - 1]!) {
        row[j] = prev[j]!;
        set(i, j, 2);
      } else {
        row[j] = row[j - 1]!;
        set(i, j, 3);
      }
    }
    [prev, row] = [row, prev];
  }
  const hit = new Uint8Array(n);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const d = get(i, j);
    if (d === 1) {
      hit[i - 1] = 1;
      i--;
      j--;
    } else if (d === 2) i--;
    else j--;
  }
  return hit;
}

/** For very long scripts: each line matched inside a window just after the previous match. */
function alignByWindow(want: string[][], said: string[]): Uint8Array {
  const hit = new Uint8Array(want.reduce((n, w) => n + w.length, 0));
  let at = 0;
  let base = 0;
  for (const line of want) {
    const win = said.slice(at, Math.min(said.length, at + line.length * 3 + 12));
    const w = win.length + 1;
    const lcs = new Uint16Array((line.length + 1) * w);
    for (let i = 1; i <= line.length; i++)
      for (let j = 1; j <= win.length; j++)
        lcs[i * w + j] = line[i - 1] === win[j - 1] ? lcs[(i - 1) * w + j - 1]! + 1 : Math.max(lcs[(i - 1) * w + j]!, lcs[i * w + j - 1]!);
    const row = line.length * w;
    const best = lcs[row + win.length]!;
    let end = 0;
    while (end < win.length && lcs[row + end]! < best) end++;
    // Credit the line's letters on the path back from the earliest full match.
    for (let i = line.length, j = end; i > 0 && j > 0; ) {
      if (line[i - 1] === win[j - 1] && lcs[i * w + j] === lcs[(i - 1) * w + j - 1]! + 1) {
        hit[base + i - 1] = 1;
        i--;
        j--;
      } else if (lcs[(i - 1) * w + j]! >= lcs[i * w + j - 1]!) i--;
      else j--;
    }
    if (best / Math.max(1, line.length) >= 0.5) at += end;
    base += line.length;
  }
  return hit;
}

/** Lines judged missing: at least three letters to say, and less than half of them heard. */
export function missingLines(lines: string[], heard: string): number[] {
  const cov = lineCoverage(lines, heard);
  return lines.map((l, i) => (Array.from(speakable(l)).length >= 3 && cov[i]! < 0.5 ? i : -1)).filter((i) => i >= 0);
}
