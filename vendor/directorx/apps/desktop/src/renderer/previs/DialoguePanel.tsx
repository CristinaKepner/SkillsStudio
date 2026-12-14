import { useEffect, useRef, useState } from "react";
import { AudioLines, Mic, Square, Trash2, Upload, X } from "lucide-react";
import { newPrevisId, type DialogueClip, type SceneDocument, type PrevisOperation } from "@dx/previs";
import type { useDialogue } from "./use-dialogue";
import type { useWordAlignment } from "./use-word-alignment";
import { DialogueWords, type SelectedWord } from "./DialogueWords";
import { DialogueAutosave } from "./dialogue-autosave";
import "./dialogue.css";

function DialogueNumber(props: { value: number; min: number; max: number; step: number; disabled: boolean; label: string;
  onCommit(value: number): void; onInvalid(): void }) {
  const [text, setText] = useState(String(props.value));
  useEffect(() => setText(String(props.value)), [props.value]);
  const commit = () => {
    const value = Number(text);
    if (!text.trim() || !Number.isFinite(value) || value < props.min || value > props.max) { props.onInvalid(); return; }
    if (value !== props.value) props.onCommit(value);
  };
  return <input type="number" aria-label={props.label} min={props.min} max={props.max} step={props.step} value={text} disabled={props.disabled}
    onChange={event => setText(event.target.value)} onBlur={commit} onKeyDown={event => {
      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setText(String(props.value)); }
    }} />;
}

export function DialoguePanel(props: {
  scene: SceneDocument; clipId: string | null; objectId: string | null; clock: "source" | "program";
  timeUs: number; programUs: number; programDurationUs: number; language: string; playing: boolean;
  control: ReturnType<typeof useDialogue>; onClose(): void; onSelect(id: string | null): void;
  alignment: ReturnType<typeof useWordAlignment>; selectedWord: SelectedWord | null;
  onSelectWord(word: SelectedWord): void; onSeek(timeUs: number): void;
  onApply(ops: PrevisOperation[]): Promise<boolean>;
  onRecordStart(atUs: number): void; onRecordStop(): void; onPendingChange?(pending: boolean): void;
}) {
  const { control, scene } = props;
  const tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const selected = scene.dialogue?.find(clip => clip.id === props.clipId);
  const makeDraft = (): DialogueClip => selected ? structuredClone(selected) : {
    id: newPrevisId(), ...(props.objectId ? { objectId: props.objectId } : {}), text: "", clock: "source",
    startUs: Math.round(props.timeUs), durationUs: 3_000_000,
    gain: 1, muted: false, spatial: !!props.objectId, refDistance: 2, rolloff: .5,
  };
  const [autosave] = useState(() => new DialogueAutosave(makeDraft(), selected, control.draftWriter()));
  const [savedState, setSavedState] = useState(autosave.state), [message, setMessage] = useState("");
  const draft = savedState.draft;
  const existing = selected ?? (!props.clipId ? scene.dialogue?.find(clip => clip.id === draft.id) : undefined);
  const [mode, setMode] = useState<"dialogue" | "record">("dialogue");
  const [deviceId, setDeviceId] = useState(""), [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const textFile = useRef<HTMLInputElement>(null), alive = useRef(true), scope = useRef(control.draftScope), composing = useRef(false);
  const latest = useRef(props); latest.current = props;
  useEffect(() => {
    autosave.listen(setSavedState);
    return () => {
      autosave.listen(); props.onPendingChange?.(false);
      void autosave.flush().then(ok => { if (!ok) control.setError(tr("对白修改未保存，请重新打开对白重试。", "Dialogue changes were not saved. Reopen the dialogue and retry.")); });
    };
  }, [autosave]);
  useEffect(() => {
    const ownFork = control.draftFork.current?.from === scope.current && control.draftFork.current.to === control.draftScope;
    if (scope.current !== control.draftScope && !ownFork && !autosave.acknowledges(existing)) autosave.retarget(existing ?? makeDraft(), existing, control.draftWriter());
    else { autosave.setWriter(control.draftWriter()); autosave.receive(existing); }
    if (ownFork) control.draftFork.current = null;
    scope.current = control.draftScope;
  }, [control.draftScope, existing]);
  useEffect(() => { props.onPendingChange?.(savedState.pending); }, [savedState.pending, props.onPendingChange]);
  useEffect(() => { if (!props.clipId && scene.dialogue?.some(clip => clip.id === draft.id)) props.onSelect(draft.id); }, [props.clipId, scene.revision, draft.id]);
  useEffect(() => {
    alive.current = true;
    const refresh = () => { void navigator.mediaDevices?.enumerateDevices().then(items => {
      if (alive.current) setDevices(items.filter(item => item.kind === "audioinput" && item.deviceId));
    }).catch(() => {}); };
    refresh(); navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => { alive.current = false; navigator.mediaDevices?.removeEventListener("devicechange", refresh); };
  }, [control.recording]);
  const change = (patch: Partial<DialogueClip>, delay: number | null = 0) => { setMessage(""); autosave.change(patch, delay); };
  const locked = control.busy || control.recording || props.alignment.busy;
  const atProgramEnd = props.programDurationUs - props.timeUs <= Math.max(100_000, 1e6 / scene.exportSettings.fps);
  const persist = () => autosave.flush();
  const leave = async (next: () => void) => { if (await persist()) next(); };
  const invalidNumber = () => setMessage(tr("请输入范围内的有效数值。", "Enter a valid value within the allowed range."));
  const saveMessage = savedState.error.includes("dialogue-draft-conflict")
    ? tr("对白已在别处改变，已保留最新内容；请重新修改。", "The dialogue changed elsewhere. The latest version is kept; edit it again.")
    : savedState.error ? tr("修改尚未保存，请重试。", "Changes have not been saved. Retry.") : "";
  return <aside className="stage-properties stage-floating-panel stage-dialogue-panel" aria-label={tr("对白与录音", "Dialogue and recording")}>
    <header className="stage-floating-header"><span><AudioLines size={14} />{tr("对白与录音", "Dialogue and recording")}</span>
      <button type="button" disabled={control.recording || control.busy} onClick={() => void leave(props.onClose)} aria-label={tr("关闭对白编辑", "Close dialogue editor")}><X size={14} /></button></header>
    <form noValidate className="stage-floating-body stage-dialogue-form" onSubmit={event => { event.preventDefault(); void persist(); }}>
      <div className="stage-dialogue-tabs" role="tablist" aria-label={tr("对白工具", "Dialogue tools")}>
        <button type="button" role="tab" aria-selected={mode === "dialogue"} disabled={locked} onClick={() => void leave(() => setMode("dialogue"))}>{tr("对白", "Dialogue")}</button>
        <button type="button" role="tab" aria-selected={mode === "record"} disabled={locked} onClick={() => void leave(() => setMode("record"))}>{tr("成片录音", "Program recording")}</button>
      </div>
      <label>{tr("音频对象", "Audio object")}<select aria-label={tr("音频对象", "Audio object")} value={draft.objectId ?? ""} disabled={locked}
        onChange={event => change({ partnerId: undefined, objectId: event.target.value || undefined, spatial: !!event.target.value && draft.spatial })}>
        <option value="">{tr("旁白 · 不绑定对象", "Narration · no object")}</option>
        {scene.objects.filter(object => !["ground", "group"].includes(object.kind)).map(object => <option key={object.id} value={object.id}>{object.name}</option>)}
      </select></label>
      {draft.clock === "source" && scene.objects.some(o => o.id === draft.objectId && o.kind === "character") && <label>
        {tr("对白期间相向", "Face each other during dialogue")}
        <select value={draft.partnerId ?? ""} disabled={locked} onChange={e => change({ partnerId: e.target.value || undefined })}>
          <option value="">{tr("沿用角色朝向", "Use actor facing")}</option>
          {scene.objects.filter(o => o.kind === "character" && o.id !== draft.objectId).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select></label>}
      <label>{tr("对白文本", "Dialogue text")}<textarea aria-label={tr("对白文本", "Dialogue text")} rows={3} maxLength={8000}
        placeholder={tr("输入台词，或导入 TXT…", "Enter dialogue, or import TXT…")} value={draft.text} disabled={locked}
        onCompositionStart={() => { composing.current = true; autosave.change({}, null); }}
        onCompositionEnd={event => { composing.current = false; change({ text: event.currentTarget.value }, 450); }}
        onChange={event => change({ text: event.target.value }, composing.current ? null : 450)} onBlur={() => void persist()} /></label>
      <label className="stage-dialogue-check"><input type="checkbox" aria-label={tr("启用词级对齐与动作绑定", "Enable word alignment and action binding")}
        checked={!!draft.wordAlignmentEnabled} disabled={locked || props.alignment.busy}
        onChange={event => change({ wordAlignmentEnabled: event.target.checked })} />{tr("启用词级对齐与动作绑定", "Enable word alignment and action binding")}</label>
      {draft.wordAlignmentEnabled && existing && <DialogueWords clip={existing} scene={scene} language={props.language}
        timeUs={props.timeUs} disabled={locked || savedState.pending || props.playing} selectedWord={props.selectedWord} onSelectWord={props.onSelectWord}
        onSeek={props.onSeek} onApply={props.onApply} alignment={props.alignment} />}
      {draft.wordAlignmentEnabled && (!existing || savedState.pending) && <p>{tr("对白自动保存后即可编辑词语与动作绑定。", "Word and action editing becomes available after autosave.")}</p>}
      {mode === "dialogue" && <><div className="stage-dialogue-actions">
        <button type="button" disabled={locked} onClick={() => void leave(() => textFile.current?.click())}>{tr("导入文本", "Import text")}</button>
        <button type="button" disabled={locked} onClick={() => void (async () => {
          if (!await persist()) return;
          const importedFor = draft.id;
          const audio = await latest.current.control.importAudio();
          if (audio && alive.current && autosave.state.draft.id === importedFor) change({ audio, durationUs: audio.durationUs });
        })()}><Upload size={13} />{draft.audio ? tr("替换音频", "Replace audio") : tr("导入音频", "Import audio")}</button>
      </div>
      <input ref={textFile} type="file" accept=".txt,text/plain" hidden onChange={event => {
        const file = event.target.files?.[0]; event.target.value = "";
        if (!file) return;
        if (file.size > 32000) { setMessage(tr("文本最多 8000 字符。", "Text is limited to 8,000 characters.")); return; }
        const importedFor = draft.id;
        void file.text().then(text => {
          if (!alive.current || autosave.state.draft.id !== importedFor) return;
          if (text.length > 8000) setMessage(tr("文本最多 8000 字符，请拆分对白。", "Split dialogue into texts of 8,000 characters or less."));
          else change({ text: text.replace(/^\uFEFF/, "") });
        }).catch(cause => setMessage(String(cause)));
      }} />
      <details className="stage-dialogue-settings"><summary>{tr("时间与声音设置", "Timing and sound")}</summary><div>
      <div className="stage-dialogue-pair">
        <label>{tr("开始 / 秒", "Start / s")}<DialogueNumber label={tr("对白开始秒数", "Dialogue start seconds")} min={0} max={86400} step={.01} value={draft.startUs / 1e6} disabled={locked}
          onInvalid={invalidNumber} onCommit={value => change({ startUs: Math.round(value * 1e6) })} /></label>
        <label>{tr("时长 / 秒", "Duration / s")}<DialogueNumber label={tr("对白时长秒数", "Dialogue duration seconds")} min={.01} max={draft.audio ? (draft.audio.durationUs - draft.audio.offsetUs) / 1e6 : 86400}
          step={.01} value={draft.durationUs / 1e6} disabled={locked} onInvalid={invalidNumber} onCommit={value => change({ durationUs: Math.round(value * 1e6) })} /></label>
      </div>
      {draft.audio && <label>{tr("音频入点 / 秒", "Audio offset / s")}<DialogueNumber label={tr("音频入点秒数", "Audio offset seconds")} min={0} max={(draft.audio.durationUs - 1) / 1e6} step={.01}
        value={draft.audio.offsetUs / 1e6} disabled={locked} onInvalid={invalidNumber} onCommit={value => {
          const offsetUs = Math.max(0, Math.min(draft.audio!.durationUs - 1, Math.round(value * 1e6)));
          change({ audio: { ...draft.audio!, offsetUs }, durationUs: Math.min(draft.durationUs, draft.audio!.durationUs - offsetUs) });
        }} /></label>}
      <label>{tr("音量", "Volume")} · {Math.round(draft.gain * 100)}%<input type="range" min="0" max="2" step=".05" value={draft.gain}
        disabled={locked} onChange={event => change({ gain: Number(event.target.value) }, null)} onPointerUp={() => void persist()} onKeyUp={() => void persist()} onBlur={() => void persist()} /></label>
      <label className="stage-dialogue-check"><input type="checkbox" checked={draft.muted} disabled={locked} onChange={event => change({ muted: event.target.checked })} />{tr("静音", "Mute")}</label>
      <label className="stage-dialogue-check"><input type="checkbox" checked={draft.spatial} disabled={locked || !draft.objectId}
        onChange={event => change({ spatial: event.target.checked })} />{tr("空间音频 · 跟随对象", "Spatial audio · follows object")}</label>
      {draft.spatial && <><p>{tr("以预演机位聆听对象位置，建议戴耳机。", "Listen from the preview camera. Headphones recommended.")}</p>
        <div className="stage-dialogue-pair">
          <label>{tr("参考距离 / 米", "Reference distance / m")}<DialogueNumber label={tr("参考距离米数", "Reference distance metres")} min={.1} max={1000} step={.1} value={draft.refDistance} disabled={locked} onInvalid={invalidNumber} onCommit={value => change({ refDistance: value })} /></label>
          <label>{tr("距离衰减", "Distance rolloff")}<DialogueNumber label={tr("距离衰减", "Distance rolloff")} min={0} max={10} step={.1} value={draft.rolloff} disabled={locked} onInvalid={invalidNumber} onCommit={value => change({ rolloff: value })} /></label>
        </div></>}
      </div></details><div className="stage-dialogue-actions">
        {existing && <button type="button" disabled={locked} aria-label={tr("删除对白", "Delete dialogue")} onClick={async () => {
          if (!await persist()) return;
          if (await latest.current.onApply([{ op: "dialogue.delete", clipId: existing.id }])) latest.current.onSelect(null);
        }}><Trash2 size={13} /></button>}
        <button type="button" disabled={locked} onClick={() => void leave(() => props.onSelect(null))}>{tr("新增对白", "New dialogue")}</button>
      </div>
      </>}
      {mode === "record" && <>
      <label>{tr("录音输入", "Recording input")}<select value={deviceId} disabled={locked} onChange={event => setDeviceId(event.target.value)}>
        <option value="">{tr("系统默认麦克风", "System microphone")}</option>
        {devices.filter(device => device.deviceId !== "default").map((device, i) => <option key={device.deviceId} value={device.deviceId}>{device.label || tr("麦克风", "Microphone") + " " + (i + 1)}</option>)}
      </select></label>
      <p>{tr("从当前成片位置开始，边看画面边为上方对象录制新的一条。暂停播放会结束录音。", "Record a new take for the object above from the current program position. Pausing playback ends recording.")}</p>
      <button type="button" className="stage-dialogue-record" disabled={!control.recording && (locked || control.unsaved || !scene.cameras.length || atProgramEnd)}
        aria-pressed={control.recording} onClick={async () => {
          if (control.recording) { control.stopRecording(); props.onRecordStop(); }
          else {
            if (!await persist()) return;
            const current = latest.current;
            current.onRecordStop();
            void current.control.record({ ...autosave.state.draft, startUs: Math.round(current.timeUs), audio: undefined, clock: "source" },
              deviceId, () => current.onRecordStart(current.timeUs), current.onRecordStop);
          }
        }}>{control.recording ? <Square size={14} /> : <Mic size={14} />}{control.recording ? tr("结束录音", "Stop recording") : tr("开始成片录音", "Record with program preview")}</button>
      {!scene.cameras.length && <p>{tr("请先添加相机，再录制配音。", "Add a camera before recording.")}</p>}
      {!!scene.cameras.length && atProgramEnd && !control.recording && <p>{tr("已到成片结尾。请在时间线上点击要开始录音的位置。", "At the end of the video. Click the timeline where you want to start recording.")}</p>}
      {control.unsaved && <button type="button" disabled={locked} onClick={() => void control.retryRecording()}>{tr("重试添加录音片段", "Retry adding recorded take")}</button>}
      <label className="stage-dialogue-check"><input type="checkbox" checked={draft.spatial} disabled={locked || !draft.objectId}
        onChange={event => change({ spatial: event.target.checked })} />{tr("空间音频 · 跟随对象", "Spatial audio · follows object")}</label>
      <p>{tr("每条最长 10 分钟。戴耳机可避免画面配音被麦克风再次录入。", "Up to 10 minutes per take. Use headphones to avoid recording preview audio again.")}</p>
      </>}
      {savedState.error && savedState.pending && <button type="button" disabled={locked || savedState.saving} onClick={() => void persist()}>{tr("重试自动保存", "Retry autosave")}</button>}
      {(control.recording || control.busy || savedState.pending || saveMessage || message || control.error || control.notice) && <p role="status">{control.recording
        ? tr("正在录音…", "Recording…") : control.busy ? tr("正在准备或保存音频…", "Preparing or saving audio…") : control.error || saveMessage || message || (savedState.pending ? tr("正在自动保存…", "Autosaving…") : control.notice)}</p>}
    </form>
  </aside>;
}
