import { useEffect, useRef, useState } from "react";
import { dx } from "../bridge";

/** Hold to speak, release to recognize. Only text commands reach the viewfinder. */
export function useCameraVoice(enabled: boolean, language: "zh" | "en", run: (text: string) => string) {
  const [phase, setPhase] = useState<"ready" | "opening" | "listening" | "reading">("ready");
  const [message, setMessage] = useState("");
  const current = useRef({enabled, language, run}); current.current = {enabled, language, run};
  type Capture = { id: string; end?: "apply" | "cancel"; recorder?: MediaRecorder; timer?: ReturnType<typeof setTimeout> };
  const active = useRef<Capture | null>(null);
  const end = (apply: boolean) => {
    const cap = active.current;
    if (!cap) return;
    if (!apply) {
      cap.end = "cancel";
      active.current = null;
      void dx().cameraVoice.cancel(cap.id).catch(() => {});
      setPhase("ready"); setMessage("");
    } else if (!cap.end) cap.end = "apply";
    clearTimeout(cap.timer);
    if (cap.recorder?.state === "recording") cap.recorder.stop();
  };
  useEffect(() => {
    if (!enabled) return;
    setMessage("");
    const cancel = () => end(false);
    const visibility = () => { if (document.hidden) cancel(); };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", visibility);
      cancel();
    };
  }, [enabled, language]);
  const start = async () => {
    if (!current.current.enabled || active.current) return;
    const zh = language === "zh", cap: Capture = {id: crypto.randomUUID()};
    active.current = cap;
    let stream: MediaStream | undefined;
    const stopTracks = () => stream?.getTracks().forEach(track => track.stop());
    const finish = () => { clearTimeout(cap.timer); if (active.current === cap) { active.current = null; setPhase("ready"); } };
    const fail = (err: unknown) => { if (active.current === cap && cap.end !== "cancel") setMessage(String(err instanceof Error ? err.message : err)); finish(); };
    setMessage(zh ? "正在打开麦克风…" : "Opening microphone…"); setPhase("opening");
    try {
      if (!await dx().files.microphone()) throw Error(zh ? "请在系统设置中允许导演台使用麦克风。" : "Allow DirectorX microphone access in system settings.");
      if (cap.end) { if (cap.end === "apply") setMessage(""); finish(); return; }
      stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if (cap.end) { stopTracks(); if (cap.end === "apply") setMessage(""); finish(); return; }
      const recorder = new MediaRecorder(stream);
      cap.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { stopTracks(); fail(new Error(zh ? "麦克风录音中断。" : "Microphone capture was interrupted.")); };
      recorder.onstop = async () => {
        stopTracks();
        if (active.current !== cap || cap.end !== "apply") { finish(); return; }
        setPhase("reading"); setMessage(zh ? "正在本机识别口令（首次使用会准备语音模型）…" : "Recognizing locally (preparing the speech model on first use)…");
        try {
          const bytes = await new Blob(chunks, {type:recorder.mimeType}).arrayBuffer();
          const audio = await new OfflineAudioContext(1,1,16000).decodeAudioData(bytes);
          if (audio.duration < .18) throw Error(zh ? "请按住空格说完口令，然后松开。" : "Hold Space until you finish speaking.");
          const length = Math.min(16 * 16000, audio.length);
          const mix = new Float32Array(length);
          for (let c=0;c<audio.numberOfChannels;c++) {
            const channel = audio.getChannelData(c);
            for (let i=0;i<length;i++) mix[i] = mix[i]! + channel[i]! / audio.numberOfChannels;
          }
          if (active.current !== cap) return;
          const text = (await dx().cameraVoice.recognize(cap.id, mix.buffer, language)).trim();
          if (active.current === cap && current.current.enabled)
            setMessage(text ? current.current.run(text) : (zh ? "没有听清，请再说一次。" : "No speech recognized. Try again."));
        } catch (err) { fail(err); } finally { finish(); }
      };
      recorder.start(); setPhase("listening"); setMessage(zh ? "正在听，松开后执行口令" : "Listening. Release to apply the command.");
      cap.timer = setTimeout(() => { if (active.current === cap) end(true); }, 15_000);
    } catch (err) { stopTracks(); fail(err); }
  };
  return { start, stop: () => end(true), cancel: () => end(false), talking: phase === "listening" || phase === "opening", busy: phase === "reading", message };
}
