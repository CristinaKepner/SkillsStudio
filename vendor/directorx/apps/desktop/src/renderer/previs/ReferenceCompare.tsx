import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import {
  referenceSegmentAt,
  referenceTimeAt,
  sceneDurationUs,
  sceneShotAt,
  type SceneDocument,
  type StageMeshData,
} from "@dx/previs";
import { assetUrl, dx } from "../bridge";
import { useStore } from "../store";
import { ShotIntersectionCheck } from "./ShotIntersectionCheck";
import { ShotPrompt } from "./ShotPrompt";
import { DialogueAudio } from "./dialogue-audio";
import { createProgramRenderer } from "./projection";
import "./reference-compare.css";

type Props = {
  projectId: string;
  branchId: string;
  nodeId: string;
  scene: SceneDocument;
  meshes?: ReadonlyMap<string, StageMeshData>;
  tr(zh: string, en: string): string;
  bundleExport?: ReactNode;
  startUs: number;
  onSeek(timeUs: number): void;
};

export function ReferenceCompare({ projectId, branchId, nodeId, scene, meshes, tr, startUs, onSeek, bundleExport }: Props) {
  const source = scene.referenceVideo!;
  const duration = sceneDurationUs(scene);
  const [time, setTime] = useState(() => Math.min(duration, Math.max(0, startUs)));
  const [playing, setPlaying] = useState(false);
  const embedded = useStore(s => s.app?.embedded === true);
  useEffect(() => {
    if (embedded) return dx().studio.onHidden(() => setPlaying(false));
  }, [embedded]);
  const [audioMode, setAudioMode] = useState<"film" | "stage">("film");
  const sound = useRef<DialogueAudio | null>(null);
  const [pictureError, setPictureError] = useState("");
  const [videoError, setVideoError] = useState(false);
  const [checkingStill, setCheckingStill] = useState(false);
  const [still, setStill] = useState<{ revision: number; sceneTimeUs: number; sourceFrame: number; data: string } | null>(null);
  const checked = !playing && still?.sceneTimeUs === time && still.revision === scene.revision ? still : null;
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const clock = useRef(time),
    leave = useRef(onSeek);
  const output = useRef<ReturnType<typeof createProgramRenderer> | null>(null);
  const shot = sceneShotAt(scene, time),
    sourceTime = referenceTimeAt(scene, time);
  leave.current = onSeek;
  function updateTime(value: number) {
    clock.current = Math.max(0, Math.min(duration, Math.round(value)));
    setTime(clock.current);
  }
  const seekVideo = (at: number) => {
    const ref = referenceTimeAt(scene, at);
    const media = video.current;
    if (ref !== null && media && media.readyState >= 1) media.currentTime = ref / 1e6;
  };
  const seek = (at: number) => {
    video.current?.pause();
    setPlaying(false);
    setStill(null);
    updateTime(at);
    seekVideo(clock.current);
  };
  async function checkStill() {
    if (checkingStill || sourceTime === null) return;
    seek(time);
    setCheckingStill(true);
    setPictureError("");
    try {
      const result = await dx().core.read({
        kind: "previs.reference-compare-current", projectId, branchId, nodeId, sceneId: scene.sceneId,
        expectedSceneRevision: scene.revision, timesUs: [time],
      }) as { revision: number; pairs: Array<{ sceneTimeUs: number; sourceFrame: number; data: string }> };
      const picture = result.pairs[0];
      if (picture && result.revision === scene.revision) setStill({ revision: result.revision, ...picture });
    } catch (error) {
      setPictureError(error instanceof Error ? error.message : String(error));
    } finally {
      setCheckingStill(false);
    }
  }

  useEffect(() => {
    if (audioMode !== "stage") return;
    const engine = new DialogueAudio();
    sound.current = engine;
    let live = true;
    const hashes = [
      ...new Set((scene.dialogue ?? []).flatMap((line) => (line.audio ? [line.audio.hash] : []))),
    ];
    void Promise.all(hashes.map((hash) => engine.load(hash))).catch((err) => {
      if (live) setPictureError(String(err));
    });
    return () => {
      live = false;
      engine.dispose();
      sound.current = null;
    };
  }, [scene, audioMode]);
  useEffect(() => {
    sound.current?.sync(scene, "source", time, playing, { timeUs: time, cameraId: shot?.cameraId });
  }, [scene, time, playing, audioMode, shot?.cameraId]);
  useEffect(() => () => leave.current(clock.current), []);
  useEffect(() => {
    const element = canvas.current!;
    const aspect = scene.exportSettings.width / scene.exportSettings.height;
    const width = Math.round(Math.min(720, 480 * aspect));
    try {
      output.current = createProgramRenderer(element, width, Math.max(1, Math.round(width / aspect)), meshes);
    } catch (error) {
      setPictureError(String(error));
    }
    return () => {
      output.current?.dispose();
      output.current = null;
    };
  }, [meshes, scene.exportSettings.width, scene.exportSettings.height]);
  useEffect(() => {
    try {
      output.current?.renderPreview(scene, { timeUs: time, cameraId: shot?.cameraId, shotId: shot?.id });
    } catch (error) {
      setPictureError(String(error));
    }
  }, [time, shot?.cameraId, shot?.id, scene, meshes]);

  useEffect(() => {
    if (!playing) return;
    const media = video.current!;
    let raf = 0,
      lastTick = performance.now(),
      lastMapping: (typeof source.segments)[number] | null = null,
      stopped = false;
    // During a linked shot the decoded film is the transport clock, including buffering.
    // A shot that has lost its source link runs on scene time until the next linked shot.
    const tick = (now: number) => {
      if (stopped) return;
      const current = clock.current;
      const currentShot = sceneShotAt(scene, current);
      const mapping = currentShot && referenceSegmentAt(source, currentShot, current);
      const refUs = referenceTimeAt(scene, current);
      let next = current;
      if (currentShot && mapping && refUs !== null && !videoError) {
        const shotDuration = currentShot.outUs - currentShot.inUs;
        const segmentStart = currentShot.inUs + shotDuration * (mapping.fractionIn ?? 0);
        const segmentEnd = Math.round(currentShot.inUs + shotDuration * (mapping.fractionOut ?? 1));
        const rate = (mapping.sourceOutUs - mapping.sourceInUs) / (segmentEnd - segmentStart);
        if (lastMapping !== mapping) {
          if (media.readyState < 1) {
            raf = requestAnimationFrame(tick);
            return;
          }
          media.currentTime = refUs / 1e6;
          media.playbackRate = Math.max(0.0625, Math.min(16, rate));
          lastMapping = mapping;
          void media.play().catch((err) => {
            if (!stopped && err.name !== "AbortError") {
              setPlaying(false);
              setPictureError(String(err));
            }
          });
        } else if (!media.seeking && media.readyState >= 2) {
          const elapsedUs = Math.max(0, media.currentTime * 1e6 - mapping.sourceInUs);
          next =
            media.ended || media.currentTime * 1e6 >= mapping.sourceOutUs - 2000
              ? segmentEnd
              : Math.min(segmentEnd, segmentStart + elapsedUs / rate);
        }
      } else {
        media.pause();
        lastMapping = null;
        next += Math.max(0, now - lastTick) * 1000;
        const upcoming = scene.shots
          .filter((s) => s.inUs > current)
          .reduce((n, s) => Math.min(s.inUs, n), duration);
        next = Math.min(upcoming, next);
      }
      lastTick = now;
      updateTime(next);
      if (clock.current >= duration) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      media.pause();
    };
  }, [playing, scene, source, duration, videoError]);

  return (
    <div className="ref-compare" data-testid="stage-reference-compare">
      <div className="ref-screens">
        <figure hidden={!!checked}>
          <figcaption>{tr("参考原片", "Reference film")}</figcaption>
          <div className="ref-image">
            <video
              ref={video}
              muted={audioMode === "stage"}
              src={assetUrl(source.assetHash)}
              preload="auto"
              playsInline
              style={{ visibility: sourceTime === null || videoError ? "hidden" : "visible" }}
              onLoadedMetadata={() => seekVideo(clock.current)}
              onError={() => setVideoError(true)}
            />
            {(sourceTime === null || videoError) && (
              <small>
                {videoError
                  ? tr("无法解码参考片", "Cannot decode the reference film")
                  : tr("此时刻没有关联原片", "No linked source at this time")}
              </small>
            )}
          </div>
        </figure>
        <figure hidden={!!checked}>
          <figcaption>{tr("当前场次预演", "Current previs")}</figcaption>
          <div className="ref-image">
            <canvas ref={canvas} />
          </div>
        </figure>
        {checked && <figure className="ref-still-pair" data-testid="reference-still-pair">
          <figcaption>
            <span>{tr("参考原片", "Reference film")} · {tr("第", "Frame")} {checked.sourceFrame}</span>
            <span>{tr("当前场次预演", "Current previs")}</span>
          </figcaption>
          <img src={`data:image/jpeg;base64,${checked.data}`}
            alt={tr("原片与当前场次同帧对照", "Frame comparison of the reference and current scene")} />
        </figure>}
      </div>
      <div className="ref-transport">
        <button type="button" className="ref-play-toggle"
          onClick={() => {
            if (!playing && sound.current)
              void sound.current.ready().catch((err) => setPictureError(String(err)));
            if (!playing && time >= duration) seek(0);
            setStill(null);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          {playing ? tr("暂停", "Pause") : tr("同步播放", "Play together")}
        </button>
        <input
          type="range"
          aria-label={tr("对照时间", "Comparison time")}
          aria-valuetext={tr(`${(time / 1e6).toFixed(2)} 秒`, `${(time / 1e6).toFixed(2)} seconds`)}
          min={0}
          max={duration}
          value={time}
          step={Math.max(1, Math.round(1e6 / scene.exportSettings.fps))}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <output aria-live="off">
          {(time / 1e6).toFixed(2)} / {(duration / 1e6).toFixed(2)} s
        </output>
        <label className="ref-audio-select">
          <span>{tr("声音来源", "Listen to")}</span>
          <select
            value={audioMode}
            onChange={(e) => {
              seek(time);
              setAudioMode(e.target.value as typeof audioMode);
            }}
          >
            <option value="film">{tr("参考片声音", "Reference audio")}</option>
            <option value="stage">{tr("预演对白", "Previs dialogue")}</option>
          </select>
        </label>
        <button type="button" data-testid="reference-check-still" disabled={checkingStill || sourceTime === null}
          onClick={() => checked ? setStill(null) : void checkStill()}>
          {checkingStill ? tr("正在对照…", "Comparing…") : checked ? tr("返回同步预览", "Return to playback") : tr("检查当前帧", "Compare current frame")}
        </button>
      </div>
      {pictureError && <p role="alert">{pictureError}</p>}
      {scene.shots.length > 0 && <nav className="ref-shots" aria-label={tr("切换镜头", "Jump to shot")}>
        <span className="ref-shots-label">{tr("镜头", "Shots")}</span>
        <div className="ref-cut-list">
          {scene.shots.map((s) => (
            <button type="button" key={s.id} title={s.name} aria-pressed={s.id === shot?.id} onClick={() => seek(s.inUs)}>
              {s.name}
            </button>
          ))}
        </div>
      </nav>}
      <div className="ref-shot-details">
        <ShotPrompt scene={scene} shot={shot} timeUs={time} tr={tr} />
        {shot && <section className="ref-shot-checks" aria-label={tr("镜头检查", "Shot checks")}>
          <h3>{tr("镜头检查", "Shot checks")}</h3>
          <ShotIntersectionCheck
            key={JSON.stringify([projectId, branchId, nodeId, scene.sceneId, scene.revision, shot.id])}
            scope={{ projectId, branchId, nodeId, sceneId: scene.sceneId, revision: scene.revision }}
            shot={shot} scene={scene} timeUs={time} fps={scene.exportSettings.fps} pause={() => seek(clock.current)} seek={seek} tr={tr}
          />
        </section>}
      </div>
      {bundleExport && <div className="ref-compare-export">{bundleExport}</div>}
    </div>
  );
}
