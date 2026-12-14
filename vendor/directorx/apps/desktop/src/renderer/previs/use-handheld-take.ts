import { useEffect, useMemo, useRef, useState } from "react";
import {
  evaluatePreview,
  newPrevisId,
  type Shot,
  type CameraFocus,
  type PrevisOperation,
  type SceneDocument,
  type ViewPose,
} from "@dx/previs";
import {
  HandheldRecorder,
  RecentHandheldFrames,
  handheldCamera,
  handheldOperations,
  type HandheldTake,
  type TakeTreatment,
} from "./handheld-take";

interface Options {
  scene?: SceneDocument;
  timeUs: number;
  available: boolean;
  playing: boolean;
  startClock(timeUs: number): void;
  stopClock(): void;
  onSeek?(timeUs: number): void;
  onSave(cameraId: string, shotId: string, startUs: number): void;
  apply(ops: PrevisOperation[]): Promise<boolean>;
  tr(zh: string, en: string): string;
}
function rawTreatment(inUs = 0, outUs = 0): TakeTreatment {
  return { inUs, outUs, stabilization: 0, shake: 0, subjectId: "" };
}

export function useHandheldTake(options: Options) {
  const { scene, tr } = options;
  const [mode, setMode] = useState<"idle" | "record" | "review">("idle");
  const [seed, setSeed] = useState<{ id: string; pose: ViewPose }>();
  const [viewfinder, setViewfinder] = useState(false);
  const recent = useRef<RecentHandheldFrames | null>(null);
  const [recentSeconds, setRecentSeconds] = useState(0);
  const dedicatedRecording = useRef(false);
  const limit = useRef(86_400_000_000);
  const recording = useRef<HandheldRecorder | null>(null);
  const [take, setTake] = useState<HandheldTake>();
  const [settings, setSettings] = useState<TakeTreatment>(rawTreatment);
  const [name, setName] = useState(""),
    [busy, setBusy] = useState(false);
  const saveBusy = useRef(false),
    state = useRef(options);
  state.current = options;
  const [previewId] = useState(() => newPrevisId());
  const current = take?.sceneId === scene?.sceneId ? take : undefined;
  const subjectId = scene?.objects.some((o) => o.id === settings.subjectId)
    ? settings.subjectId
    : "";
  const focus =
    settings.focus?.mode === "subject" &&
    !scene?.objects.some((o) => o.id === settings.focus?.subjectId)
      ? { ...settings.focus, mode: "distance" as const, subjectId: undefined }
      : settings.focus;
  const fps = scene?.exportSettings.fps ?? 30;
  const camera = useMemo(
    () =>
      current &&
      handheldCamera(
        current,
        { ...settings, subjectId, focus },
        fps,
        name.trim() || tr("手持镜头", "Handheld"),
        previewId,
      ),
    [current, settings, subjectId, focus, fps, name, previewId],
  );
  function stop(keep = true) {
    const active = recording.current;
    recording.current = null;
    if (active && keep) {
      const ready = active.finish(
        state.current.timeUs >= limit.current ? limit.current : undefined,
      );
      if (ready && ready.sceneId === state.current.scene?.sceneId) {
        const lastUs = ready.samples.at(-1)!.timeUs;
        if (dedicatedRecording.current) setSettings(rawTreatment(ready.startUs, lastUs));
        else setSettings(s => ({ ...s, inUs: ready.startUs, outUs: lastUs }));
        setTake(ready);
      }
    }
    setMode("idle");
    state.current.stopClock();
  }
  function resetRecent() {
    recent.current = null;
    setRecentSeconds(0);
  }
  useEffect(resetRecent, [scene?.exportSettings.width, scene?.exportSettings.height]);
  function closeViewfinder() {
    if (mode !== "idle") stop();
    resetRecent();
    setViewfinder(false);
  }
  const previousScene = useRef(scene?.sceneId);
  useEffect(() => {
    if (previousScene.current !== scene?.sceneId) {
      previousScene.current = scene?.sceneId;
      if (mode !== "idle") stop(false);
      setTake(undefined);
      setName("");
      setSettings(rawTreatment());
      resetRecent();
      setViewfinder(false);
    } else if (!options.available && viewfinder) closeViewfinder();
    else if (mode !== "idle" && (!options.available || !options.playing)) stop();
  }, [scene?.sceneId, mode, viewfinder, options.available, options.playing]);
  useEffect(() => {
    if (mode === "idle" && !viewfinder) return;
    const blur = () => {
      resetRecent();
      if (mode !== "idle") stop();
    };
    const hide = () => { if (document.hidden) blur(); };
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [mode, viewfinder]);
  function record(retake: boolean, shot?: Shot) {
    if (!scene || !options.available || mode !== "idle" || recording.current || saveBusy.current) return;
    const startUs =
      shot?.inUs ?? (retake && current ? current.startUs : options.timeUs);
    if (startUs >= 86_400_000_000) return;
    const recorder = new HandheldRecorder(scene.sceneId, startUs);
    limit.current = shot?.outUs ?? 86_400_000_000;
    const pose = shot
      ? evaluatePreview(scene, { timeUs: startUs, cameraId: shot.cameraId })
          .camera
      : retake && current
        ? { ...current.samples[0]!, near: current.near, far: current.far }
        : undefined;
    setSeed(
      pose && {
        id: newPrevisId(),
        pose: {
          position: pose.position,
          target: pose.target,
          near: pose.near,
          far: pose.far,
          fov: pose.fov,
          ...(pose.rollDeg && { rollDeg: pose.rollDeg }),
          aspect: scene.exportSettings.width / scene.exportSettings.height,
        },
      },
    );
    dedicatedRecording.current = viewfinder;
    resetRecent();
    recording.current = recorder;
    if (shot) setName((shot.name + " " + tr("重拍", "retake")).slice(0, 128));
    else if (!retake || !current)
      setName(tr("手持镜头", "Handheld") + " " + (scene.cameras.length + 1));
    setMode("record");
    options.startClock(startUs);
  }
  const shortcut = useRef(() => {});
  shortcut.current = () => {
    if (mode === "record" || mode === "review") stop();
    else record(!!current);
  };
  useEffect(() => {
    if (!options.available || viewfinder) return;
    const key = (e: KeyboardEvent) => {
      if (
        e.code !== "KeyR" ||
        e.repeat ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        (e.target instanceof Element &&
          e.target.closest(
            "input,select,textarea,[contenteditable=true],[role=textbox]",
          ))
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      shortcut.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [options.available, viewfinder]);
  function sample(timeUs: number, view: ViewPose, optics?: CameraFocus) {
    if (recording.current) recording.current.sample(Math.min(timeUs, limit.current), view, optics);
    else if (viewfinder && mode === "idle" && scene && !document.hidden && document.hasFocus()) {
      recent.current ??= new RecentHandheldFrames();
      recent.current.push(scene.sceneId, timeUs, performance.now() * 1000, view, optics);
      const seconds = Math.floor(recent.current.durationUs / 1e6);
      if (seconds !== recentSeconds) setRecentSeconds(seconds);
    }
  }
  function review() {
    if (!camera || mode !== "idle" || !options.available) return;
    resetRecent();
    setMode("review");
    options.startClock(camera.motion.startUs);
  }
  async function storeCamera(candidate: NonNullable<typeof camera>, clearDraft: boolean) {
    if (!scene || mode !== "idle" || saveBusy.current || recording.current) return false;
    const ops = handheldOperations(candidate, candidate.name);
    saveBusy.current = true;
    setBusy(true);
    try {
      if (!(await options.apply(ops)) || scene.sceneId !== state.current.scene?.sceneId ||
          ops[0]?.op !== "camera.add" || ops[1]?.op !== "shot.add") return false;
      if (clearDraft) setTake(undefined);
      resetRecent();
      setViewfinder(false);
      options.onSave(ops[0].camera.id, ops[1].shot.id, ops[1].shot.inUs);
      return true;
    } finally {
      saveBusy.current = false;
      setBusy(false);
    }
  }
  async function saveRecent() {
    const frames = recent.current?.take();
    if (!viewfinder || !scene || !frames || frames.sceneId !== scene.sceneId || frames.startUs !== options.timeUs) return false;
    const treatment = rawTreatment(frames.startUs, frames.samples.at(-1)!.timeUs);
    const name = tr("手持镜头", "Handheld") + " " + (scene.cameras.length + 1);
    return storeCamera(handheldCamera(frames, treatment, fps, name, previewId), false);
  }
  const nextNodeUs = useMemo(() => {
    if (!scene || !viewfinder || mode !== "idle") return undefined;
    const marks = [...scene.planning.beats.map(beat => beat.timeUs), ...scene.shots.map(shot => shot.inUs)];
    for (const object of scene.objects) for (const key of object.keyframes) if (key.blocking) marks.push(key.timeUs);
    let next: number | undefined;
    for (const mark of marks) if (mark > options.timeUs && (next === undefined || mark < next)) next = mark;
    return next;
  }, [scene, options.timeUs, viewfinder, mode]);
  return {
    mode,
    viewfinder,
    recentSeconds,
    saveRecent,
    nextNodeUs,
    nextNode: () => { if (nextNodeUs !== undefined && options.onSeek) { resetRecent(); options.onSeek(nextNodeUs); } },
    openViewfinder: () => { if (options.available && mode === "idle") { resetRecent(); setViewfinder(true); } },
    closeViewfinder,
    focus,
    fov: settings.fov,
    available: options.available,
    seed: mode === "record" ? seed : undefined,
    take: current,
    settings: { ...settings, subjectId },
    setSettings,
    name,
    setName,
    busy,
    record,
    stop,
    sample,
    review,
    save: async () => camera ? storeCamera(camera, true) : false,
    camera: mode === "review" ? camera : undefined,
    draftOperations: () => camera && mode === "idle" ? handheldOperations(camera, camera.name) : undefined,
    endUs:
      mode === "record"
        ? limit.current
        : mode === "review"
          ? settings.outUs
          : undefined,
    restore: () =>
      setSettings((s) => ({
        inUs: current?.startUs ?? s.inUs,
        outUs: current?.samples.at(-1)?.timeUs ?? s.outUs,
        stabilization: 0,
        shake: 0,
        subjectId: "",
      })),
    discard: () => setTake(undefined),
  };
}
