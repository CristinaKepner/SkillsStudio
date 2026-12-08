// Where each shot starts in its clip and how long it runs, before anything is rendered. Rules after
// Editroom's AutoPlanner (MIT): with music, cuts land on beats and the film ends on a bar line;
// shots keep about their planned length; a shot with dialogue is never cut shorter than planned.
// Generated clips start with a fraction of a second where the model settles; that is trimmed off.

const HEAD = 0.2; // seconds trimmed from the start of a generated clip when there is room
const MIN = 1.0; // shortest shot

/**
 * shots: [{n, seconds, dialogue, transition}], lens: {n: clip length in seconds}, music: beats
 * analysis or null, prefs: {beats, trimHead}. X: dissolve overlap in seconds.
 * Returns {segs: [{n, start, dur}], onBeat, musicStart, end}.
 */
export function planCuts({ shots, lens, music, prefs = {}, X = 0.5 }) {
  const segs = shots.map((s) => {
    const len = Number(lens[s.n]) || Number(s.seconds) || 4;
    const want = Math.max(MIN, Math.min(Number(s.seconds) || 4, len));
    const start = prefs.trimHead !== false && len - want >= HEAD ? HEAD : 0;
    return { n: s.n, start, dur: want, room: len - start, talk: !!String(s.dialogue || '').trim(), soft: s.transition === 'dissolve' || s.transition === 'fade' };
  });
  const out = { segs, onBeat: 0, musicStart: 0, end: 0 };
  const film = () => segs.reduce((t, s, i) => t + s.dur - (i > 0 && s.soft ? X : 0), 0);
  if (!music || prefs.beats === false || !music.beats?.length) {
    out.end = film();
    return finish(out);
  }
  // The film (and the music under it) starts on the song's first bar line.
  const b0 = Math.min(music.barPhase || 0, music.beats.length - 1);
  const beats = music.beats.slice(b0).map((b) => b - music.beats[b0]);
  const bars = beats.filter((_, k) => k % 4 === 0);
  const p = music.period;
  // Walk the cuts in order and move each to a nearby beat the shot can live with.
  let t = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const overlap = i > 0 && s.soft ? X : 0;
    const start = t - overlap; // where this shot appears on the film's timeline
    const target = start + s.dur;
    if (i === segs.length - 1) {
      // End on a bar line: the next bar after the planned end if the clip allows, else the one before.
      const later = bars.find((b) => b >= target - 0.05 && b - start <= s.room && b - target <= Math.max(1.5, p * 2));
      const earlier = [...bars].reverse().find((b) => b <= target && b - start >= (s.talk ? s.dur : MIN));
      const pick = later ?? earlier;
      if (pick != null) { s.dur = pick - start; out.onBeat++; }
      t = start + s.dur;
      break;
    }
    // A shot with dialogue only moves later (up to one beat); others go to the nearest beat.
    const near = (s.talk ? beats.filter((b) => b >= target - 0.01 && b <= target + Math.max(0.45, p)) : beats.filter((b) => Math.abs(b - target) <= Math.max(0.45, p * 0.6)))
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
    const ok = near.find((b) => {
      const d = b - start;
      return d >= MIN && d <= s.room && (!s.talk || d >= s.dur - 0.01);
    });
    if (ok != null) { s.dur = ok - start; out.onBeat++; }
    t = start + s.dur;
  }
  out.end = t;
  out.musicStart = round(Math.max(0, music.beats[b0]));
  return finish(out);
}

function finish(out) {
  for (const s of out.segs) { s.start = round(s.start); s.dur = round(s.dur); delete s.room; }
  out.end = round(out.end);
  return out;
}
const round = (x) => Math.round(x * 1000) / 1000;

/** Exposure correction in stops that brings a shot's mean luma toward the film's median. */
export function exposureFix(lumas) {
  const vals = lumas.filter((x) => x > 0).sort((a, b) => a - b);
  if (vals.length < 2) return lumas.map(() => 0);
  const median = vals[Math.floor(vals.length / 2)];
  return lumas.map((l) => {
    if (!(l > 0)) return 0;
    const stops = Math.max(-0.35, Math.min(0.35, Math.log2(median / l)));
    const r = Math.round(stops * 20) / 20;
    return Math.abs(r) >= 0.1 ? r : 0;
  });
}

/** Gain in dB for a shot's own sound: speech stays forward, ambience sits under the music. */
export function levelFix(meanDb, { talk, music }) {
  if (meanDb == null || !Number.isFinite(meanDb) || meanDb < -70) return 0;
  const target = talk ? -20 : music ? -27 : -23;
  return Math.round(Math.max(-10, Math.min(10, target - meanDb)) * 10) / 10;
}
