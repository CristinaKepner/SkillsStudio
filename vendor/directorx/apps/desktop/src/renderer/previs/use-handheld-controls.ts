import { useCallback, useRef, useState } from "react";
import type { CameraFocus, PrevisOperation, SceneDocument } from "@dx/previs";
import { handheldRigPreset, HANDHELD_SPEED_RANGES, type HandheldRigSettings } from "./handheld-rig";
import { cameraVoiceCommand } from "./camera-commands";
import { useCameraVoice } from "./use-camera-voice";

type Options = {
  active: boolean; recording: boolean; reviewing: boolean; scene?: SceneDocument; language: "en" | "zh";
  apply(ops: PrevisOperation[]): Promise<boolean>;
  notice(message: string): void;
};
export function useHandheldControls({active, recording, reviewing, scene, language, apply, notice}: Options) {
  const [rig, setRig] = useState<HandheldRigSettings>(() => ({ ...handheldRigPreset("gimbal"), heightRevision: 0 }));
  const [lensMm,setLens] = useState(28);
  const [focus,setFocus] = useState<CameraFocus>({mode:"center",distanceM:3,fStop:2.8});
  const [focusDistance,setFocusDistance] = useState<number>();
  const [subjectId,setSubject] = useState("");
  const [roaming,setRoaming] = useState(false);
  const [formatMessage,setFormatMessage] = useState("");
  const changingFormat = useRef(false);
  const tr = (zh:string,en:string) => language === "zh" ? zh : en;
  const subject = scene?.objects.find(o => o.id === subjectId && o.kind !== "group");
  const aspect = scene ? scene.exportSettings.width / scene.exportSettings.height : 16/9;
  const changeRig = (patch: Partial<HandheldRigSettings>) => setRig(old => {
    const next = patch.style && patch.style !== old.style
      ? { ...old, ...handheldRigPreset(patch.style), height:old.height, follow:old.follow, ...patch }
      : { ...old, ...patch };
    const [lo,hi] = HANDHELD_SPEED_RANGES[next.style];
    next.speed = Math.min(hi, Math.max(lo, next.speed));
    if (patch.height !== undefined) {
      next.height = Number.isFinite(patch.height) ? Math.max(0, patch.height) : old.height;
      next.heightRevision = (old.heightRevision ?? 0) + 1;
    }
    return next;
  });
  // Out-of-date readings must not undo a new dial or keyboard adjustment.
  const onFlightHeight = useCallback((height: number, revision: number) => {
    setRig(old => (old.heightRevision ?? 0) === revision && old.height !== height ? { ...old, height } : old);
  }, []);
  const changeAspect = async (ratio:number) => {
    if (!scene || recording || reviewing || changingFormat.current || Math.abs(ratio - aspect)<.002) return false;
    const long = Math.max(scene.exportSettings.width,scene.exportSettings.height);
    const even = (n:number) => Math.min(3840, Math.max(16, 2*Math.round(n/2)));
    const width = even(ratio >= 1 ? long : long*ratio), height = even(ratio >= 1 ? long/ratio : long);
    changingFormat.current = true;
    try {
      const changed = await apply([{op:"exportSettings.set",settings:{...scene.exportSettings,width,height}}]);
      setFormatMessage(changed ? "" : tr("画幅未能保存，请重试。","The frame size could not be saved. Try again."));
      return changed;
    } catch (err) { setFormatMessage(String(err)); return false; }
    finally { changingFormat.current = false; }
  };
  const voice = useCameraVoice(active && !reviewing,language,raw => {
    const command = cameraVoiceCommand(raw);
    if (!command) return tr(`未识别摄影口令「${raw}」`,`Unknown camera command “${raw}”`);
    switch (command.kind) {
      case "style": changeRig({style:command.style}); break;
      case "lens":
        setLens(command.value);
        return tr(`镜头已切换为 ${command.value} mm`,`Lens set to ${command.value} mm`);
      case "height": changeRig({height:command.value}); break;
      case "shakeStep": changeRig({shake:Math.min(1,Math.max(0,rig.shake + command.value*.15))}); break;
      case "speedStep": changeRig({speed:Math.round((rig.speed + command.value*.5)*10)/10}); break;
      case "focus": setFocus({...focus, mode:command.automatic ? "center" : "distance", distanceM:focusDistance ?? focus.distanceM, subjectId:undefined}); break;
      case "aspect":
        if (recording) return tr("停止录制后可以更改场次画幅。","Stop recording before changing the scene format.");
        void changeAspect(command.value); break;
      case "follow": {
        if (!command.name) { changeRig({follow:false}); break; }
        const name = command.name.trim().toLowerCase();
        const objects = scene?.objects.filter(o => o.kind !== "group") ?? [];
        const actor = objects.find(o => o.name.toLowerCase() === name) ?? objects.find(o => o.name.toLowerCase().includes(name));
        if (!actor) return tr(`没有找到「${command.name}」`,`Could not find “${command.name}”`);
        setSubject(actor.id); changeRig({follow:true}); break;
      }
    }
    return tr(`摄影口令 · ${raw}`,`Camera command · ${raw}`);
  });
  return {rig,lensMm,focus,aspect,focusDistance,subjectId:subject?.id ?? "",roaming,setRoaming,
    onRigChange:changeRig,onFlightHeight,onLensChange:setLens,onFocusChange:setFocus,onSubjectChange:setSubject,
    onAspectChange:changeAspect,onRoam:() => setRoaming(v=>!v),setFocusDistance,
    onTalkStart:voice.start,onTalkEnd:voice.stop,cancelTalk:voice.cancel,talking:voice.talking,talkAvailable:!voice.busy && !reviewing,
    talkMessage:formatMessage || voice.message,
    prepare: () => { setRoaming(false);setFormatMessage("");notice(""); },
  };
}
