import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useReactFlow } from "@xyflow/react";
import { AudioLines, Check, ChevronLeft, ChevronRight, FolderOpen, Loader, Maximize2, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { getNodeDef, type AssetView, type CanvasView, type NodeView } from "@dx/contracts";
import { importGrants, setParam } from "../actions";
import { assetUrl, dx } from "../bridge";
import { nodeTitle } from "../format";
import { l10n, t } from "../i18n";
import { useStore, type LightboxItem } from "../store";

/**
 * The media asset nodes as viewers (asset.* 1.1.0): what a node shows at its own shape, a video to scrub frame by
 * frame, a sound to scrub along its waveform. The same body serves a file the person dropped and an output wired in.
 */

export type MediaKind = "image" | "video" | "audio";

export const VIEWER_KIND: Readonly<Record<string, MediaKind>> = { "asset.image": "image", "asset.video": "video", "asset.audio": "audio" };
const FPS = 24;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/**
 * A click on a viewer's controls plays, scrubs or opens and stops there: reaching the node it would select it and
 * open the inspector. The node's frame, header and details lines still select it.
 */
const ownClick = (e: MouseEvent) => e.stopPropagation();

/** How wide a viewer is drawn: its `size`, set by dragging its corner. */
export const viewerWidth = (n: NodeView): number => clamp(Number(n.params["size"]) || 300, 200, 960);

/** What a viewer shows now: the wired output, else its own file. */
export const shownHash = (n: NodeView): string | null => (n.viewing ? n.viewing.assetHash : (n.output?.assetHash ?? null));

/** 0:04.25 under a minute, 1:02.5 above: scrubbing wants hundredths. */
export function clock(sec: number, fine = true): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(fine ? 2 : 0).padStart(fine ? 5 : 2, "0")}`;
}

export const revealAsset = (hash: string) => void dx().assets.reveal(hash);

/** Open pictures larger: one, or a set to step through (a three-view's views, a node's takes) from the `at`th. */
export function showLarger(title: string, set: LightboxItem[], at = 0) {
  const item = set[at];
  if (!item) return;
  useStore.getState().set({ lightbox: { hash: item.hash, kind: "image", title, ...(set.length > 1 ? { set, at } : {}) } });
}

/**
 * A click on a picture, in a node or the inspector, opens it larger and stops there: reaching the node it would
 * select it and open the inspector. Dragging the node by its picture still moves it (a drag is not a click).
 */
export const larger = (title: string, set: LightboxItem[], at = 0) => (e: MouseEvent) => {
  e.stopPropagation();
  showLarger(title, set, at);
};

/** A node's picture takes, newest first and numbered as the inspector numbers them; the one in use says so. */
export function takeSet(n: NodeView): LightboxItem[] {
  return n.takes.flatMap((tk, i) =>
    tk.mediaType === "image" ? [{ hash: tk.assetHash, label: t("viewer.take", { n: n.takes.length - i }), ...(tk.assetHash === n.output?.assetHash ? { note: t("insp.current") } : {}) }] : [],
  );
}

/** A three-view's views that have a picture wired in, front to back, each named by its port. */
export function viewSet(n: NodeView, view: CanvasView): LightboxItem[] {
  const def = getNodeDef(n.type);
  return (["front", "side", "back"] as const).flatMap((port) => {
    const e = view.edges.find((x) => x.target === n.id && x.targetPort === port);
    const src = e ? view.nodes.find((x) => x.id === e.source) : null;
    return src?.output?.mediaType === "image" ? [{ hash: src.output.assetHash, label: l10n(def?.inputs.find((p) => p.name === port)?.label) }] : [];
  });
}

/** The asset node's body: where it comes from, the media itself, and what it is. */
export function ViewerBody({ n, kind, view }: { n: NodeView; kind: MediaKind; view: CanvasView }) {
  const hash = shownHash(n);
  const asset = hash ? (view.assets[hash] ?? null) : null;
  const producer = n.viewing ? (view.nodes.find((x) => x.id === n.viewing!.nodeId) ?? null) : null;
  const making = !!producer && (producer.status === "running" || producer.status === "queued");
  const title = nodeTitle(n);
  return (
    <>
      {producer && <FromLine producer={producer} making={making} />}
      {!hash ? (
        <EmptyViewer n={n} kind={kind} producer={producer} making={making} />
      ) : kind === "image" ? (
        <ImageFrame hash={hash} asset={asset} title={title} making={making} />
      ) : kind === "video" ? (
        <VideoPlayer hash={hash} asset={asset} title={title} making={making} />
      ) : (
        <AudioScrubber hash={hash} asset={asset} />
      )}
    </>
  );
}

/** "From <node>": a wired viewer names what it shows, and says when that node is making a new one. */
function FromLine({ producer, making }: { producer: NodeView; making: boolean }) {
  const stale = producer.status === "stale" && !!producer.output;
  return (
    <div className="vfrom">
      <span className="dot" />
      <span className="nm">{t("viewer.from", { name: nodeTitle(producer) })}</span>
      {making ? (
        <span className="st run">
          <Loader className="spin" />
          {t("viewer.making")}
        </span>
      ) : stale ? (
        <span className="st" title={t("viewer.staleHelp")}>
          {t("viewer.stale")}
        </span>
      ) : null}
    </div>
  );
}

function EmptyViewer({ n, kind, producer, making }: { n: NodeView; kind: MediaKind; producer: NodeView | null; making: boolean }) {
  const pick = async () => {
    const grants = await dx().files.pick(kind);
    if (grants.length) await importGrants(grants.slice(0, 1), { x: n.position.x, y: n.position.y }, n.id);
  };
  if (producer)
    return (
      <div className="preview vwait" style={{ height: kind === "audio" ? 64 : 150 }}>
        {making && <Loader className="ph spin" />}
        <span>{making ? t("viewer.making") : t("viewer.waiting", { name: nodeTitle(producer) })}</span>
      </div>
    );
  return (
    <button
      className="preview nodrag"
      style={{ height: kind === "audio" ? 64 : 150 }}
      onClick={(e) => {
        ownClick(e);
        void pick();
      }}
    >
      <span>{t(kind === "image" ? "node.dropImage" : kind === "video" ? "node.dropVideo" : "node.dropAudio")}</span>
      <span className="hint">{t("viewer.orWire")}</span>
    </button>
  );
}

/** What the larger view says beside the title: the picture's own size, nothing else. */
function assetLine(a: AssetView | null, kind: MediaKind): string {
  return kind !== "audio" && a?.width && a.height ? `${a.width} × ${a.height}` : "";
}

/** Show in Finder and View larger, over the media on hover. */
function Tools({ hash, kind, title }: { hash: string; kind: "image" | "video"; title: string }) {
  const set = useStore((s) => s.set);
  return (
    <div className="vtools nodrag" onClick={ownClick}>
      <button className="vtool" title={t("viewer.expand")} aria-label={t("viewer.expand")} onClick={() => set({ lightbox: { hash, kind, title } })}>
        <Maximize2 />
      </button>
      <button className="vtool" title={t("viewer.reveal")} aria-label={t("viewer.reveal")} onClick={() => revealAsset(hash)}>
        <FolderOpen />
      </button>
    </div>
  );
}

/**
 * A picture whole, at its own shape: the frame takes its aspect ratio; a very tall one is letterboxed, never cropped.
 * A click opens it larger.
 */
function ImageFrame({ hash, asset, title, making }: { hash: string; asset: AssetView | null; title: string; making: boolean }) {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(asset?.width && asset?.height ? { w: asset.width, h: asset.height } : null);
  useEffect(() => setDims(asset?.width && asset?.height ? { w: asset.width, h: asset.height } : null), [hash, asset?.width, asset?.height]);
  return (
    <div className="vframe zoom" style={{ aspectRatio: dims ? `${dims.w} / ${dims.h}` : "4 / 3" }} onClick={larger(title, [{ hash, label: "" }])}>
      <img
        src={assetUrl(hash)}
        alt={title}
        draggable={false}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (!dims && img.naturalWidth) setDims({ w: img.naturalWidth, h: img.naturalHeight });
        }}
      />
      {making && <span className="vveil" />}
      <Tools hash={hash} kind="image" title={title} />
    </div>
  );
}

/**
 * Drag anywhere along a track to move through the media, as on a video site: press to jump, drag to scrub, the
 * time under the pointer shown on hover. While scrubbing, playback pauses and resumes after.
 */
function useScrub(duration: number, seek: (sec: number) => void, onStart?: () => void, onEnd?: () => void) {
  const track = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const frame = useRef(0);
  const at = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return 0;
    return clamp((clientX - r.left) / r.width, 0, 1) * duration;
  };
  const move = (clientX: number) => {
    const sec = at(clientX);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => seek(sec));
  };
  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !duration) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      onStart?.();
      seek(at(e.clientX));
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      setHover(at(e.clientX));
      if (dragging) move(e.clientX);
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragging(false);
      cancelAnimationFrame(frame.current);
      seek(at(e.clientX));
      onEnd?.();
    },
    onPointerLeave: () => setHover(null),
  };
  return { track, hover, dragging, handlers };
}

/** Space plays and pauses; ← → step one frame (with ⇧ one second); Home and End go to either end. */
function playerKeys(e: KeyboardEvent, el: HTMLMediaElement | null, toggle: () => void, step = 1 / FPS) {
  if (!el) return;
  const d = Number.isFinite(el.duration) ? el.duration : 0;
  const go = (sec: number) => (el.currentTime = clamp(sec, 0, d || sec));
  const handled = (() => {
    switch (e.key) {
      case " ":
        toggle();
        return true;
      case "ArrowLeft":
        el.pause();
        go(el.currentTime - (e.shiftKey ? 1 : step));
        return true;
      case "ArrowRight":
        el.pause();
        go(el.currentTime + (e.shiftKey ? 1 : step));
        return true;
      case "Home":
        go(0);
        return true;
      case "End":
        go(d);
        return true;
      default:
        return false;
    }
  })();
  if (handled) {
    e.preventDefault();
    e.stopPropagation();
  }
}

/** Follow the playhead every frame while playing (timeupdate alone moves it four times a second). */
function usePlayhead(el: React.RefObject<HTMLMediaElement | null>, playing: boolean, setTime: (s: number) => void) {
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const tick = () => {
      if (el.current) setTime(el.current.currentTime);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, el, setTime]);
}

export function VideoPlayer({ hash, asset, title, making = false, big = false }: { hash: string; asset: AssetView | null; title: string; making?: boolean; big?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(asset?.durationUs ? asset.durationUs / 1e6 : 0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(!big);
  const [ratio, setRatio] = useState(asset?.width && asset?.height ? `${asset.width} / ${asset.height}` : "16 / 9");
  const resume = useRef(false);
  useEffect(() => {
    setTime(0);
    setPlaying(false);
  }, [hash]);
  usePlayhead(video, playing, setTime);
  const toggle = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }, []);
  const seek = useCallback((sec: number) => {
    const el = video.current;
    if (!el) return;
    el.currentTime = sec;
    setTime(sec);
  }, []);
  const scrub = useScrub(
    duration,
    seek,
    () => {
      resume.current = !!video.current && !video.current.paused;
      video.current?.pause();
    },
    () => {
      if (resume.current) void video.current?.play().catch(() => undefined);
    },
  );
  const frac = duration ? clamp(time / duration, 0, 1) : 0;
  return (
    <div className={`vplayer ${big ? "big" : ""}`} tabIndex={0} onKeyDown={(e) => playerKeys(e, video.current, toggle)}>
      <div className="vframe" style={{ aspectRatio: ratio }}>
        <video
          ref={video}
          src={assetUrl(hash)}
          muted={muted}
          playsInline
          preload="auto"
          onClick={(e) => {
            ownClick(e);
            toggle();
          }}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration)) setDuration(el.duration);
            if (el.videoWidth) setRatio(`${el.videoWidth} / ${el.videoHeight}`);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            if (video.current) setTime(video.current.currentTime);
          }}
          onEnded={() => setPlaying(false)}
          onSeeked={(e) => setTime(e.currentTarget.currentTime)}
        />
        {!playing && !scrub.dragging && (
          <button
            className="vbig nodrag"
            aria-label={t("viewer.play")}
            onClick={(e) => {
              ownClick(e);
              toggle();
            }}
          >
            <Play />
          </button>
        )}
        {making && <span className="vveil" />}
        {!big && <Tools hash={hash} kind="video" title={title} />}
      </div>
      <div className="vcontrols nodrag nowheel" onClick={ownClick}>
        <button className="vbtn" aria-label={playing ? t("viewer.pause") : t("viewer.play")} onClick={toggle}>
          {playing ? <Pause /> : <Play />}
        </button>
        <div className={`vtrack ${scrub.dragging ? "drag" : ""}`} ref={scrub.track} {...scrub.handlers} role="slider" aria-label={t("viewer.scrub")} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={time}>
          <span className="rail" />
          <span className="fill" style={{ width: `${frac * 100}%` }} />
          <span className="knob" style={{ left: `${frac * 100}%` }} />
          {scrub.hover !== null && duration > 0 && (
            <span className="tip" style={{ left: `${clamp(scrub.hover / duration, 0, 1) * 100}%` }}>
              {clock(scrub.hover)}
            </span>
          )}
        </div>
        <span className="vtime">
          {clock(time)}
          <i> / {clock(duration)}</i>
        </span>
        <button className="vbtn" aria-label={muted ? t("viewer.unmute") : t("viewer.mute")} onClick={() => setMuted(!muted)}>
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
      </div>
    </div>
  );
}

/** Peaks of the decoded sound, 600 per file, cached by hash; drawn at whatever width the node has. */
const peakCache = new Map<string, Float32Array>();
async function peaksOf(hash: string): Promise<Float32Array> {
  const hit = peakCache.get(hash);
  if (hit) return hit;
  const buf = await (await fetch(assetUrl(hash))).arrayBuffer();
  const audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf);
  const ch = audio.getChannelData(0);
  const n = 600;
  const per = Math.max(1, Math.floor(ch.length / n));
  const out = new Float32Array(n);
  let max = 0.01;
  for (let i = 0; i < n; i++) {
    let m = 0;
    const end = Math.min(ch.length, (i + 1) * per);
    for (let j = i * per; j < end; j += 16) m = Math.max(m, Math.abs(ch[j] ?? 0));
    out[i] = m;
    max = Math.max(max, m);
  }
  for (let i = 0; i < n; i++) out[i] = out[i]! / max;
  peakCache.set(hash, out);
  return out;
}

export function AudioScrubber({ hash, asset }: { hash: string; asset: AssetView | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(peakCache.get(hash) ?? null);
  const [width, setWidth] = useState(240);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(asset?.durationUs ? asset.durationUs / 1e6 : 0);
  const [playing, setPlaying] = useState(false);
  const resume = useRef(false);
  useEffect(() => {
    let gone = false;
    setTime(0);
    peaksOf(hash)
      .then((p) => !gone && setPeaks(p))
      .catch(() => !gone && setPeaks(new Float32Array(0)));
    return () => {
      gone = true;
    };
  }, [hash]);
  usePlayhead(audio, playing, setTime);
  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }, []);
  const seek = useCallback((sec: number) => {
    if (audio.current) audio.current.currentTime = sec;
    setTime(sec);
  }, []);
  const scrub = useScrub(
    duration,
    seek,
    () => {
      resume.current = !!audio.current && !audio.current.paused;
      audio.current?.pause();
    },
    () => {
      if (resume.current) void audio.current?.play().catch(() => undefined);
    },
  );
  // The waveform has as many bars as fit, one every 3 px.
  useEffect(() => {
    const el = scrub.track.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(60, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrub.track]);
  const bars = Math.max(20, Math.floor(width / 3));
  const frac = duration ? clamp(time / duration, 0, 1) : 0;
  const level = (i: number) => {
    if (!peaks || peaks.length === 0) return 0.08;
    const a = Math.floor((i / bars) * peaks.length);
    const b = Math.max(a + 1, Math.floor(((i + 1) / bars) * peaks.length));
    let m = 0;
    for (let j = a; j < b; j++) m = Math.max(m, peaks[j] ?? 0);
    return Math.max(0.06, m);
  };
  return (
    <div className="vaudio nodrag nowheel" tabIndex={0} onKeyDown={(e) => playerKeys(e, audio.current, toggle, 0.1)} onClick={ownClick}>
      <div className="row">
        <button className="round-play" aria-label={playing ? t("viewer.pause") : t("viewer.play")} onClick={toggle}>
          {playing ? <Pause /> : <Play />}
        </button>
        <div className={`vwave ${scrub.dragging ? "drag" : ""}`} ref={scrub.track} {...scrub.handlers} role="slider" aria-label={t("viewer.scrub")} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={time}>
          <svg viewBox={`0 0 ${bars * 3} 40`} preserveAspectRatio="none">
            {Array.from({ length: bars }, (_, i) => {
              const h = level(i) * 36;
              return <rect key={i} x={i * 3} y={20 - h / 2} width={2} height={h} rx={1} className={i / bars < frac ? "on" : ""} />;
            })}
          </svg>
          <span className="playhead" style={{ left: `${frac * 100}%` }} />
          {scrub.hover !== null && duration > 0 && (
            <span className="tip" style={{ left: `${clamp(scrub.hover / duration, 0, 1) * 100}%` }}>
              {clock(scrub.hover)}
            </span>
          )}
        </div>
      </div>
      <div className="row foot">
        <span className="vtime">
          {clock(time)}
          <i> / {clock(duration)}</i>
        </span>
        <span className="grow" />
        <button className="vtool flat" title={t("viewer.reveal")} aria-label={t("viewer.reveal")} onClick={() => revealAsset(hash)}>
          <FolderOpen />
        </button>
      </div>
      <audio
        ref={audio}
        src={assetUrl(hash)}
        preload="auto"
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          if (audio.current) setTime(audio.current.currentTime);
        }}
        onEnded={() => setPlaying(false)}
        onSeeked={(e) => setTime(e.currentTarget.currentTime)}
      />
    </div>
  );
}

/**
 * The corner of a viewer: drag it to make the preview larger or smaller. The node follows the pointer at once; the
 * width is kept (as the node's `size`, one undo step) when the drag ends. The drag is followed on the window, not by
 * capturing the pointer on the corner: when an update redraws the node mid-drag, the drag goes on to its end.
 */
export function ResizeGrip({ n }: { n: NodeView }) {
  const rf = useReactFlow();
  return (
    <div
      className="vgrip nodrag"
      title={t("viewer.resize")}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        const x0 = e.clientX;
        const w0 = viewerWidth(n);
        const zoom = rf.getZoom();
        const widthAt = (x: number) => clamp(Math.round(w0 + (x - x0) / zoom), 200, 960);
        // The card as it is on the canvas now (a redraw may have replaced the one pressed).
        const card = () => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${n.id}"] .dxnode`);
        const move = (ev: { clientX: number }) => {
          card()?.style.setProperty("width", `${widthAt(ev.clientX)}px`);
        };
        const stop = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", cancel);
        };
        const up = (ev: { clientX: number }) => {
          stop();
          const w = widthAt(ev.clientX);
          if (w !== w0) void setParam(n.id, "size", w);
        };
        // Taken away by the system: back to the width it had.
        const cancel = () => {
          stop();
          card()?.style.setProperty("width", `${w0}px`);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
      }}
      onClick={ownClick}
      onDoubleClick={() => viewerWidth(n) !== 300 && void setParam(n.id, "size", 300)}
    />
  );
}

/**
 * The larger view: a picture fitted to the window (click for actual pixels), a set of pictures stepped through with
 * ← → or the strip under it, or a clip with the full player. It has the keyboard while it is open, so no key reaches
 * the canvas behind it (an arrow would nudge a selected node, Backspace delete it).
 */
export function Lightbox() {
  const lb = useStore((s) => s.lightbox);
  const view = useStore((s) => s.view);
  const set = useStore((s) => s.set);
  const [actual, setActual] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const open = !!lb;
  useEffect(() => setActual(false), [lb?.hash, lb?.at]);
  useEffect(() => {
    // The player takes the keys for a clip (Space plays at once); the view itself for pictures.
    if (open) (root.current?.querySelector<HTMLElement>(".vplayer") ?? root.current)?.focus();
  }, [open]);
  if (!lb) return null;
  const asset = view?.assets[lb.hash] ?? null;
  const close = () => set({ lightbox: null });
  const items = lb.set ?? null;
  const at = lb.at ?? 0;
  const item = items?.[at] ?? null;
  const go = (i: number) => {
    const next = items?.[i];
    if (next) set({ lightbox: { ...lb, hash: next.hash, at: i } });
  };
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") close();
    else if (items && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      go(at + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };
  let stage: ReactNode;
  if (lb.kind === "image")
    stage = (
      <div className={`lb-scroll ${actual ? "actual" : ""}`} onClick={(e) => e.stopPropagation()}>
        <img
          src={assetUrl(lb.hash)}
          alt={item?.label || lb.title}
          draggable={false}
          title={actual ? t("viewer.fit") : t("viewer.actual")}
          // The second click of a double-click (its first opened this view) does not zoom.
          onClick={(e) => e.detail < 2 && setActual(!actual)}
        />
      </div>
    );
  else
    stage = (
      <div className="lb-player" onClick={(e) => e.stopPropagation()}>
        <VideoPlayer hash={lb.hash} asset={asset} title={lb.title} big />
      </div>
    );
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={lb.title} ref={root} tabIndex={-1} onKeyDown={onKey} onClick={close}>
      <div className="lb-top" onClick={(e) => e.stopPropagation()}>
        <span className="t">{lb.title}</span>
        {item?.label && (
          <span className="lb-label">
            {item.label}
            {item.note ? ` · ${item.note}` : ""}
          </span>
        )}
        {items && (
          <span className="lb-count">
            {at + 1} / {items.length}
          </span>
        )}
        <span className="meta">{assetLine(asset, lb.kind)}</span>
        <span className="grow" />
        <button className="btn ghost sm" onClick={() => revealAsset(lb.hash)}>
          <FolderOpen />
          {t("viewer.reveal")}
        </button>
        <button className="ib" aria-label={t("viewer.close")} onClick={close}>
          <X />
        </button>
      </div>
      <div className="lb-stage">
        {stage}
        {items && at > 0 && (
          <button
            className="lb-nav prev"
            aria-label={t("viewer.prev")}
            title={t("viewer.prev")}
            onClick={(e) => {
              e.stopPropagation();
              go(at - 1);
            }}
          >
            <ChevronLeft />
          </button>
        )}
        {items && at < items.length - 1 && (
          <button
            className="lb-nav next"
            aria-label={t("viewer.next")}
            title={t("viewer.next")}
            onClick={(e) => {
              e.stopPropagation();
              go(at + 1);
            }}
          >
            <ChevronRight />
          </button>
        )}
      </div>
      {items && (
        <div className="lb-strip" onClick={(e) => e.stopPropagation()}>
          {items.map((it, i) => (
            <button key={i} className={`lb-thumb ${i === at ? "on" : ""}`} title={it.note ? `${it.label} · ${it.note}` : it.label} aria-label={it.note ? `${it.label} · ${it.note}` : it.label} aria-current={i === at} onClick={() => go(i)}>
              <img src={assetUrl(it.hash)} alt="" draggable={false} />
              {it.note && (
                <i className="noted">
                  <Check />
                </i>
              )}
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="lb-keys" onClick={(e) => e.stopPropagation()}>
        {lb.kind === "image" ? (
          <>
            {items && (
              <span>
                <kbd className="kbd">←</kbd>
                <kbd className="kbd">→</kbd> {t("viewer.kStep")}
              </span>
            )}
            <span>{t("viewer.kZoom")}</span>
          </>
        ) : (
          <>
            <span>
              <kbd className="kbd">Space</kbd> {t("viewer.kPlay")}
            </span>
            <span>
              <kbd className="kbd">←</kbd>
              <kbd className="kbd">→</kbd> {t("viewer.kFrame")}
            </span>
            <span>
              <kbd className="kbd">⇧</kbd>
              <kbd className="kbd">←</kbd>
              <kbd className="kbd">→</kbd> {t("viewer.kSecond")}
            </span>
            <span>
              <kbd className="kbd">Home</kbd>
              <kbd className="kbd">End</kbd> {t("viewer.kEnds")}
            </span>
          </>
        )}
        <span>
          <kbd className="kbd">Esc</kbd> {t("viewer.close")}
        </span>
      </div>
    </div>
  );
}
