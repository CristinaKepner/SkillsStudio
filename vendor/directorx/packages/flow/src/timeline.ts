import {
  DEFAULT_TRACKS,
  defaultTrackId,
  getNodeDef,
  SEGMENT_FADE_S,
  SEGMENT_STILL_S,
  type TimelineClip,
  type TimelineItem,
  type TimelineSegment,
  type TimelineTrack,
  type TimelineView,
} from "@dx/contracts";
import { inputsOf, type ContentState } from "@dx/domain";
import { outputValue, producerOf, type AssetLookup } from "./values";

/**
 * The timeline (Reel 06.13). Since r42 it is a set of named tracks, and every segment (edit.clip) sits on one of them at
 * its own start, for its own length: pieces on different tracks need not line up, and nothing between them is black and
 * silent. The old linked segments (edit.segment: picture, voice and music in one node, in order) still play, their parts
 * on the three default tracks where they always were. A piece plays its producer's output as it is now, so a new take
 * moves into the cut by itself. Derived from the graph, never stored.
 */

/** One frame at 24 fps: what a cut overlaps (the render joins every boundary the same way). */
export const CUT_US = Math.round(1e6 / 24);
/** How long an old linked segment's music fades where it starts or stops. */
export const MUSIC_FADE_US = 800_000;

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** What one input of a segment plays: the first wire into the port, resolved to its producer's output now. */
export function segmentSlot(s: ContentState, nodeId: string, port: string, assets: AssetLookup): TimelineClip | null {
  const edge = inputsOf(s, nodeId).get(port)?.[0];
  if (!edge) return null;
  const v = outputValue(s, edge.source, assets);
  if (!v || (v.type !== "Video" && v.type !== "Image" && v.type !== "Audio") || !v.assetHash || v.assetHash.startsWith("pending:")) return null;
  const durationUs = v.type === "Image" ? null : (v.durationUs ?? null);
  return { assetHash: v.assetHash, kind: v.type === "Video" ? "video" : v.type === "Image" ? "image" : "audio", durationUs, from: producerOf(s, edge.source) };
}

/** A segment (either kind) is ready once something plays in one of its inputs. */
export function segmentFilled(s: ContentState, nodeId: string, assets: AssetLookup): boolean {
  const def = getNodeDef(s.nodes[nodeId]?.type ?? "");
  return !!def && def.inputs.some((p) => segmentSlot(s, nodeId, p.name, assets) !== null);
}

/** The tracks, top to bottom: the stored ones in their order, or the three defaults while none is stored. */
export function tracksOf(s: ContentState): TimelineTrack[] {
  const keyOf = (id: string) => DEFAULT_TRACKS.find((t) => defaultTrackId(s.projectId, t.key) === id)?.key ?? null;
  const stored = Object.values(s.tracks).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  if (stored.length) return stored.map((t) => ({ id: t.id, title: t.title, media: t.media, key: keyOf(t.id), implicit: false }));
  return DEFAULT_TRACKS.map((t) => ({ id: defaultTrackId(s.projectId, t.key), title: "", media: t.media, key: t.key, implicit: true }));
}

/**
 * The track a value names: a track's id, or a default track's key (picture, voice, music). Anything else, or a track
 * that is gone, falls to the first track made for what plays (a sound to the first sound track, anything else to the
 * first picture track).
 */
export function resolveTrack(tracks: TimelineTrack[], value: string, kind: TimelineClip["kind"] | null): TimelineTrack {
  const named = tracks.find((t) => t.id === value) ?? tracks.find((t) => t.key !== null && t.key === value);
  if (named) return named;
  const want = kind === "audio" ? "sound" : "picture";
  return tracks.find((t) => t.media === want) ?? tracks[0]!;
}

/** The old linked segments, in order, joined as they always were: a crossfade (or one frame for a cut) at each boundary. */
export function linkedSegments(s: ContentState, assets: AssetLookup): TimelineSegment[] {
  const nodes = Object.values(s.nodes).filter((n) => n.type === "edit.segment");
  // An order set on the segment first (1, 2, …); 0 places it by where it sits on the canvas, left to right.
  const key = (o: unknown) => num(o, 0) || Number.POSITIVE_INFINITY;
  nodes.sort((a, b) => key(a.params["order"]) - key(b.params["order"]) || a.position.x - b.position.x || a.position.y - b.position.y || a.id.localeCompare(b.id));
  const segments: TimelineSegment[] = [];
  let end = 0;
  for (const [i, n] of nodes.entries()) {
    const picture = segmentSlot(s, n.id, "picture", assets);
    const voice = segmentSlot(s, n.id, "voice", assets);
    const musicClip = segmentSlot(s, n.id, "music", assets);
    const voiceAtUs = Math.round(num(n.params["voice_at"], 0) * 1e6);
    const set = num(n.params["length"], 0);
    const durationUs =
      set > 0
        ? Math.round(set * 1e6)
        : picture?.kind === "video" && picture.durationUs
          ? picture.durationUs
          : picture
            ? SEGMENT_STILL_S * 1e6
            : voice?.durationUs
              ? voiceAtUs + voice.durationUs
              : SEGMENT_STILL_S * 1e6;
    const prev = segments.at(-1);
    // The segment before fades into this one (or cuts, over one frame).
    const overlap = prev ? Math.min(prev.transition === "fade" ? Math.round(SEGMENT_FADE_S * 1e6) : CUT_US, Math.floor(prev.durationUs / 2), Math.floor(durationUs / 2)) : 0;
    const startUs = prev ? end - overlap : 0;
    const music = musicClip
      ? { ...musicClip, offsetUs: prev?.music && prev.music.assetHash === musicClip.assetHash ? prev.music.offsetUs + (startUs - prev.startUs) : 0 }
      : null;
    segments.push({
      nodeId: n.id,
      title: n.title?.trim() || "",
      index: i + 1,
      startUs,
      durationUs,
      picture,
      voice,
      music,
      clipVolume: num(n.params["clip_volume"], 1),
      voiceVolume: num(n.params["voice_volume"], 1),
      voiceAtUs,
      musicVolume: num(n.params["music_volume"], 0.35),
      transition: n.params["transition"] === "cut" ? "cut" : "fade",
    });
    end = startUs + durationUs;
  }
  return segments;
}

/** A linked segment's parts as pieces on the default tracks: the picture (fading in over the one before), the voice at its
 *  offset, and each run of one music at one volume as one bed. */
function linkedItems(segments: TimelineSegment[], trackOf: (key: "picture" | "voice" | "music", kind: TimelineClip["kind"]) => string): TimelineItem[] {
  const items: TimelineItem[] = [];
  segments.forEach((seg, i) => {
    const prev = segments[i - 1];
    const overlap = prev ? prev.startUs + prev.durationUs - seg.startUs : 0;
    const base = { nodeId: seg.nodeId, trimUs: 0, fadeOutUs: 0, loop: false, linked: true, auto: true, title: seg.title };
    // Into a segment with no picture, a crossfade fades this picture out to black, as the old joins did.
    const next = segments[i + 1];
    const fadeOutUs = next && !next.picture && seg.transition === "fade" ? Math.max(0, seg.startUs + seg.durationUs - next.startUs) : 0;
    items.push({ ...base, id: `${seg.nodeId}:picture`, part: "picture", trackId: trackOf("picture", "video"), startUs: seg.startUs, durationUs: seg.durationUs, clip: seg.picture, volume: seg.clipVolume, fadeInUs: prev?.transition === "fade" ? overlap : 0, fadeOutUs });
    if (seg.voice)
      items.push({
        ...base,
        id: `${seg.nodeId}:voice`,
        part: "voice",
        trackId: trackOf("voice", "audio"),
        startUs: seg.startUs + seg.voiceAtUs,
        durationUs: Math.max(0, Math.min(seg.voice.durationUs ?? seg.durationUs, seg.durationUs - seg.voiceAtUs)),
        clip: seg.voice,
        volume: seg.voiceVolume,
        fadeInUs: 0,
      });
  });
  for (let i = 0; i < segments.length; ) {
    const first = segments[i]!;
    const bed = first.music;
    if (!bed) {
      i++;
      continue;
    }
    let j = i;
    while (segments[j + 1]?.music?.assetHash === bed.assetHash && segments[j + 1]!.musicVolume === first.musicVolume) j++;
    const last = segments[j]!;
    // Where the same music goes on at another volume, the next bed takes over across the segments' overlap, the music
    // running on: it fades in there, and covering this one on the track, fades it out (the cut crossfades a track's
    // pieces so), as the old joins did. A bed fades in and out on its own only where the music starts and stops.
    const before = segments[i - 1];
    const after = segments[j + 1];
    const goesOn = after?.music?.assetHash === bed.assetHash;
    const cameOn = before?.music?.assetHash === bed.assetHash;
    const { offsetUs, ...clip } = bed;
    items.push({
      id: `${first.nodeId}:music`,
      nodeId: first.nodeId,
      part: "music",
      trackId: trackOf("music", "audio"),
      startUs: first.startUs,
      durationUs: last.startUs + last.durationUs - first.startUs,
      trimUs: offsetUs,
      clip,
      volume: first.musicVolume,
      fadeInUs: cameOn ? Math.max(0, before!.startUs + before!.durationUs - first.startUs) : MUSIC_FADE_US,
      fadeOutUs: goesOn ? 0 : MUSIC_FADE_US,
      loop: true,
      linked: true,
      auto: true,
      title: first.title,
    });
    i = j + 1;
  }
  return items;
}

export function timelineOf(s: ContentState, assets: AssetLookup): TimelineView {
  const tracks = tracksOf(s);
  const segments = linkedSegments(s, assets);
  const items = linkedItems(segments, (key, kind) => resolveTrack(tracks, defaultTrackId(s.projectId, key), kind).id);

  // Segments, in canvas order (left to right): one with a start sits there; one without follows the last piece on its track.
  const ends = new Map<string, number>();
  for (const it of items) ends.set(it.trackId, Math.max(ends.get(it.trackId) ?? 0, it.startUs + it.durationUs));
  const clips = Object.values(s.nodes)
    .filter((n) => n.type === "edit.clip")
    .sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y || a.id.localeCompare(b.id));
  for (const n of clips) {
    const clip = segmentSlot(s, n.id, "media", assets);
    // Media still to be made goes where it will play: a sound from a voice-over on a sound track, a shot on a picture one.
    const track = resolveTrack(tracks, String(n.params["track"] ?? ""), clip?.kind ?? pendingKind(s, n.id));
    const trimUs = Math.round(Math.max(0, num(n.params["trim"], 0)) * 1e6);
    const set = num(n.params["length"], 0);
    const own = clip && clip.kind !== "image" && clip.durationUs ? Math.max(CUT_US, clip.durationUs - trimUs) : SEGMENT_STILL_S * 1e6;
    const durationUs = set > 0 ? Math.round(set * 1e6) : own;
    const start = num(n.params["start"], -1);
    const auto = start < 0;
    const startUs = auto ? (ends.get(track.id) ?? 0) : Math.round(start * 1e6);
    // A fade never runs longer than the piece; two that would meet share it.
    const fadeInUs = Math.min(Math.round(Math.max(0, num(n.params["fade_in"], 0)) * 1e6), durationUs);
    const fadeOutUs = Math.min(Math.round(Math.max(0, num(n.params["fade_out"], 0)) * 1e6), durationUs - fadeInUs);
    items.push({
      id: n.id,
      nodeId: n.id,
      part: "media",
      trackId: track.id,
      startUs,
      durationUs,
      trimUs,
      clip,
      volume: num(n.params["volume"], 1),
      fadeInUs,
      fadeOutUs,
      loop: n.params["loop"] === true,
      linked: false,
      auto,
      title: n.title?.trim() || "",
    });
    ends.set(track.id, Math.max(ends.get(track.id) ?? 0, startUs + durationUs));
  }

  const order = new Map(tracks.map((t, i) => [t.id, i]));
  items.sort((a, b) => order.get(a.trackId)! - order.get(b.trackId)! || a.startUs - b.startUs || a.id.localeCompare(b.id));
  // A still on a sound track is neither seen nor heard, so the cut doesn't run on for it.
  const media = new Map(tracks.map((t) => [t.id, t.media]));
  const plays = (it: TimelineItem) => !(it.clip?.kind === "image" && media.get(it.trackId) === "sound");
  const durationUs = items.reduce((m, it) => (plays(it) ? Math.max(m, it.startUs + it.durationUs) : m), 0);
  return { tracks, items, segments, durationUs };
}

/** What a segment will play once its source has made it: the type of the output wired in, while it is still to come. */
function pendingKind(s: ContentState, nodeId: string): TimelineClip["kind"] | null {
  const edge = inputsOf(s, nodeId).get("media")?.[0];
  const source = edge ? s.nodes[edge.source] : undefined;
  const type = source ? getNodeDef(source.type)?.outputs.find((o) => o.name === edge!.sourcePort)?.type : undefined;
  return type === "Video" ? "video" : type === "Image" ? "image" : type === "Audio" ? "audio" : null;
}
