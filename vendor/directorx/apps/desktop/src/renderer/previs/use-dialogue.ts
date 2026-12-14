import { useEffect, useRef, useState } from "react";
import { encodeDialogueWav, newPrevisId, sceneDurationUs, type DialogueClip, type SceneDocument, type StageDocument } from "@dx/previs";
import type { CanvasView } from "@dx/contracts";
import { dx, send } from "../bridge";
import { useStore } from "../store";
import { applyStage } from "./actions";
import { DialogueAudio } from "./dialogue-audio";
import { recordingSamples } from "./recording-samples";
import type { DialogueWaveforms } from "./dialogue-waveform";
import { dialogueDraftOperation } from "./dialogue-autosave";

export type DialogueTarget = { projectId: string; branchId: string; nodeId: string; sceneId: string };
export function useDialogue(options: {
  view: CanvasView; nodeId: string; scene?: SceneDocument; language: string; playing: boolean;
}) {
  const [engine] = useState(() => new DialogueAudio());
  const [recording, setRecording] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [unsaved, setUnsaved] = useState<{ clip: DialogueClip; scope: DialogueTarget } | null>(null);
  const [waveforms, setWaveforms] = useState<DialogueWaveforms>(() => new Map());
  const mounted = useRef(true), active = useRef<MediaRecorder | null>(null);
  const pending = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const finalizing = useRef(false);
  const generation = useRef(0);
  const [recordingClipId, setRecordingClipId] = useState<string | null>(null);
  const draftFork = useRef<{ from: string; to: string } | null>(null);
  const scopeKey = (scope: DialogueTarget) => `${scope.projectId}:${scope.branchId}:${scope.nodeId}:${scope.sceneId}`;
  const latest = useRef(options); latest.current = options;
  const tr = (zh: string, en: string) => options.language === "zh" ? zh : en;
  const target = (): DialogueTarget => ({ projectId: options.view.projectId, branchId: options.view.branchId,
    nodeId: options.nodeId, sceneId: options.scene!.sceneId });
  const currentScene = (scope: DialogueTarget) => {
    const view = useStore.getState().view;
    if (!view || view.projectId !== scope.projectId || view.branchId !== scope.branchId) throw new Error(tr("项目已切换，未修改其他项目。", "The project changed. No other project was modified."));
    const scene = (view.nodes.find(n => n.id === scope.nodeId)?.params["document"] as StageDocument | undefined)?.scenes.find(s => s.sceneId === scope.sceneId);
    if (!scene) throw new Error(tr("原场次已删除。", "The original scene was removed."));
    return { view, scene };
  };
  const save = async (clip: DialogueClip, scope = target()): Promise<boolean> => {
    const { view, scene } = currentScene(scope);
    const exists = scene.dialogue?.some(item => item.id === clip.id);
    const { id, ...patch } = clip;
    return applyStage(view, scope.nodeId, scene.sceneId, scene.revision, exists
      ? [{ op: "dialogue.update", clipId: id, patch: { ...patch, objectId: clip.objectId ?? null, audio: clip.audio ?? null } }]
      : [{ op: "dialogue.add", clip }]);
  };
  const draftWriter = () => {
    const scope = target();
    return async (base: DialogueClip | undefined, draft: DialogueClip): Promise<DialogueClip | false> => {
      const { view, scene } = currentScene(scope);
      const current = scene.dialogue?.find(clip => clip.id === draft.id);
      const operation = dialogueDraftOperation(current, base, draft);
      if (!operation) return current ?? draft;
      if (!await applyStage(view, scope.nodeId, scene.sceneId, scene.revision, [operation])) return false;
      const next = useStore.getState().view;
      const saved = next?.projectId === scope.projectId
        ? (next.nodes.find(node => node.id === scope.nodeId)?.params["document"] as StageDocument | undefined)
          ?.scenes.find(item => item.sceneId === scope.sceneId)?.dialogue?.find(clip => clip.id === draft.id) : undefined;
      // The first edit at an older history point creates a branch. Continue only our own fork.
      if (next && next.branchId !== scope.branchId && next.history.undoTo === view.head && saved) {
        const from = scopeKey(scope); scope.branchId = next.branchId;
        draftFork.current = { from, to: scopeKey(scope) };
      }
      return saved ?? draft;
    };
  };
  const importGrant = async (grant: { grantId: string }, scope: DialogueTarget) => {
    const { view } = currentScene(scope);
    const result = await send(view, "asset.import", { fileGrantId: grant.grantId });
    const asset = result.value as { assetHash: string; mediaType: string; durationUs?: number };
    if (asset.mediaType !== "audio") throw new Error(tr("请选择音频文件。", "Choose an audio file."));
    if (asset.durationUs && asset.durationUs > 600_000_000) throw new Error(tr("请将音频拆分为每条不超过 10 分钟。", "Split audio into takes of 10 minutes or less."));
    return engine.describe(asset.assetHash);
  };
  const importAudio = async (): Promise<DialogueClip["audio"]> => {
    const scope = target(); setBusy(true); setError(""); setNotice("");
    try {
      const grants = await dx().files.pick("audio");
      if (!grants[0]) return;
      const audio = await importGrant(grants[0], scope);
      if (latest.current.scene?.sceneId !== scope.sceneId) throw new Error(tr("场次已切换，请在原场次重新选择音频。", "The scene changed. Select the audio in the original scene."));
      return audio;
    } catch (cause) { setError(String(cause)); return; }
    finally { if (mounted.current) setBusy(false); }
  };
  const stopRecording = () => {
    generation.current++;
    clearTimeout(timer.current);
    const recorder = active.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    recorder?.stream.getTracks().forEach(track => track.stop());
  };
  const record = async (draft: DialogueClip, deviceId: string, startPreview: () => void, stopPreview: () => void,
    settings: { replaceId?: string; maxDurationUs?: number; authorize?: () => Promise<boolean> } = {}): Promise<boolean> => {
    if (pending.current || active.current || unsaved || !options.scene) return false;
    pending.current = true; setBusy(true); setError(""); setNotice("");
    const scope = target();
    const token = ++generation.current;
    const remainingUs = Math.max(0, Math.min(settings.maxDurationUs ?? 600_000_000, sceneDurationUs(options.scene) - draft.startUs));
    const cancelled = () => token !== generation.current || !mounted.current;
    let started = false;
    let stream: MediaStream | undefined;
    try {
      if (remainingUs <= Math.max(100_000, 1e6 / options.scene.exportSettings.fps))
        throw new Error(tr("已到成片结尾。请在时间线上点击要开始录音的位置。", "Click the timeline where you want to start recording, before the end of the video."));
      if (!await dx().files.microphone()) throw new Error(tr("请在系统设置中允许 DirectorX 使用麦克风后重试。", "Allow DirectorX microphone access in system settings and retry."));
      if (cancelled() || (settings.authorize && !await settings.authorize())) return false;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: true, noiseSuppression: true }, video: false });
      currentScene(scope);
      if (cancelled()) { stream.getTracks().forEach(track => track.stop()); return false; }
      if (!mounted.current || latest.current.scene?.sceneId !== scope.sceneId) throw new Error(tr("场次已切换，录音未开始。", "The scene changed. Recording did not start."));
      await engine.ready();
      if (settings.authorize && !await settings.authorize()) throw new Error("recording-authorization-expired");
      if (cancelled()) { stream.getTracks().forEach(track => track.stop()); return false; }
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error(tr("此设备没有可用的录音编码器。", "No supported audio recorder is available."));
      const recorder = new MediaRecorder(stream, { mimeType }), chunks: Blob[] = [];
      active.current = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      let reportStart: ((ready: boolean) => void) | undefined;
      recorder.onerror = () => { reportStart?.(false); if (mounted.current) setError(tr("录音设备中断，请检查麦克风。", "Recording was interrupted. Check the microphone.")); stopRecording(); };
      recorder.onstop = async () => {
        reportStart?.(false);
        finalizing.current = true;
        clearTimeout(timer.current); recorder.stream.getTracks().forEach(track => track.stop()); active.current = null;
        stopPreview();
        if (mounted.current) { setRecording(false); setRecordingClipId(null); setBusy(true); }
        let grantId: string | undefined;
        try {
          if (!started) return;
          if (!chunks.length) throw new Error(tr("没有录到音频。", "No audio was captured."));
          const decoded = await engine.audioContext.decodeAudioData(await new Blob(chunks, { type: mimeType }).arrayBuffer());
          const samples = recordingSamples(decoded, remainingUs, !!settings.replaceId);
          if (!samples.length) throw new Error(tr("没有可保存的成片录音。", "No program audio was captured."));
          currentScene(scope);
          const grant = await dx().files.recording(scope.projectId, encodeDialogueWav(samples, decoded.sampleRate));
          grantId = grant.grantId;
          const audio = await importGrant(grant, scope);
          const clip: DialogueClip = { ...draft, id: settings.replaceId ?? newPrevisId(), clock: "source", audio, durationUs: settings.replaceId ? draft.durationUs : audio.durationUs };
          const { scene } = currentScene(scope);
          if (settings.replaceId && !scene.dialogue?.some(c => c.id === settings.replaceId && c.startUs === draft.startUs && c.durationUs === draft.durationUs))
            throw new Error(tr("对白已改变，录音素材已保留在项目中。", "The dialogue changed. The audio asset is retained in the project."));
          if (clip.objectId && !scene.objects.some(o => o.id === clip.objectId)) { delete clip.objectId; clip.spatial = false; }
          if (!await save(clip, scope)) {
            if (mounted.current) setUnsaved({ clip, scope });
            throw new Error(tr("音频已保存到项目，片段未添加，请重试。", "Audio is stored in the project; retry adding its clip."));
          }
          if (mounted.current) setNotice(tr("录音已保存到对象轨道。", "Recording saved to the object's track."));
        } catch (cause) { if (mounted.current) setError(String(cause)); }
        finally {
          if (grantId) await dx().files.discardRecording(grantId).catch(() => {});
          finalizing.current = false;
          if (mounted.current) setBusy(false);
          else engine.dispose();
        }
      };
      return await new Promise<boolean>(resolve => {
        const startTimer = setTimeout(() => {
          stopRecording();
          if (mounted.current) setError(tr("录音设备未能启动。", "The audio recorder did not start."));
          resolve(false);
        }, 5000);
        reportStart = ready => { clearTimeout(startTimer); resolve(ready); };
        recorder.onstart = () => {
          if (cancelled()) { reportStart!(false); stopRecording(); return; }
          started = true;
          setRecordingClipId(settings.replaceId ?? null); setRecording(true); setBusy(false); startPreview();
          timer.current = setTimeout(stopRecording, Math.min(600_000, remainingUs / 1000));
          reportStart!(true);
        };
        try { recorder.start(250); }
        catch (error) { clearTimeout(startTimer); throw error; }
      });
    } catch (cause) {
      stream?.getTracks().forEach(track => track.stop());
      if (active.current?.stream === stream && active.current?.state === "inactive") active.current = null;
      if (mounted.current) { setError(String(cause)); setBusy(false); }
      return false;
    } finally { pending.current = false; if (!active.current && mounted.current) setBusy(false); }
  };
  const audioHashes = JSON.stringify([...new Set((options.scene?.dialogue ?? []).flatMap(clip => clip.audio ? [clip.audio.hash] : []))].sort());
  useEffect(() => {
    let alive = true;
    const hashes = JSON.parse(audioHashes) as string[];
    setWaveforms(new Map(hashes.flatMap(hash => {
      const peaks = engine.peaks(hash);
      return peaks ? [[hash, peaks] as const] : [];
    })));
    // Derive old/imported clips' missing previews without editing their alignment or undo history.
    for (const hash of hashes) void engine.load(hash).then(() => {
      if (alive) setWaveforms(previous => new Map(previous).set(hash, engine.peaks(hash) ?? null));
    }).catch(cause => {
      if (alive) { setWaveforms(previous => new Map(previous).set(hash, null)); setError(String(cause)); }
    });
    return () => { alive = false; };
  }, [engine, options.scene?.sceneId, audioHashes]);
  useEffect(() => { if (recording && !options.playing) stopRecording(); }, [options.playing, recording]);
  useEffect(() => { engine.stop(); stopRecording(); }, [options.view.projectId, options.view.branchId, options.scene?.sceneId]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false; stopRecording();
      // Stop capture immediately; let onstop finish saving before closing its decoder.
      if (!active.current && !finalizing.current) engine.dispose();
    };
  }, [engine]);
  const retryRecording = async () => {
    if (!unsaved || busy) return;
    setBusy(true);
    try { if (await save(unsaved.clip, unsaved.scope)) { setUnsaved(null); setError(""); setNotice(tr("录音已保存到对象轨道。", "Recording saved to the object's track.")); } }
    catch (cause) { setError(String(cause)); }
    finally { if (mounted.current) setBusy(false); }
  };
  return { engine, waveforms, recording, recordingClipId, busy, error, notice, setError, importAudio, record, stopRecording, save, draftWriter,
    draftScope: `${options.view.projectId}:${options.view.branchId}:${options.nodeId}:${options.scene?.sceneId ?? ""}`, draftFork,
    unsaved: !!unsaved, retryRecording };
}
