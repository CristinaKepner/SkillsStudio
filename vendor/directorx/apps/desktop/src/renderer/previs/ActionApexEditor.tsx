import { useEffect, useRef, useState } from "react";
import { useAutoSaveFields } from "./use-auto-save-fields";
import { bindActionToWord, timedWord, wordAlignmentCurrent, type CharacterActionEvent, type SceneDocument, type PrevisOperation } from "@dx/previs";
import type { SelectedWord } from "./DialogueWords";
import "./word-alignment.css";

export function ActionApexEditor(props: { scene: SceneDocument; objectId: string; event: CharacterActionEvent; timeUs: number; language: string;
  disabled: boolean; selectedWord?: SelectedWord | null; onSeek(timeUs: number): void; onApply(ops: PrevisOperation[]): Promise<boolean> }) {
  const { event } = props, tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const clips = (props.scene.dialogue ?? []).filter(c => c.wordAlignmentEnabled && (!c.objectId || c.objectId === props.objectId));
  const [message, setMessage] = useState(""), [bindingBusy, setBindingBusy] = useState(false);
  const bindingPending = useRef(false);
  const [choice, setChoice] = useState(""), [anchor, setAnchor] = useState<"start" | "center" | "end">("center");
  const choices = clips.filter(wordAlignmentCurrent).flatMap(clip => clip.wordAlignment!.words.filter(timedWord).map(word => ({ clip, word, key: JSON.stringify([clip.id, word.id]) })));
  useEffect(() => { setChoice(event.apex?.binding ? JSON.stringify([event.apex.binding.clipId, event.apex.binding.wordId]) : "");
    setAnchor(event.apex?.binding?.anchor ?? "center"); setMessage(""); }, [event.id, JSON.stringify(event.apex?.binding)]);
  useEffect(() => {
    const selected = choices.find(c => c.clip.id === props.selectedWord?.clipId && c.word.id === props.selectedWord.wordId);
    if (selected && !event.apex?.binding) setChoice(selected.key);
  }, [props.selectedWord?.clipId, props.selectedWord?.wordId, event.id]);
  const duration = event.endUs - event.startUs;
  const peakField = useAutoSaveFields(`${props.scene.sceneId}:${props.objectId}:${event.id}`, event.apex ? String(event.apex.offsetUs / 1e6) : "", props.disabled || bindingBusy, async value => {
    const offsetUs = Math.round(Number(value) * 1e6);
    if (!value.trim() || !Number.isSafeInteger(offsetUs) || offsetUs < 0 || offsetUs >= duration) {
      setMessage(tr("峰值须位于动作内部。", "Keep the apex inside the action.")); return false;
    }
    if (event.apex?.offsetUs === offsetUs) return true;
    try {
      const saved = await props.onApply([{ op: "actionEvent.update", objectId: props.objectId, eventId: event.id,
        patch: { apex: { offsetUs, ...(event.apex?.binding ? { binding: event.apex.binding } : {}) } } }]);
      setMessage(saved ? "" : tr("未保存，请检查动作时间是否冲突。", "Could not save. Check action timing conflicts."));
      return saved;
    } catch (cause) { setMessage(String(cause)); return false; }
  });
  const locked = props.disabled || peakField.busy || bindingBusy;
  const bind = async (nextChoice: string, nextAnchor: typeof anchor) => {
    if (locked || bindingPending.current) return;
    const selected = choices.find(c => c.key === nextChoice); if (!selected) return;
    if (event.apex?.binding?.clipId === selected.clip.id && event.apex.binding.wordId === selected.word.id && event.apex.binding.anchor === nextAnchor) return;
    bindingPending.current = true; setBindingBusy(true); setMessage("");
    let saved = false;
    try {
      const sameWord = event.apex?.binding?.clipId === selected.clip.id && event.apex.binding.wordId === selected.word.id;
      const bound = bindActionToWord(event, selected.clip, selected.word.id, nextAnchor);
      if (sameWord) bound.apex!.binding!.offsetUs = event.apex!.binding!.offsetUs;
      saved = await props.onApply([{ op: "actionEvent.update", objectId: props.objectId, eventId: event.id, patch: { apex: bound.apex } }]);
      if (!saved) setMessage(tr("无法绑定：请检查动作重叠或时间线起点。", "Cannot bind: check action overlap or timeline start."));
    } catch (cause) { setMessage(String(cause)); }
    finally {
      if (!saved) { setChoice(event.apex?.binding ? JSON.stringify([event.apex.binding.clipId, event.apex.binding.wordId]) : ""); setAnchor(event.apex?.binding?.anchor ?? "center"); }
      bindingPending.current = false; setBindingBusy(false);
    }
  };
  if (!clips.length) return null;
  if (!event.motion) return <p>{tr("请从动作库添加可预演的动作，再标注峰值与绑定词语。", "Add a playable library action before marking an apex and binding words.")}</p>;
  const binding = event.apex?.binding, boundClip = props.scene.dialogue?.find(c => c.id === binding?.clipId);
  const boundWord = boundClip?.wordAlignment?.words.find(w => w.id === binding?.wordId);
  return <details className="stage-apex-disclosure" name={`action-details:${props.objectId}:${event.id}`}>
    <summary>{tr("动作峰值与词语绑定", "Action apex and word binding")}</summary>
    <div className="stage-apex-editor">
    <p>{tr("拖动预览到动作最明确的一帧，再标注峰值。更改动作素材或播放方式后需重新标注。", "Preview the most expressive frame and mark its apex. Re-mark after changing animation or playback mode.")}</p>
    <input aria-label={tr("编辑峰值位置", "Action apex position")} type="range" min={0} max={Math.max(0, duration / 1e6 - 1 / props.scene.exportSettings.fps)}
      step={1 / props.scene.exportSettings.fps} value={Math.max(0, Math.min(duration / 1e6, (props.timeUs - event.startUs) / 1e6))}
      disabled={locked} onChange={e => { const seconds = Number(e.target.value); peakField.change(String(seconds)); peakField.pause(); props.onSeek(event.startUs + Math.round(seconds * 1e6)); }}
      onPointerUp={() => void peakField.flush()} onKeyUp={() => void peakField.flush()} onBlur={() => void peakField.flush()} />
    <label>{tr("峰值距动作开始 / 秒", "Apex from action start / s")}<input aria-label={tr("动作峰值秒数", "Action apex seconds")}
      type="number" min={0} max={duration / 1e6} step=".01" value={peakField.value} disabled={locked} onChange={e => peakField.change(e.target.value)} onBlur={() => void peakField.flush()} /></label>
    <div className="stage-word-buttons">
      <button type="button" disabled={locked || props.timeUs < event.startUs || props.timeUs >= event.endUs}
        onClick={() => peakField.change(String((props.timeUs - event.startUs) / 1e6), true)}>{tr("当前帧设为峰值", "Mark current frame")}</button>
      {event.apex && <button type="button" disabled={locked} onClick={() => props.onSeek(event.startUs + event.apex!.offsetUs)}>{tr("跳到峰值", "Go to apex")}</button>}
    </div>
    {event.apex && <>
      <label>{tr("绑定词语", "Bind word")}<select aria-label={tr("绑定词语", "Bind word")} value={choice} disabled={locked} onChange={e => { setChoice(e.target.value); void bind(e.target.value, anchor); }}>
        <option value="" disabled={!!binding}>{tr("选择词语", "Choose a word")}</option>
        {choices.map(c => <option key={c.key} value={c.key}>{c.word.text} · {((c.clip.startUs + c.word.startUs) / 1e6).toFixed(2)} s · {c.clip.text.slice(0, 18)}</option>)}</select></label>
      <label>{tr("词语锚点", "Word anchor")}<select aria-label={tr("动作绑定锚点", "Action word anchor")} value={anchor} disabled={locked} onChange={e => { const value = e.target.value as typeof anchor; setAnchor(value); void bind(choice, value); }}>
        <option value="start">{tr("开始", "Start")}</option><option value="center">{tr("中点", "Center")}</option><option value="end">{tr("结束", "End")}</option></select></label>
    </>}
    {binding && <p>{tr("当前绑定", "Current binding")}：{boundWord?.text ?? tr("待重新对齐", "Needs alignment")}
      {(!boundClip?.wordAlignmentEnabled || !wordAlignmentCurrent(boundClip) || !boundWord || !timedWord(boundWord)) && tr("（已暂停）", " (suspended)")} · {((binding.offsetUs) / 1e6).toFixed(2)} s
      <button type="button" disabled={locked} onClick={() => void props.onApply([{ op: "actionEvent.update", objectId: props.objectId, eventId: event.id,
        patch: { apex: { offsetUs: event.apex!.offsetUs } } }])}>{tr("解除绑定", "Unbind")}</button></p>}
    <p role="status">{peakField.busy || bindingBusy ? tr("正在保存…", "Saving…") : message || tr("修改自动保存 · 可撤销", "Changes save automatically · Undo available")}</p>
  </div></details>;
}
