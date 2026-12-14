import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useReactFlow } from "@xyflow/react";
import { ArrowDown, ArrowUp, Download, Film, Image as ImageIcon, Loader, Magnet, Mic, Minus, Music, Play, Plus, Trash2, Volume2 } from "lucide-react";
import type { CanvasView, NodeView, TimelineClip, TimelineItem, TimelineTrack } from "@dx/contracts";
import { addTrack, deleteTrack, editLinked, moveTrack, placeSegment, renameTrack } from "../actions";
import { assetUrl, dx } from "../bridge";
import { nodeTitle, trackTitle } from "../format";
import { t } from "../i18n";
import { useStore } from "../store";

/**
 * The timeline (Reel 06.13) under the canvas. Since r42 it is a set of tracks the person adds, names and orders; each
 * track holds its own segments, anywhere along it, and the cut follows the layout exactly: the top track's pictures in
 * front, every sound mixed, black and silence where nothing is. A segment moves along its track or onto another, and
 * its ends drag to make it shorter or longer. A shot, a picture or a sound dragged down from the canvas onto a track
 * gets a segment there. Old linked segments (picture, voice and music in one node) show on the first three tracks, and
 * move like any other piece: the first move makes them segments of their own (r44), in the same step.
 */

const LABEL_W = 132;
/** How wide the handle at each end of a piece is, where nothing overlaps it. */
const EDGE_PX = 7;
const MIN_US = 100_000;
const seconds = (us: number) => `${(us / 1e6).toFixed(1)} s`;
const clock = (us: number) => {
  const s = Math.round(us / 1e5) / 10;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

/** The track and the time under a point on screen, if it is over a track's lane. */
export function laneAt(x: number, y: number): { trackId: string; media: "picture" | "sound"; timeUs: number } | null {
  const lane = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-lane]");
  if (!lane) return null;
  const px = Number(lane.dataset["pxPerUs"]);
  if (!lane.dataset["track"] || !px) return null;
  const media = lane.dataset["media"] === "sound" ? "sound" : "picture";
  return { trackId: lane.dataset["track"], media, timeUs: Math.max(0, Math.round((x - lane.getBoundingClientRect().left) / px / 1e5) * 1e5) };
}

/** Can this play on that lane? A still on a sound track would be neither seen nor heard. */
export function laneTakes(media: "picture" | "sound", kind: TimelineClip["kind"] | "Image" | "Video" | "Audio" | null | undefined): boolean {
  return !(media === "sound" && (kind === "image" || kind === "Image"));
}

function producerTitle(view: CanvasView, clip: TimelineClip | null): string {
  const n = clip ? view.nodes.find((x) => x.id === clip.from) : undefined;
  return n ? nodeTitle(n) : "";
}

/** A small first look at what a piece plays: a clip's frame, a picture. */
function Thumb({ clip }: { clip: TimelineClip }) {
  if (clip.kind === "image") return <img className="seg-thumb" src={assetUrl(clip.assetHash)} alt="" draggable={false} />;
  if (clip.kind === "video") return <video className="seg-thumb" src={`${assetUrl(clip.assetHash)}#t=0.5`} muted preload="metadata" />;
  return null;
}

/** An old linked segment's body on the canvas: its place and length, and its three slots. */
export function SegmentBody({ n, view }: { n: NodeView; view: CanvasView }) {
  const seg = view.timeline.segments.find((s) => s.nodeId === n.id);
  if (!seg) return null;
  const slot = (kind: "picture" | "voice" | "music", clip: TimelineClip | null, note?: string) => {
    const Icon = kind === "picture" ? (clip?.kind === "image" ? ImageIcon : Film) : kind === "voice" ? Mic : Music;
    return (
      <div className={`seg-slot ${kind} ${clip ? "on" : ""}`}>
        <Icon className="seg-ic" />
        <span className="seg-k">{t(`timeline.${kind}`)}</span>
        {clip ? (
          <>
            {kind === "picture" && <Thumb clip={clip} />}
            <span className="seg-v" title={producerTitle(view, clip)}>
              {producerTitle(view, clip)}
            </span>
            <span className="seg-d">{note ?? (clip.durationUs ? seconds(clip.durationUs) : "")}</span>
          </>
        ) : (
          <span className="seg-v empty">{t(`segment.empty.${kind}`)}</span>
        )}
      </div>
    );
  };
  const carries = !!seg.music && seg.music.offsetUs > 0;
  return (
    <div className="seg-body">
      <div className="seg-head">
        <span className="seg-no">#{seg.index}</span>
        <span>{seconds(seg.durationUs)}</span>
        <span className="seg-tr">{t(seg.transition === "cut" ? "segment.cut" : "segment.fade")}</span>
      </div>
      {slot("picture", seg.picture)}
      {slot("voice", seg.voice)}
      {slot("music", seg.music, carries ? t("segment.carry") : undefined)}
    </div>
  );
}

/** A segment's body on the canvas: its track, where it plays, and what it plays. */
export function ClipBody({ n, view }: { n: NodeView; view: CanvasView }) {
  const it = view.timeline.items.find((x) => x.id === n.id);
  const tr = view.timeline.tracks.find((x) => x.id === it?.trackId);
  const clip = it?.clip ?? null;
  const Icon = !clip ? Film : clip.kind === "image" ? ImageIcon : clip.kind === "audio" ? Volume2 : Film;
  return (
    <div className="seg-body">
      <div className="seg-head">
        <span className="seg-no" title={t("timeline.track")}>
          {trackTitle(tr)}
        </span>
        <span>{it ? `${seconds(it.startUs)} – ${seconds(it.startUs + it.durationUs)}` : ""}</span>
        {it?.auto && <span className="seg-tr">{t("segment.auto")}</span>}
      </div>
      <div className={`seg-slot ${clip?.kind === "audio" ? "voice" : "picture"} ${clip ? "on" : ""}`}>
        <Icon className="seg-ic" />
        {clip ? (
          <>
            {clip.kind !== "audio" && <Thumb clip={clip} />}
            <span className="seg-v" title={producerTitle(view, clip)}>
              {producerTitle(view, clip)}
            </span>
            <span className="seg-d">{it ? seconds(it.durationUs) : ""}</span>
          </>
        ) : (
          <span className="seg-v empty">{t("segment.empty.media")}</span>
        )}
      </div>
    </div>
  );
}

/** The strip under the canvas: tracks and what sits on them, Play and Export. */
export function Timeline() {
  const view = useStore((s) => s.view);
  const open = useStore((s) => s.timelineOpen);
  const dropTrack = useStore((s) => s.dropTrack);
  const set = useStore((s) => s.set);
  const toast = useStore((s) => s.toast);
  const selected = useStore((s) => s.selected);
  const snapOn = useStore((s) => s.timelineSnap);
  const rf = useReactFlow();
  const [busy, setBusy] = useState<"preview" | "export" | null>(null);
  const [zoom, setZoom] = useState(1);
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  // Where a dragged edge snapped: a line across the lanes there.
  const [guide, setGuide] = useState<number | null>(null);
  const [width, setWidth] = useState(800);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    // The lanes fill what the strip shows, inside its 12 px sides: a scrollbar only once zoomed in.
    const ro = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth - LABEL_W - 24)));
    ro.observe(el);
    return () => ro.disconnect();
  });
  const tl = view?.timeline;
  if (!view || !tl || (!tl.items.length && !open)) return null;
  // The whole timeline fits at zoom 1, with room after it to drop the next piece.
  const span = Math.max(tl.durationUs, 10e6) * 1.12;
  const pxPerUs = (width / span) * zoom;
  const laneWidth = Math.max(width, Math.ceil(span * pxPerUs));
  const pieces = new Set(tl.items.map((x) => x.nodeId)).size;

  const render = async (quality: "preview" | "export") => {
    setBusy(quality);
    try {
      const r = await dx().timeline.render(quality);
      if (quality === "preview") set({ lightbox: { hash: r.assetHash, kind: "video", title: `${view.title} · ${t("timeline.cut")}` } });
      else {
        toast({ tone: "ok", title: t("timeline.exported"), sub: r.file.split("/").pop() });
        void dx().timeline.reveal(r.file);
      }
    } catch (err) {
      // A failure crosses IPC as an Error whose message is its code and reason.
      toast({ tone: "bad", title: t("timeline.failed"), sub: String((err as Error)?.message ?? err).slice(0, 200) });
    } finally {
      setBusy(null);
    }
  };

  const pick = (it: TimelineItem) => {
    set({ selected: it.nodeId, panel: "inspector" });
    const node = rf.getInternalNode(it.nodeId);
    if (node && !node.hidden) void rf.setCenter(node.internals.positionAbsolute.x + 120, node.internals.positionAbsolute.y + 90, { zoom: Math.max(rf.getZoom(), 0.6), duration: 300 });
  };

  // Every piece's start and end: a dragged edge within a few pixels of one snaps to the nearest; otherwise to tenths of
  // a second. A moved piece snaps by its start or its end, whichever is nearer an edge. With snapping off, or ⌘ or ⌥
  // held, a piece goes exactly where it is dropped (to a hundredth of a second).
  const edges = (self: string) => [0, ...tl.items.filter((x) => x.id !== self).flatMap((x) => [x.startUs, x.startUs + x.durationUs])];
  const nearest = (us: number, self: string) => {
    let best: number | null = null;
    for (const e of edges(self)) if (Math.abs(e - us) * pxPerUs <= 6 && (best === null || Math.abs(e - us) < Math.abs(best - us))) best = e;
    return best;
  };
  const snap: Snap = (us, self, lengthUs, free) => {
    if (free) return { us: Math.round(us / 1e4) * 1e4, at: null };
    const start = nearest(us, self);
    const end = lengthUs !== undefined ? nearest(us + lengthUs, self) : null;
    if (end !== null && (start === null || Math.abs(end - lengthUs! - us) < Math.abs(start - us))) return { us: end - lengthUs!, at: end };
    return start !== null ? { us: start, at: start } : { us: Math.round(us / 1e5) * 1e5, at: null };
  };
  // A card's size as the canvas measured it, for laying out what an old linked segment becomes.
  const sizeOf = (id: string) => {
    const m = rf.getInternalNode(id)?.measured;
    return m?.width && m.height ? { w: m.width, h: m.height } : undefined;
  };

  const ticks: number[] = [];
  const step = span > 120e6 ? 10e6 : span > 40e6 ? 5e6 : span > 12e6 ? 2e6 : 1e6;
  for (let us = 0; us <= span; us += step) ticks.push(us);
  return (
    <div className="timeline" data-testid="timeline">
      <div className="tl-head">
        <span className="tl-title">{t("timeline.title")}</span>
        <span className="tl-meta">
          {t("timeline.count", { n: pieces })} · {clock(tl.durationUs)}
        </span>
        <span className="grow" />
        <div className="tl-add">
          <button className="btn sm ghost" data-testid="track-add" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            <Plus />
            {t("timeline.addTrack")}
          </button>
          {adding && (
            <div className="tl-menu" onMouseLeave={() => setAdding(false)}>
              {(["picture", "sound"] as const).map((m) => (
                <button
                  key={m}
                  data-testid={`track-add-${m}`}
                  onClick={async () => {
                    setAdding(false);
                    const id = await addTrack(m);
                    if (id) setNaming(id);
                  }}
                >
                  {m === "picture" ? <Film /> : <Volume2 />}
                  {t(m === "picture" ? "timeline.pictureTrack" : "timeline.soundTrack")}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className={`ib xs tl-snap ${snapOn ? "on" : ""}`}
          data-testid="timeline-snap"
          title={t(snapOn ? "timeline.snapOn" : "timeline.snapOff")}
          aria-pressed={snapOn}
          onClick={() => set({ timelineSnap: !snapOn })}
        >
          <Magnet />
        </button>
        <span className="tl-zoom">
          <button className="ib xs" title={t("timeline.zoomOut")} disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.max(0.5, z / 1.5))}>
            <Minus />
          </button>
          <button className="ib xs" title={t("timeline.zoomIn")} disabled={zoom >= 12} onClick={() => setZoom((z) => Math.min(12, z * 1.5))}>
            <Plus />
          </button>
        </span>
        <button className="btn sm" data-testid="timeline-play" disabled={!!busy || !tl.items.length} onClick={() => void render("preview")}>
          {busy === "preview" ? <Loader className="spin" /> : <Play />}
          {busy === "preview" ? t("timeline.rendering") : t("timeline.play")}
        </button>
        <button className="btn sm ghost" data-testid="timeline-export" disabled={!!busy || !tl.items.length} onClick={() => void render("export")}>
          {busy === "export" ? <Loader className="spin" /> : <Download />}
          {busy === "export" ? t("timeline.rendering") : t("timeline.export")}
        </button>
      </div>
      <div className="tl-body" ref={body}>
        <div className="tl-grid" style={{ gridTemplateColumns: `${LABEL_W}px ${laneWidth}px` }}>
          <span className="tl-corner" />
          <div className="tl-ruler">
            {ticks.map((us) => (
              <span key={us} style={{ left: us * pxPerUs }}>
                {Math.round(us / 1e6)}s
              </span>
            ))}
          </div>
          {tl.tracks.map((tr, i) => (
            <TrackRow
              key={tr.id}
              tr={tr}
              first={i === 0}
              last={i === tl.tracks.length - 1}
              items={tl.items.filter((x) => x.trackId === tr.id)}
              view={view}
              pxPerUs={pxPerUs}
              selected={selected}
              lit={dropTrack === tr.id || hover === tr.id}
              naming={naming === tr.id}
              onNaming={(on) => setNaming(on ? tr.id : null)}
              onPick={pick}
              onHover={setHover}
              snap={snap}
              snapOn={snapOn}
              guide={guide}
              onGuide={setGuide}
              sizeOf={sizeOf}
            />
          ))}
        </div>
        {!tl.items.length && <div className="tl-empty">{t("timeline.empty")}</div>}
      </div>
    </div>
  );
}

function TrackRow({
  tr,
  first,
  last,
  items,
  view,
  pxPerUs,
  selected,
  lit,
  naming,
  onNaming,
  onPick,
  onHover,
  snap,
  snapOn,
  guide,
  onGuide,
  sizeOf,
}: {
  tr: TimelineTrack;
  first: boolean;
  last: boolean;
  items: TimelineItem[];
  view: CanvasView;
  pxPerUs: number;
  selected: string | null;
  lit: boolean;
  naming: boolean;
  onNaming: (on: boolean) => void;
  onPick: (it: TimelineItem) => void;
  onHover: (track: string | null) => void;
  snap: Snap;
  snapOn: boolean;
  guide: number | null;
  onGuide: (us: number | null) => void;
  sizeOf: (id: string) => { w: number; h: number } | undefined;
}) {
  const name = trackTitle(tr);
  return (
    <>
      <div className="tl-label" data-track-label={tr.id}>
        {tr.media === "picture" ? <Film className="tl-media" /> : <Volume2 className="tl-media" />}
        {naming ? (
          <input
            className="tl-name-input"
            autoFocus
            defaultValue={name}
            maxLength={40}
            onBlur={(e) => {
              onNaming(false);
              if (e.target.value.trim() && e.target.value.trim() !== name) void renameTrack(tr.id, e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") onNaming(false);
            }}
          />
        ) : (
          <span className="tl-name" title={t("timeline.renameTip")} onDoubleClick={() => onNaming(true)}>
            {name}
          </span>
        )}
        <span className="tl-acts">
          <button className="ib xs" title={t("timeline.trackUp")} disabled={first} onClick={() => void moveTrack(tr.id, -1)}>
            <ArrowUp />
          </button>
          <button className="ib xs" title={t("timeline.trackDown")} disabled={last} onClick={() => void moveTrack(tr.id, 1)}>
            <ArrowDown />
          </button>
          <button className="ib xs" title={items.length ? t("timeline.trackBusy") : t("timeline.trackDelete")} disabled={items.length > 0} onClick={() => void deleteTrack(tr.id)}>
            <Trash2 />
          </button>
        </span>
      </div>
      <div className={`tl-lane ${tr.media} ${lit ? "drop" : ""}`} data-lane data-track={tr.id} data-media={tr.media} data-px-per-us={pxPerUs}>
        {items.map((it, i) => {
          // Where two pieces overlap (a crossfade), each end's handle takes its half of the overlap, so both can be grabbed.
          const prev = items[i - 1];
          const next = items[i + 1];
          const edge = (overlapUs: number) => (overlapUs > 0 ? Math.max(3, Math.min(EDGE_PX, (overlapUs * pxPerUs) / 2)) : EDGE_PX);
          const ends = { left: edge(prev ? prev.startUs + prev.durationUs - it.startUs : 0), right: edge(next ? it.startUs + it.durationUs - next.startUs : 0) };
          return <Block key={it.id} it={it} view={view} pxPerUs={pxPerUs} on={selected === it.nodeId} onPick={onPick} onHover={onHover} snap={snap} snapOn={snapOn} onGuide={onGuide} sizeOf={sizeOf} ends={ends} />;
        })}
        {guide !== null && <span className="tl-guide" style={{ left: guide * pxPerUs }} />}
      </div>
    </>
  );
}

/** The drag in progress, if any: one at a time, so a drag whose release never came can't commit with the next one. */
let gesture: (() => void) | null = null;

/** Where a dragged time lands: snapped to an edge (`at`, for the guide), or where it was dropped. */
type Snap = (us: number, self: string, lengthUs: number | undefined, free: boolean) => { us: number; at: number | null };

/**
 * One piece on a lane: dragged to move it (along, or to another track), its ends dragged to resize it. A part of an
 * old linked segment moves the same way; letting go makes the old segments segments of their own, with the change.
 */
function Block({
  it,
  view,
  pxPerUs,
  on,
  onPick,
  onHover,
  snap,
  snapOn,
  onGuide,
  sizeOf,
  ends,
}: {
  it: TimelineItem;
  view: CanvasView;
  pxPerUs: number;
  on: boolean;
  onPick: (it: TimelineItem) => void;
  onHover: (track: string | null) => void;
  snap: Snap;
  snapOn: boolean;
  onGuide: (us: number | null) => void;
  sizeOf: (id: string) => { w: number; h: number } | undefined;
  ends: { left: number; right: number };
}) {
  const [drag, setDrag] = useState<{ mode: "move" | "left" | "right"; dUs: number } | null>(null);
  const still = it.clip?.kind === "image" || !it.clip;
  // How far the left edge can go: not before 0, not before the media's own start, never past the right edge.
  const leftRange = (dUs: number) => Math.min(Math.max(dUs, -it.startUs, still ? -it.startUs : -it.trimUs), it.durationUs - MIN_US);

  const begin = (mode: "move" | "left" | "right") => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const x0 = e.clientX;
    let moved = false;
    let last = { dUs: 0, track: it.trackId };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (Math.abs(dx) > 3) moved = true;
      const free = !snapOn || ev.metaKey || ev.altKey;
      let dUs = dx / pxPerUs;
      let s: { us: number; at: number | null };
      if (mode === "move") {
        s = snap(Math.max(0, it.startUs + dUs), it.id, it.durationUs, free);
        dUs = Math.max(0, s.us) - it.startUs;
      } else if (mode === "right") {
        s = snap(it.startUs + it.durationUs + dUs, it.id, undefined, free);
        dUs = Math.max(MIN_US - it.durationUs, s.us - it.startUs - it.durationUs);
      } else {
        s = snap(it.startUs + dUs, it.id, undefined, free);
        dUs = leftRange(s.us - it.startUs);
      }
      onGuide(moved ? s.at : null);
      // Onto another lane, if it can play there (a still never on a sound track).
      const over = mode === "move" ? laneAt(ev.clientX, ev.clientY) : null;
      const track = over && laneTakes(over.media, it.clip?.kind) ? over.trackId : mode === "move" ? last.track : it.trackId;
      if (track !== it.trackId || moved) moved = true;
      last = { dUs, track };
      onHover(mode === "move" && track !== it.trackId ? track : null);
      setDrag({ mode, dUs });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      if (gesture === stop) gesture = null;
      setDrag(null);
      onHover(null);
      onGuide(null);
    };
    const up = () => {
      stop();
      if (!moved) return onPick(it);
      const { dUs, track } = last;
      const at =
        mode === "move"
          ? { startUs: it.startUs + dUs, ...(track !== it.trackId ? { trackId: track } : {}) }
          : mode === "right"
            ? { durationUs: it.durationUs + dUs }
            : { startUs: it.startUs + dUs, durationUs: it.durationUs - dUs, ...(still ? {} : { trimUs: it.trimUs + dUs }) };
      if (it.linked) void editLinked({ item: it.id, ...at }, sizeOf);
      else void placeSegment(it.nodeId, at);
    };
    gesture?.();
    gesture = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    // A drag the system takes away (a gesture, the window losing the pointer) ends without a change.
    window.addEventListener("pointercancel", stop);
  };

  const dStart = drag && drag.mode !== "right" ? drag.dUs : 0;
  const dLength = drag?.mode === "right" ? drag.dUs : drag?.mode === "left" ? -drag.dUs : 0;
  const name = it.title || producerTitle(view, it.clip) || t(it.clip ? "timeline.piece" : "segment.empty.media");
  const span = `${seconds(it.startUs + dStart)} – ${seconds(it.startUs + dStart + it.durationUs + dLength)}`;
  return (
    <div
      className={`tl-block ${it.clip ? it.clip.kind : "hole"} ${on ? "on" : ""} ${drag ? "dragging" : ""}`}
      data-item={it.id}
      style={{ left: (it.startUs + dStart) * pxPerUs, width: Math.max(6, (it.durationUs + dLength) * pxPerUs) }}
      title={`${name} · ${span}`}
      onPointerDown={begin("move")}
    >
      {it.clip && it.clip.kind !== "audio" && <Thumb clip={it.clip} />}
      {/* While it is dragged, where it will be. */}
      <span className="tl-name">{drag ? span : name}</span>
      {it.fadeInUs > 0 && <span className="tl-fade in" style={{ width: it.fadeInUs * pxPerUs }} />}
      {it.fadeOutUs > 0 && <span className="tl-fade out" style={{ width: it.fadeOutUs * pxPerUs }} />}
      <span className="tl-edge l" data-edge="left" style={{ width: ends.left }} onPointerDown={begin("left")} />
      <span className="tl-edge r" data-edge="right" style={{ width: ends.right }} onPointerDown={begin("right")} />
    </div>
  );
}
