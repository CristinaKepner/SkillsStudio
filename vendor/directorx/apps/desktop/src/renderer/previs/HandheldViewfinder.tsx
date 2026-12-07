import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowLeft, Check, ChevronDown, ChevronRight, CircleDot, History, Mic, Minus, Move,
  Play, Plus, RectangleHorizontal, Save, Square, X,
} from "lucide-react";
import type { CameraFocus, SceneDocument } from "@dx/previs";
import { HandheldDialKeys } from "./handheld-dial-keys";
import { HANDHELD_SPEED_RANGES, type HandheldRigSettings, type HandheldStyle } from "./handheld-rig";
import type { useHandheldTake } from "./use-handheld-take";
import "./handheld-viewfinder.css";

type Panel = "style" | "speed" | "shake" | "height" | "aperture" | "focus" | "frame" | "subject";
type Tr = (zh: string, en: string) => string;
export interface HandheldViewfinderProps {
  session: ReturnType<typeof useHandheldTake>;
  scene: SceneDocument;
  timeUs: number;
  tr: Tr;
  rig: HandheldRigSettings;
  onRigChange(patch: Partial<HandheldRigSettings>): void;
  onExit(): void;
  aspect: number;
  onAspectChange(ratio: number): void;
  focusDistance?: number;
  focus: CameraFocus;
  onFocusChange(focus: CameraFocus): void;
  lensMm: number;
  onLensChange(mm: number): void;
  subjectId: string;
  onSubjectChange(id: string): void;
  talking: boolean;
  talkAvailable?: boolean;
  talkMessage?: string;
  onTalkStart(): void;
  onTalkEnd(): void;
  roaming: boolean;
  onRoam(): void;
}

const styles: ReadonlyArray<[HandheldStyle,string,string]> = [
  ["tripod","三脚架","Tripod"], ["gimbal","云台","Gimbal"], ["steadicam","稳定器","Steadicam"],
  ["handheld","肩扛","Shoulder"], ["run","跑拍","Running"], ["drone","航拍","Drone"], ["fpv","穿越机","FPV"],
];
const speeds = [.3,.5,.8,1,1.2,1.5,1.65,2.2,2.5,3,3.2,4,4.5,5.5,6,9,12,14,18,24,25,35];
const lowHeights = [0,.05,.1,.15,.25,.35,.45,.6,.75,.9,1.05,1.2,1.45,1.65,1.85,2.2,2.5,3];
const apertures = [1,1.4,2,2.8,4,5.6,8,11,16,22];
const lenses = [28,35,50,85,135];
const ratios: ReadonlyArray<[string,number]> = [["16:9",16/9],["9:16",9/16],["4:3",4/3],["1:1",1],["2.39:1",2.39]];
const panelNames: Record<Panel,[string,string]> = {
  style:["拍法","Camera style"], speed:["移动速度","Move speed"], shake:["镜头晃动","Camera shake"],
  height:["镜头高度","Camera height"], aperture:["光圈","Aperture"], focus:["对焦","Focus"],
  frame:["画幅与构图","Framing"], subject:["跟拍对象","Follow subject"],
};
function step(values: readonly number[], current: number, direction: number) {
  return direction > 0 ? values.find(v => v > current + .0001) ?? values.at(-1)!
    : values.findLast(v => v < current - .0001) ?? values[0]!;
}
// Use fine steps near the ground, then scale the step to the shot's altitude.
function stepHeight(current: number, direction: number) {
  if (current < 3 || (current === 3 && direction < 0)) return step(lowHeights, current, direction);
  const magnitude = Math.pow(10, Math.floor(Math.log10(current)));
  const stride = Math.max(.25, (direction < 0 && current === magnitude ? magnitude / 10 : magnitude) / 20);
  const next = (direction > 0 ? Math.floor(current / stride) + 1 : Math.ceil(current / stride) - 1) * stride;
  return Number.isFinite(next) ? next : current;
}

function DialStepButton({keys, dial, direction, label}: {
  keys: HandheldDialKeys; dial: "shake" | "speed" | "height"; direction: -1 | 1; label: string;
}) {
  const held = useRef<number | null>(null);
  const release = () => {
    if (held.current !== null) keys.release(held.current);
    held.current = null;
  };
  useEffect(() => release, [keys, dial, direction]);
  return <button type="button" aria-label={label} style={{touchAction:"none"}}
    onPointerDown={event => {
      if (event.button !== 0) return;
      // A second press can arrive after a window switch swallowed the first pointer's release.
      if (held.current !== null && event.currentTarget.hasPointerCapture(held.current) && held.current !== event.pointerId) return;
      release();
      event.currentTarget.setPointerCapture(event.pointerId);
      held.current = event.pointerId;
      keys.pressPointer(event.pointerId, dial, direction);
    }}
    onPointerUp={e => { if (e.pointerId === held.current) release(); }}
    onLostPointerCapture={e => { if (e.pointerId === held.current) release(); }}
    onPointerCancel={e => { if (e.pointerId === held.current) release(); }}
    onContextMenu={e => e.preventDefault()}
    onClick={event => { if (event.detail === 0) keys.tap(dial, direction); }}>
    {direction < 0 ? <Minus size={15}/> : <Plus size={15}/>}
  </button>;
}

function HeightControl({height, change, dialKeys, tr}: {
  height: number; change(height: number): void; dialKeys: HandheldDialKeys; tr: Tr;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [sliderEnd, setSliderEnd] = useState(() => Math.max(6, Number.isFinite(height * 2) ? height * 2 : height));
  const sliderMax = Math.max(sliderEnd, height);
  const extendSlider = () => {
    if (height >= sliderEnd) setSliderEnd(Number.isFinite(height * 2) ? height * 2 : height);
  };
  return <>
    <label>{tr("离地高度（米）", "Camera height (m)")}
      <input type="number" min={0} step="any" value={draft ?? height}
        onChange={e => setDraft(e.currentTarget.value)}
        onBlur={e => {
          const meters = e.currentTarget.valueAsNumber;
          if (draft !== null && Number.isFinite(meters)) change(Math.max(0, meters));
          setDraft(null);
        }}
        onKeyDown={e => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") e.currentTarget.value = String(height);
          e.currentTarget.closest(".stage-view-frame")?.querySelector("canvas")?.focus({preventScroll:true});
        }}/>
    </label>
    <div className="vf-adjust">
      <DialStepButton keys={dialKeys} dial="height" direction={-1} label={tr("降低镜头","Lower camera")}/>
      <input type="range" aria-label={tr("拖动调整高度","Drag to change height")} min={0} max={sliderMax} step={0.01}
        value={height} onChange={e => change(e.currentTarget.valueAsNumber)}
        onPointerUp={extendSlider} onKeyUp={extendSlider} onBlur={extendSlider}/>
      <DialStepButton keys={dialKeys} dial="height" direction={1} label={tr("升高镜头","Raise camera")}/>
    </div>
  </>;
}

function clock(us: number) {
  const tenths = Math.max(0, Math.floor(us / 100_000));
  return Math.floor(tenths / 600).toString().padStart(2,"0") + ":" +
    Math.floor(tenths / 10 % 60).toString().padStart(2,"0") + "." + tenths % 10;
}
const Key = ({ children }: {children: ReactNode}) => <kbd aria-hidden="true">{children}</kbd>;

export function HandheldViewfinder(props: HandheldViewfinderProps) {
  const {session:s, scene, timeUs, tr, rig, focus, lensMm, aspect} = props;
  const [panel,setPanel] = useState<Panel | null>(null);
  const [grid,setGrid] = useState(false);
  const heldTalk = useRef(false);
  const dialing = useRef<{key:Panel; id:number; y:number; steps:number} | null>(null);
  const skipClick = useRef<Panel | null>(null);
  const wheel = useRef({key:"",distance:0,time:0});
  const hud = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const recording = s.mode === "record", reviewing = s.mode === "review", editable = !reviewing && !s.busy;
  const subjects = scene.objects.filter(o => o.kind !== "group" && o.visible !== false);
  const styleIndex = styles.findIndex(([name]) => name === rig.style);
  const style = styles[styleIndex] ?? styles[1]!;
  const ratioName = ratios.find(([,r]) => Math.abs(r-aspect) < .003)?.[0] ?? (Number(aspect.toFixed(2)) + ":1");
  const follow = !!rig.follow && subjects.some(o => o.id === props.subjectId);
  const currentStop = focus.fStop;
  const focusName = focus.mode === "center" ? tr("自动","Auto") : focus.mode === "off" ? tr("全清晰","Deep")
    : focus.mode === "subject" ? tr("主体","Subject") : tr("手动","Manual");
  const distance = focus.mode === "distance" ? focus.distanceM : props.focusDistance;
  const setStop = (fStop:number) => props.onFocusChange({...focus, mode:focus.mode === "off" ? "center" : focus.mode, fStop});
  const speedRange = HANDHELD_SPEED_RANGES[rig.style];
  const changeStyle = (style:HandheldStyle) => props.onRigChange({style});
  const adjust = (key:Panel, direction:number) => {
    if (!editable) return;
    switch (key) {
      case "style": changeStyle(styles[(styleIndex + direction + styles.length) % styles.length]![0]); break;
      case "speed": props.onRigChange({speed:Math.max(speedRange[0],Math.min(speedRange[1],step(speeds,rig.speed,direction)))}); break;
      case "height": props.onRigChange({height:stepHeight(rig.height,direction)}); break;
      case "shake": props.onRigChange({shake:Math.max(0,Math.min(1,Math.round((rig.shake + direction * .1) * 100)/100))}); break;
      case "aperture": setStop(step(apertures,currentStop,direction)); break;
    }
  };
  const latestAdjust = useRef(adjust);
  latestAdjust.current = adjust;
  const [dialKeys] = useState(() => new HandheldDialKeys((dial, direction) => latestAdjust.current(dial, direction)));
  useEffect(() => { if (!editable) dialKeys.clear(); }, [editable, dialKeys]);
  function chooseSubject(id:string) {
    props.onSubjectChange(id);
    props.onRigChange({follow:true});
  }
  function toggleFollow() {
    if (!editable || !subjects.length) return;
    if (follow) { props.onRigChange({follow:false}); setPanel(null); return; }
    const subject = subjects.find(o=>o.id===props.subjectId) ?? subjects.find(o=>o.kind==="character") ?? subjects[0]!;
    chooseSubject(subject.id);
    setPanel(subjects.length > 1 ? "subject" : null);
  }
  function toggleRecord() {
    if (s.busy) return;
    if (s.mode === "idle") s.record(false);
    else s.stop();
    setPanel(null);
  }
  function pressTalk() {
    if (heldTalk.current || props.talkAvailable === false || reviewing) return;
    heldTalk.current = true;
    props.onTalkStart();
  }
  function releaseTalk() {
    if (!heldTalk.current) return;
    heldTalk.current = false; props.onTalkEnd();
  }
  const keyboard = useRef((event:KeyboardEvent) => {});
  keyboard.current = e => {
    const target = e.target instanceof Element ? e.target : null;
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (target?.closest("input,select,textarea,[contenteditable=true],[role=textbox]")) return;
    if (target?.closest('[role=dialog],dialog') && !hud.current?.contains(target)) return;
    if (e.code === "Tab" && target?.closest("button")) return; // Keep native keyboard access to each control.
    if (editable && dialKeys.press(e.code, e.repeat)) {
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    const styleNumber = /^(?:Digit|Numpad)([1-7])$/.exec(e.code);
    // Sprint is a movement modifier; it must not disable the shooting dials or style keys.
    if (e.shiftKey && !styleNumber) return;
    let action: (()=>void) | undefined;
    switch (e.code) {
      case "Escape": action = () => panel ? setPanel(null) : props.roaming ? props.onRoam() : props.onExit(); break;
      case "KeyR": action = toggleRecord; break;
      case "KeyV": action = toggleFollow; break;
      case "KeyH": action = () => { if (editable) {setPanel(null);props.onRoam();} }; break;
      case "KeyJ": action = () => {if (s.mode === "idle" && s.nextNodeUs != null) s.nextNode();}; break;
      case "KeyB": action = () => {if (!s.busy && s.mode === "idle" && s.recentSeconds >= 3) void s.saveRecent();}; break;
      case "Space":
        if (target?.closest("button") && !target.closest("[data-vf-talk]")) return;
        action = pressTalk; break;
      default: {
        if (styleNumber) action = () => {if(editable) {changeStyle(styles[Number(styleNumber[1])-1]![0]);setPanel(null);}};
      }
    }
    if (!action) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) action();
  };
  const endTalk = useRef(releaseTalk);
  endTalk.current = releaseTalk;
  useEffect(() => {
    const down = (e:KeyboardEvent) => keyboard.current(e);
    const up = (e:KeyboardEvent) => {
      dialKeys.release(e.code);
      if (e.code === "Space" && heldTalk.current) { e.preventDefault(); e.stopImmediatePropagation(); endTalk.current(); }
    };
    const end = () => {dialKeys.clear(); endTalk.current();};
    const focus = (e:FocusEvent) => {
      if (e.target instanceof Element && e.target.closest("input,select,textarea,[contenteditable=true],[role=textbox]"))
        dialKeys.clear();
    };
    const hidden = () => { if (document.hidden) end(); };
    window.addEventListener("keydown",down,true);
    window.addEventListener("keyup",up,true);
    window.addEventListener("blur",end);
    window.addEventListener("focusin",focus);
    document.addEventListener("visibilitychange",hidden);
    return () => {
      end(); window.removeEventListener("keydown",down,true);window.removeEventListener("keyup",up,true);
      window.removeEventListener("blur",end);window.removeEventListener("focusin",focus);document.removeEventListener("visibilitychange",hidden);
    };
  },[dialKeys]);
  useEffect(() => {
    if (!panel) return;
    const outside = (event:PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".vf-popover,[data-vf-panel]")) setPanel(null);
    };
    window.addEventListener("pointerdown",outside,true);
    return () => window.removeEventListener("pointerdown",outside,true);
  },[panel]);
  const panelButton = (key:Panel) => ({
    "data-vf-panel":key, "aria-controls":panel === key ? panelId : undefined, "aria-expanded":panel===key,
    onClick:() => {
      if (skipClick.current === key) {skipClick.current=null;return;}
      setPanel(panel === key ? null : key);
    },
  });
  const dial = (key:Panel, label:string, value:string, shortcut:string[], progress:number) => (
    <div className="vf-dial-wrap">
      <button type="button" className="vf-dial" {...panelButton(key)} disabled={!editable || key==="speed" && speedRange[1]===0}
        aria-label={tr(...panelNames[key])} title={tr(...panelNames[key])}
        aria-keyshortcuts={shortcut.join(" ") || undefined}
        onPointerDown={e => {
          if(e.button!==0) return;
          skipClick.current=null; dialing.current={key,id:e.pointerId,y:e.clientY,steps:0};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          const d=dialing.current;
          if(!d || d.id!==e.pointerId || d.key!==key) return;
          const steps=Math.trunc((d.y-e.clientY)/12);
          if(steps===d.steps) return;
          const direction=Math.sign(steps-d.steps);
          d.steps=steps;skipClick.current=key;setPanel(null);adjust(key,direction);
        }}
        onLostPointerCapture={()=>{dialing.current=null;}}
        onWheel={e => {
          e.stopPropagation();
          const now=performance.now();
          if(wheel.current.key!==key || now-wheel.current.time>220) wheel.current={key,distance:0,time:now};
          wheel.current.time=now;
          wheel.current.distance+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?160:1);
          if(Math.abs(wheel.current.distance)>=32) {adjust(key,wheel.current.distance<0?1:-1);wheel.current.distance=0;}
        }}
        style={{"--vf-level":Math.max(0,Math.min(1,progress))} as CSSProperties}>
        <strong>{value}</strong><span>{label}</span>
      </button>
      {shortcut.length>0 && <div className="vf-keys">{shortcut.map(k=><Key key={k}>{k}</Key>)}</div>}
    </div>
  );
  const saveRecent = () => void s.saveRecent();
  const range = (key:"speed" | "shake", min:number,max:number,stepSize:number,unit:string) => (
    <div className="vf-adjust">
      <DialStepButton keys={dialKeys} dial={key} direction={-1} label={tr("减小","Decrease")}/>
      <input type="range" aria-label={tr(...panelNames[key])} min={min} max={max} step={stepSize} value={rig[key]}
        onChange={e=>props.onRigChange({[key]:e.target.valueAsNumber})}/>
      <DialStepButton keys={dialKeys} dial={key} direction={1} label={tr("增大","Increase")}/>
      <output>{key === "shake" ? Math.round(rig.shake*100) : rig[key]} {unit}</output>
    </div>
  );
  const setFocusMode = (mode:CameraFocus["mode"]) => {
    if (mode === "subject") props.onFocusChange({...focus,mode,subjectId:subjects.find(o=>o.id===props.subjectId)?.id ?? subjects[0]?.id});
    else {const {subjectId:_,...base}=focus; props.onFocusChange({...base, mode, distanceM:mode==="distance" ? distance ?? base.distanceM : base.distanceM});}
  };
  const takeExists = !!s.take;
  const switchRoam = () => {setPanel(null);props.onRoam();};
  return <div className="stage-handheld-viewfinder" data-testid="stage-handheld-viewfinder" ref={hud}
    role="region" aria-label={tr("手持取景器","Handheld viewfinder")} style={{"--vf-ratio":aspect} as CSSProperties}
    onMouseDownCapture={e=>{
      // A mouse-operated dial should not blur the canvas and release held movement keys.
      if (document.activeElement?.tagName === "CANVAS" && e.target instanceof Element && e.target.closest("button"))
        e.preventDefault();
    }}
    onClickCapture={e=>{
      if (!e.detail || !(e.target instanceof Element) || !e.target.closest("button")) return;
      // A pointer choice hands framing back to the camera; keyboard-activated buttons keep their focus.
      const canvas=hud.current?.closest(".stage-view-frame")?.querySelector("canvas");
      requestAnimationFrame(()=>{if(hud.current) canvas?.focus({preventScroll:true});});
    }}>
    <div className={'vf-framelines'+(grid?" vf-grid":"")} aria-hidden="true"><i/><i/><i/><i/></div>
    <div className="vf-top-left vf-cluster">
      <button className="vf-pill" type="button" title={tr("回到场景 (Esc)","Return to scene (Esc)")} onClick={props.onExit}>
        <ArrowLeft size={16}/>{tr("回到场景","Back to scene")}
      </button>
      {!props.roaming && <button className="vf-pill vf-style-summary" type="button" disabled={!editable} {...panelButton("style")}>
        <CircleDot size={13}/>{tr(style[1],style[2])} · {lensMm} mm
      </button>}
    </div>

    {!props.roaming && <div className="vf-talk-wrap">
      <button type="button" data-vf-talk="" className="vf-pill vf-talk" aria-pressed={props.talking}
        disabled={reviewing || props.talkAvailable === false && !props.talking}
        aria-label={tr("按住说摄影口令","Hold to speak a camera command")}
        title={tr("按住空格或此按钮说摄影口令，例如“换成云台”。","Hold Space or this button and say a camera command, such as “switch to gimbal”.")}
        onPointerDown={e=>{if(e.button===0){e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);pressTalk();}}}
        onPointerUp={releaseTalk} onLostPointerCapture={releaseTalk} onPointerCancel={releaseTalk}
        onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();pressTalk();}}}
        onKeyUp={e=>{if(e.key==="Enter"){e.preventDefault();releaseTalk();}}}>
        <Mic size={15}/>{props.talking ? tr("松开结束","Release to finish") : <><Key>{tr("空格","Space")}</Key>{tr("说口令","Speak")}</>}
      </button>
      {props.talkMessage && <output className="vf-feedback" role="status">{props.talkMessage}</output>}
    </div>}

    {!props.roaming && <div className="vf-top-right">
      <button type="button" className="vf-pill" {...panelButton("frame")} title={tr(...panelNames.frame)}>
        <RectangleHorizontal size={16}/>{ratioName}<ChevronDown size={12}/>
      </button>
      <button type="button" className="vf-pill vf-focus" disabled={!editable} {...panelButton("focus")} aria-label={tr("调整对焦","Adjust focus")}
        title={tr("点击画面上的人物或道具对焦，点击这里更改对焦方式。","Click a person or prop in the frame to focus, or open focus settings here.")}>
        <span>{tr("焦点","Focus")}{focus.mode !== "off" && distance !== undefined ? " "+distance.toFixed(1)+" m" : ""}</span>
        <span>f/{currentStop}</span><b>{focusName}</b>
      </button>
    </div>}

    {!props.roaming && <div className="vf-rail">
      {dial("style",tr("拍法","Style"),tr(style[1],style[2]),["Tab"],(styleIndex+1)/styles.length)}
      {dial("speed",tr("速度","Speed"),String(rig.speed),["Z","X"],speedRange[1] ? rig.speed / speedRange[1] : 0)}
      {dial("shake",tr("晃动","Shake"),rig.shake===0 ? tr("稳","Still") : Math.round(rig.shake*100)+"%",["G","T"],rig.shake)}
      {dial("height",tr("高度","Height"),rig.height === 0 ? tr("贴地","Ground") : rig.height+" m",["Q","E"],rig.height / (rig.height + 1.65))}
      {dial("aperture",tr("光圈","Iris"),"f/"+currentStop,["[","]"],1-apertures.indexOf(currentStop)/(apertures.length-1))}
    </div>}

    {!props.roaming && <div className="vf-bottom">
      <div className="vf-lenses" role="group" aria-label={tr("镜头焦距","Lens focal length")}>
        {lenses.map(mm=><button type="button" key={mm} aria-label={mm+" mm"} aria-pressed={lensMm===mm}
          disabled={!editable} onClick={()=>props.onLensChange(mm)}>{mm}{mm===lensMm && <small> mm</small>}</button>)}
      </div>
      <div className="vf-record-row">
        <button type="button" className="vf-record" data-testid="vf-record" aria-keyshortcuts="R" disabled={s.busy || !s.available}
          aria-label={reviewing ? tr("停止回看","Stop review") : recording ? tr("停止录制","Stop recording") : tr("开始录制","Start recording")}
          title={tr("按 R 开始或停止","Press R to start or stop")} onClick={toggleRecord}>
          {recording || reviewing ? <Square size={16} fill="currentColor"/> : <span/>}
        </button>
        <output className="vf-time" aria-live="off"><Key>R</Key> {recording ? tr("录制中","Recording") : reviewing ? tr("回看","Review") : tr("当前时间","Time")} · {clock(timeUs)}</output>
      </div>
      <div className="vf-take-controls">
        {takeExists && <>
          <button type="button" className="vf-pill" disabled={s.busy || recording} onClick={()=>reviewing ? s.stop() : s.review()}>
            {reviewing ? <Square size={13}/> : <Play size={13}/>} {reviewing ? tr("停止回看","Stop review") : tr("回看刚拍","Review take")}
          </button>
          <button type="button" className="vf-pill" disabled={s.busy || s.mode!=="idle"} onClick={()=>void s.save()}><Save size={14}/>{tr("保存镜头","Save take")}</button>
        </>}
        <button type="button" className="vf-pill" disabled={s.busy || s.mode!=="idle" || s.recentSeconds<3}
          title={tr("存下最近的取景，最少 3 秒，最多 60 秒。","Keep the last 3–60 seconds in the viewfinder.")} onClick={saveRecent}>
          <History size={14}/>{tr("存下刚才","Save recent")}<Key>B</Key>
        </button>
        {s.nextNodeUs!=null && <button className="vf-pill vf-next" type="button" disabled={s.mode!=="idle"}
          title={tr("跳到下一个时间标记或镜头","Jump to the next timeline marker or shot")} onClick={s.nextNode}>
          {tr("下一节点","Next cue")}<Key>J</Key><ChevronRight size={12}/>
        </button>}
      </div>
      <div className="vf-mode-row">
        <div className="vf-switch" role="group" aria-label={tr("取景模式","Shooting mode")}>
          <button type="button" onClick={props.onExit}>{tr("场景","World")}</button>
          <button type="button" aria-pressed={!follow} disabled={!editable} onClick={()=>{props.onRigChange({follow:false});setPanel(null);}}>{tr("手持","Handheld")}</button>
          <button type="button" aria-pressed={follow} disabled={!editable || !subjects.length}
            onClick={()=>follow ? setPanel(panel==="subject"?null:"subject") : toggleFollow()} title={tr("选择跟拍对象 (V)","Choose a subject to follow (V)")}>
            {tr("跟拍","Follow")}{follow && <ChevronDown size={11}/>}
          </button>
        </div>
        <button type="button" className="vf-pill vf-roam" disabled={!editable} onClick={switchRoam}><Move size={14}/>{tr("漫游","Roam")}<Key>H</Key></button>
      </div>
      <div className="vf-hint">{tr("右键转镜头 · WASD 移动 · Shift 加速 · V 切换跟拍","Right-drag to look · WASD move · Shift sprint · V follow")}</div>
    </div>}
    {props.roaming && <button type="button" className="vf-pill vf-leave-roam" onClick={switchRoam}>
      {recording && <i/>}{tr("退出漫游","Leave roam")}<Key>H</Key>
    </button>}

    {panel && !props.roaming && <div id={panelId} className={'vf-popover vf-pop-'+panel} role="group" aria-label={tr(...panelNames[panel])}>
      <div className="vf-pop-title"><strong>{tr(...panelNames[panel])}</strong>
        <button type="button" aria-label={tr("关闭面板","Close panel")} onClick={()=>setPanel(null)}><X size={14}/></button>
      </div>
      {panel==="style" && <div className="vf-list">{styles.map(([name,zh,en],i)=><button type="button" key={name}
        aria-pressed={rig.style===name} onClick={()=>{changeStyle(name);setPanel(null);}}>
        <span>{tr(zh,en)}</span>{rig.style===name ? <Check size={14}/> : <Key>{i+1}</Key>}
      </button>)}</div>}
      {panel==="speed" && range("speed",speedRange[0],speedRange[1],.05,"m/s")}
      {panel==="height" && <HeightControl height={rig.height} change={height=>props.onRigChange({height})} dialKeys={dialKeys} tr={tr}/>}
      {panel==="shake" && range("shake",0,1,.01,"%")}
      {panel==="aperture" && <div className="vf-choices">{apertures.map(n=><button key={n} type="button" aria-pressed={n===currentStop}
        onClick={()=>setStop(n)}>f/{n}</button>)}</div>}
      {panel==="subject" && <label>{tr("选择跟拍的人或物","Choose a person or object")}
        <select value={props.subjectId} onChange={e=>chooseSubject(e.target.value)}>
          {subjects.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>}
      {panel==="focus" && <>
        <label>{tr("对焦方式","Focus mode")}
          <select value={focus.mode} onChange={e=>setFocusMode(e.target.value as CameraFocus["mode"])}>
            <option value="center">{tr("画面中心自动对焦","Center autofocus")}</option>
            <option value="distance">{tr("手动设定距离","Manual distance")}</option>
            {!!subjects.length && <option value="subject">{tr("跟随主体对焦","Focus on a subject")}</option>}
            <option value="off">{tr("全清晰","Deep focus")}</option>
          </select>
        </label>
        {focus.mode==="distance" && <label>{tr("焦点距离（米）","Focus distance (m)")}
          <input type="number" min={.05} max={100000} step={.1} defaultValue={focus.distanceM} key={focus.mode+"-"+focus.subjectId}
            onBlur={e=>{const n=e.currentTarget.valueAsNumber; if (Number.isFinite(n) && n>=.05 && n<=100000) props.onFocusChange({...focus,distanceM:n});
              else e.currentTarget.value=String(focus.distanceM);}} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}/>
        </label>}
        {focus.mode==="subject" && <label>{tr("对焦主体","Focus subject")}
          <select value={focus.subjectId ?? ""} onChange={e=>props.onFocusChange({...focus,subjectId:e.target.value})}>
            {subjects.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>}
      </>}
      {panel==="frame" && <>
        <label>{tr("场次画幅（预演与导出）","Scene aspect ratio (preview and export)")}
          <select value={ratioName} disabled={s.mode!=="idle" || s.busy}
            onChange={e=>{const r=ratios.find(([name])=>name===e.target.value);if(r)props.onAspectChange(r[1]);}}>
            {!ratios.some(([name])=>name===ratioName) && <option>{ratioName}</option>}
            {ratios.map(([name])=><option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="vf-checkbox"><input type="checkbox" checked={grid} onChange={e=>setGrid(e.target.checked)}/>
          {tr("显示九宫格","Show grid")}</label>
      </>}
    </div>}
  </div>;
}
