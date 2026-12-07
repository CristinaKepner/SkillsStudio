import { execFile } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { DxError, type TimelineItem, type TimelineView } from "@dx/contracts";
import type { Core } from "./core";
import { findFfmpeg, findFfprobe } from "./probe";

const run = promisify(execFile);

/**
 * The cut (the timeline's last step), composited as the timeline lays it out (r42): a black frame for its whole length,
 * every picture on a picture track laid over it at its start (the bottom track first, so the top track is in front;
 * within a track, the later piece on top), and every sound placed at its start and mixed: a sound, a clip's own sound
 * on a picture track, and only the sound of a clip on a sound track. A piece's fades blend it with what is under it (a
 * picture over the one before it is a crossfade); where nothing is, the cut is black and silent. The master is
 * loudness-normalised. One MP4 in the project's exports/, also kept as an asset so the app can play it.
 */

export interface RenderFile {
  path: string;
  /** Does the file have a sound stream (a clip made without sound has none). */
  hasAudio: boolean;
  durationUs: number | null;
}

export interface RenderOptions {
  width: number;
  height: number;
  fps: number;
  quality: "preview" | "export";
}

const sec = (us: number) => (Math.max(0, us) / 1e6).toFixed(3);

/** The ffmpeg arguments for a timeline: inputs, one filter graph and the output (pure, so it is tested without ffmpeg). */
export function renderArgs(t: TimelineView, files: Map<string, RenderFile>, out: string, o: RenderOptions): string[] {
  const pieces = t.items.filter((it) => it.durationUs > 0);
  if (!pieces.length || t.durationUs <= 0) throw new DxError("input.invalid", { reason: "no-segments" });
  const args: string[] = ["-y", "-v", "error"];
  const filters: string[] = [];
  let n = 0;
  const input = (pre: string[], path: string) => (args.push(...pre, "-i", path), n++);
  const W = o.width;
  const H = o.height;
  const D = sec(t.durationUs);
  const frame = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${o.fps}`;
  const stereo = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
  const sounds: string[] = [];

  // What plays on a track: a picture track shows clips and stills, a sound track plays clips and sounds.
  const plays = (it: TimelineItem) => !!it.clip && files.has(it.clip.assetHash) && (onPicture(t, it) ? it.clip.kind !== "audio" : it.clip.kind !== "image");
  // On one track, a later piece covers the one before for as long as it lasts: its picture in front, and the earlier
  // one's sound faded down as the later fades in, and up again as it fades out. What is seen is what is heard.
  const later = (a: TimelineItem, b: TimelineItem) => b.startUs - a.startUs || b.id.localeCompare(a.id);
  const cover = (it: TimelineItem) => {
    const terms = pieces
      .filter((x) => x !== it && x.trackId === it.trackId && later(it, x) > 0 && x.startUs < it.startUs + it.durationUs && plays(x))
      .map((x) => {
        const s0 = sec(x.startUs - it.startUs);
        const e0 = sec(x.startUs + x.durationUs - it.startUs);
        const up = x.fadeInUs > 0 ? `clip((t-${s0})/${sec(x.fadeInUs)},0,1)` : "1";
        const down = x.fadeOutUs > 0 ? `clip((${e0}-t)/${sec(x.fadeOutUs)},0,1)` : "1";
        return `(1-between(t,${s0},${e0})*min(${up},${down}))`;
      });
    return terms.length ? `volume='${it.volume}*${terms.join("*")}':eval=frame` : `volume=${it.volume}`;
  };

  // A sound placed at its piece's start, faded, and padded to the cut's length. One set longer than its media fades out
  // where it really ends. The delay's silence is timed again from its samples: after a trim from inside the file,
  // ffmpeg (9.0) gives it no timestamps, and the mix would lose it.
  const sound = (src: string, it: TimelineItem, f: RenderFile) => {
    const end = !it.loop && f.durationUs !== null ? Math.min(it.durationUs, Math.max(0, f.durationUs - it.trimUs)) : it.durationUs;
    if (end < 1000) return;
    const fadeIn = Math.min(it.fadeInUs, end);
    const fadeOut = Math.min(it.fadeOutUs, end - fadeIn);
    const label = `[s${sounds.length}]`;
    const fades = (fadeIn > 0 ? `,afade=t=in:st=0:d=${sec(fadeIn)}` : "") + (fadeOut > 0 ? `,afade=t=out:st=${sec(end - fadeOut)}:d=${sec(fadeOut)}` : "");
    const at = Math.round(it.startUs / 1000);
    filters.push(`${src}atrim=start=${sec(it.trimUs)}:duration=${sec(end)},asetpts=PTS-STARTPTS,${stereo},${cover(it)}${fades},adelay=${at}|${at},asetpts=N/SR/TB,apad,atrim=duration=${D}${label}`);
    sounds.push(label);
  };

  // ── picture: black for the whole cut, then every picture over it ──
  const bg = input(["-f", "lavfi", "-t", D], `color=c=black:s=${W}x${H}:r=${o.fps}`);
  filters.push(`[${bg}:v]format=yuv420p,setsar=1[bg]`);
  let v = "[bg]";
  const place = new Map(t.tracks.map((tr, i) => [tr.id, i]));
  const pictures = pieces
    .filter((it) => it.clip && it.clip.kind !== "audio" && onPicture(t, it) && files.has(it.clip.assetHash))
    .sort((a, b) => (place.get(b.trackId) ?? 0) - (place.get(a.trackId) ?? 0) || a.startUs - b.startUs || a.id.localeCompare(b.id));
  pictures.forEach((it, i) => {
    const f = files.get(it.clip!.assetHash)!;
    const DUR = sec(it.durationUs);
    let chain: string;
    if (it.clip!.kind === "video") {
      const k = input(it.loop ? ["-stream_loop", "-1"] : [], f.path);
      // Every picture is exactly its piece's length: looped, or its last frame held, then trimmed. A clip's length is its
      // container's, and the picture stream can be shorter (121 frames, 5.042 s, in a 5.088 s file with its sound).
      const hold = it.loop ? "" : `tpad=stop_mode=clone:stop_duration=${sec(it.durationUs + it.trimUs)},`;
      chain = `[${k}:v]${hold}trim=start=${sec(it.trimUs)}:duration=${DUR},setpts=PTS-STARTPTS,${frame}`;
      if (f.hasAudio && it.volume > 0) sound(`[${k}:a]`, it, f);
    } else {
      // A still's one frame, held for the piece: in the graph, so any picture the import takes works (HEIC and GIF
      // have no -loop).
      const k = input([], f.path);
      chain = `[${k}:v]trim=end_frame=1,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${DUR},${frame},trim=duration=${DUR},setpts=PTS-STARTPTS`;
    }
    chain += ",format=yuva420p";
    if (it.fadeInUs > 0) chain += `,fade=t=in:st=0:d=${sec(it.fadeInUs)}:alpha=1`;
    if (it.fadeOutUs > 0) chain += `,fade=t=out:st=${sec(it.durationUs - it.fadeOutUs)}:d=${sec(it.fadeOutUs)}:alpha=1`;
    // Transparent before its start and after its end, so it sits exactly where the timeline put it.
    chain += `,tpad=start_duration=${sec(it.startUs)}:start_mode=add:stop_duration=${sec(t.durationUs - it.startUs - it.durationUs)}:stop_mode=add:color=black@0`;
    filters.push(`${chain}[p${i}]`);
    filters.push(`${v}[p${i}]overlay=format=auto:eof_action=pass[o${i}]`);
    v = `[o${i}]`;
  });
  filters.push(`${v}trim=duration=${D},setpts=PTS-STARTPTS,format=yuv420p[vout]`);

  // ── sound: every sound, and a clip on a sound track (an old music bed loops when it runs short) ──
  for (const it of pieces) {
    if (!it.clip || it.clip.kind === "image" || (it.clip.kind === "video" && onPicture(t, it))) continue;
    const f = files.get(it.clip.assetHash);
    if (!f || !f.hasAudio) continue;
    const k = input(it.loop ? ["-stream_loop", "-1"] : [], f.path);
    sound(`[${k}:a]`, it, f);
  }
  if (!sounds.length) {
    const k = input(["-f", "lavfi", "-t", D], "anullsrc=r=48000:cl=stereo");
    filters.push(`[${k}:a]${stereo}[s0]`);
    sounds.push("[s0]");
  }
  filters.push(`${sounds.join("")}amix=inputs=${sounds.length}:normalize=0:duration=longest,atrim=duration=${D},loudnorm=I=-16:TP=-1.5:LRA=11,${stereo}[aout]`);
  args.push("-filter_complex", filters.join(";"), "-map", "[vout]", "-map", "[aout]");
  args.push("-c:v", "libx264", "-preset", o.quality === "export" ? "medium" : "veryfast", "-crf", o.quality === "export" ? "18" : "23", "-pix_fmt", "yuv420p", "-r", String(o.fps));
  args.push("-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", D, out);
  return args;
}

async function probeFile(path: string): Promise<RenderFile> {
  const bin = findFfprobe();
  if (!bin) return { path, hasAudio: true, durationUs: null };
  try {
    const { stdout } = await run(bin, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path], { timeout: 20_000, maxBuffer: 4 << 20 });
    const j = JSON.parse(stdout) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string }> };
    const d = Number(j.format?.duration);
    return { path, hasAudio: !!j.streams?.some((s) => s.codec_type === "audio"), durationUs: Number.isFinite(d) ? Math.round(d * 1e6) : null };
  } catch {
    return { path, hasAudio: true, durationUs: null };
  }
}

/** Is the piece on a picture track (where a clip shows), or on a sound track (where only its sound plays)? */
function onPicture(t: TimelineView, it: TimelineItem): boolean {
  return (t.tracks.find((tr) => tr.id === it.trackId)?.media ?? "picture") === "picture";
}

/** The frame the cut is made in: the first clip's shape (top picture track first), at most 1920 on its long side (16:9
 *  at 720p when there is none). */
export function frameOf(t: TimelineView, dims: (hash: string) => { width: number | null; height: number | null } | undefined): { width: number; height: number } {
  for (const it of t.items) {
    if (it.clip?.kind !== "video" || !onPicture(t, it)) continue;
    const d = dims(it.clip.assetHash);
    if (!d?.width || !d.height) continue;
    const k = Math.min(1, 1920 / Math.max(d.width, d.height));
    const even = (x: number) => Math.max(2, Math.round((x * k) / 2) * 2);
    return { width: even(d.width), height: even(d.height) };
  }
  return { width: 1280, height: 720 };
}

export interface RenderResult {
  file: string;
  assetHash: string;
  durationUs: number;
  sizeBytes: number;
}

/** Render the project's timeline into one MP4 in exports/, and keep it as an asset (to play it in the app). */
export async function renderTimeline(core: Core, opts: { quality?: "preview" | "export" } = {}): Promise<RenderResult> {
  const view = core.view();
  const t = view.timeline;
  if (!t.items.some((it) => it.durationUs > 0)) throw new DxError("input.invalid", { reason: "no-segments" });
  const bin = findFfmpeg();
  if (!bin) throw new DxError("input.invalid", { reason: "render-needs-ffmpeg" });
  const files = new Map<string, RenderFile>();
  for (const it of t.items) {
    const clip = it.clip;
    if (!clip || files.has(clip.assetHash)) continue;
    const path = core.assetPath(clip.assetHash);
    if (!path) throw new DxError("asset.missing", { assetHash: clip.assetHash.slice(0, 15) });
    files.set(clip.assetHash, await probeFile(path));
  }
  const { width, height } = frameOf(t, (h) => view.assets[h]);
  const dir = join(core.dir, "exports");
  mkdirSync(dir, { recursive: true });
  // The person's local time in the name (2026-10-19 0331), not UTC.
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`;
  const safe = view.title.replace(/[/\\:*?"<>|]/g, " ").trim().slice(0, 60) || "DirectorX";
  // Two in one minute (an export, then Play) are two files: the second never replaces the first.
  let file = join(dir, `${safe} · ${stamp}.mp4`);
  for (let i = 2; existsSync(file); i++) file = join(dir, `${safe} · ${stamp} ${i}.mp4`);
  const args = renderArgs(t, files, file, { width, height, fps: 24, quality: opts.quality ?? "export" });
  try {
    await run(bin, args, { timeout: 15 * 60_000, maxBuffer: 16 << 20 });
  } catch (err) {
    const message = (err as { stderr?: string }).stderr ?? String(err);
    throw new DxError("system", { reason: "render-failed", message: message.slice(-600) });
  }
  const stored = await core.assets.importFile(file, `${safe}.mp4`);
  core.db.tx(() => core.registerAsset(stored, "generated", view.head));
  return { file, assetHash: stored.hash, durationUs: t.durationUs, sizeBytes: statSync(file).size };
}
