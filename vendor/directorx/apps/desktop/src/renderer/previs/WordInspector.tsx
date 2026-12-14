import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { emptyWordAlignment, timedWord, wordAlignmentCurrent, wordTimingLocked, type CharacterActionEvent, type DialogueClip, type PrevisOperation, type SceneDocument } from "@dx/previs";
import type { SelectedWord } from "./DialogueWords";
import { wordInspectorTimingOperations } from "./word-inspector-operations";
import "./word-alignment.css";

type Props = {
  scene: SceneDocument; clip: DialogueClip; wordId: string; timeUs: number; language: string; disabled: boolean;
  onApply(ops: PrevisOperation[]): Promise<boolean>; onClose(): void;
  onSelectWord?(word: SelectedWord): void; onSeek?(timeUs: number): void;
};

/** A separate inspector keeps word-level controls out of the dialogue/recording form. */
export function WordInspector(props: Props) {
  const { clip } = props, tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const current = wordAlignmentCurrent(clip), data = current ? clip.wordAlignment! : emptyWordAlignment(clip);
  const word = data.words.find(item => item.id === props.wordId);
  const [start, setStart] = useState(""), [end, setEnd] = useState(""), [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false), busy = useRef(false), alive = useRef(true);
  const latest = useRef(props); latest.current = props;
  const values = useRef({ start, end }); values.current = { start, end };
  const scope = `${props.scene.sceneId}:${clip.id}:${props.wordId}`;
  const source = JSON.stringify([clip.text, clip.audio?.hash, clip.audio?.offsetUs, clip.durationUs, clip.wordAlignmentEnabled, clip.wordTimingLocked]);
  const activeScope = useRef(scope); activeScope.current = scope;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const next = { start: word?.startUs == null ? "" : String(word.startUs / 1e6), end: word?.endUs == null ? "" : String(word.endUs / 1e6) };
    values.current = next; setStart(next.start); setEnd(next.end); setMessage("");
  }, [scope, source, word?.startUs, word?.endUs, current]);
  const locked = props.disabled || saving, timingLocked = locked || wordTimingLocked(clip);
  const actions = props.scene.objects.flatMap(object => (object.actionEvents ?? []).filter(event => event.motion && event.apex &&
    (!clip.objectId || clip.objectId === object.id)).map(event => ({ object, event })));
  const bound = actions.filter(({ event }) => event.apex?.binding?.clipId === clip.id && event.apex.binding.wordId === props.wordId);
  const available = actions.filter(({ event }) => !bound.some(item => item.event.id === event.id));
  const apply = async (ops: PrevisOperation[]) => {
    if (busy.current || latest.current.disabled || !ops.length) return false;
    busy.current = true; setSaving(true); setMessage(""); const requestScope = activeScope.current;
    try {
      const saved = await latest.current.onApply(ops);
      if (alive.current && activeScope.current === requestScope) setMessage(saved ? tr("已自动保存", "Saved automatically")
        : tr("未能保存，请检查数值或动作是否重叠后重试。", "Could not save. Check values or overlapping actions and retry."));
      return saved;
    } catch (error) {
      if (alive.current && activeScope.current === requestScope) setMessage(String(error));
      return false;
    } finally { busy.current = false; if (alive.current) setSaving(false); }
  };
  const saveTiming = (next = values.current) => {
    if (busy.current || latest.current.disabled || wordTimingLocked(latest.current.clip)) return;
    const operations = wordInspectorTimingOperations(latest.current.clip, latest.current.wordId, next.start, next.end);
    if (operations === null) {
      setMessage(tr("请填写起止时间，并保持词语顺序、互不重叠且位于对白内。", "Enter both boundaries in order, without overlap and inside the dialogue.")); return;
    }
    if (operations.length) void apply(operations);
  };
  const changeTime = (part: "start" | "end", value: string) => {
    values.current = { ...values.current, [part]: value };
    if (part === "start") setStart(value); else setEnd(value);
    setMessage("");
  };
  const key = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); event.currentTarget.blur(); }
    else if (event.key === "Escape") {
      event.preventDefault(); event.stopPropagation();
      const next = { start: word?.startUs == null ? "" : String(word.startUs / 1e6), end: word?.endUs == null ? "" : String(word.endUs / 1e6) };
      values.current = next; setStart(next.start); setEnd(next.end); setMessage(""); event.currentTarget.blur();
    }
  };
  const mark = (part: "start" | "end") => {
    const value = ((props.timeUs - clip.startUs) / 1e6).toFixed(6);
    changeTime(part, value); saveTiming({ ...values.current, [part]: value });
  };
  if (!word) return null;
  return <aside className="stage-properties stage-floating-panel stage-word-inspector" aria-label={tr("词语调整", "Word adjustments")}>
    <header className="stage-floating-header"><span>{tr("词语调整", "Word adjustments")}</span>
      <button type="button" disabled={saving} onClick={props.onClose} aria-label={tr("关闭词语调整", "Close word adjustments")}><X size={14} /></button></header>
    <div className="stage-floating-body stage-dialogue-form">
      <strong className="stage-word-full-text">{word.text}</strong>
      {props.onSelectWord && <label>{tr("选中词语", "Selected word")}<select aria-label={tr("选中词语", "Selected word")} value={word.id} disabled={locked}
        onChange={event => {
          const next = data.words.find(item => item.id === event.target.value); if (!next) return;
          props.onSelectWord?.({ clipId: clip.id, wordId: next.id });
          if (timedWord(next)) props.onSeek?.(clip.startUs + next.startUs);
        }}>{data.words.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.text}{timedWord(item) ? "" : tr(" · 待标记", " · untimed")}</option>)}</select></label>}
      <div className="stage-dialogue-pair">
        <label>{tr("词开始 / 秒", "Word start / s")}<input aria-label={tr("词开始秒数", "Word start seconds")} type="number" min={0} step=".01" value={start} disabled={timingLocked}
          onChange={event => changeTime("start", event.target.value)} onBlur={() => saveTiming()} onKeyDown={key} /></label>
        <label>{tr("词结束 / 秒", "Word end / s")}<input aria-label={tr("词结束秒数", "Word end seconds")} type="number" min={0} step=".01" value={end} disabled={timingLocked}
          onChange={event => changeTime("end", event.target.value)} onBlur={() => saveTiming()} onKeyDown={key} /></label>
      </div>
      <p>{wordTimingLocked(clip) ? tr("词时间已锁定；在右侧关闭「与音频对齐」后可修改。", "Word timing is locked. Turn off Align words to audio on the right to edit.")
        : tr("时间相对于对白开始，结束输入后自动保存，可撤销。", "Times are relative to the dialogue. Edits save when you finish the field and can be undone.")}</p>
      <div className="stage-word-buttons">
        <button type="button" disabled={timingLocked || props.timeUs < clip.startUs || props.timeUs > clip.startUs + clip.durationUs} onPointerDown={event => event.preventDefault()} onClick={() => mark("start")}>{tr("当前帧标为开始", "Mark start here")}</button>
        <button type="button" disabled={timingLocked || props.timeUs < clip.startUs || props.timeUs > clip.startUs + clip.durationUs} onPointerDown={event => event.preventDefault()} onClick={() => mark("end")}>{tr("当前帧标为结束", "Mark end here")}</button>
      </div>
      <div className="stage-word-binding-section">
        <strong>{tr("动作峰值绑定", "Action apex bindings")}</strong>
        {bound.map(({ object, event }) => <WordActionBinding key={event.id} event={event} name={`${object.name} · ${event.description}`}
          disabled={locked} tr={tr} onChange={patch => {
            const binding = event.apex!.binding!;
            void apply([{ op: "actionEvent.bindWord", objectId: object.id, eventId: event.id, clipId: clip.id, wordId: word.id,
              anchor: binding.anchor, offsetUs: binding.offsetUs, ...patch }]);
          }} onRemove={() => void apply([{ op: "actionEvent.unbindWord", objectId: object.id, eventId: event.id }])} />)}
        <label>{tr("添加绑定动作", "Add action binding")}<select aria-label={tr("添加绑定动作", "Add action binding")} value="" disabled={locked || !current || !timedWord(word) || !available.length}
          onChange={event => {
            const action = available.find(item => item.event.id === event.target.value); if (!action) return;
            void apply([{ op: "actionEvent.bindWord", objectId: action.object.id, eventId: action.event.id, clipId: clip.id, wordId: word.id, anchor: "center", offsetUs: 0 }]);
          }}><option value="">{tr("选择已标注峰值的动作", "Choose an annotated action")}</option>
          {available.map(({ object, event }) => <option key={event.id} value={event.id}>{object.name} · {event.description}</option>)}</select></label>
        {!timedWord(word) ? <p>{tr("先填写词语起止时间，再绑定动作峰值。", "Set word boundaries before binding an action apex.")}</p>
          : !actions.length ? <p>{tr("请先在角色动作上标注峰值。", "Annotate an apex on a character action first.")}</p>
          : <p>{tr("选择动作即绑定到词语中点；锚点与偏移修改后自动保存。", "Selecting an action binds it to the word center. Anchor and offset edits save automatically.")}</p>}
      </div>
      {(saving || message) && <p role="status">{saving ? tr("正在保存…", "Saving…") : message}</p>}
    </div>
  </aside>;
}

function WordActionBinding({ event, name, disabled, tr, onChange, onRemove }: {
  event: CharacterActionEvent; name: string; disabled: boolean; tr(zh: string, en: string): string;
  onChange(patch: { anchor?: "start" | "center" | "end"; offsetUs?: number }): void; onRemove(): void;
}) {
  const binding = event.apex!.binding!;
  const [offset, setOffset] = useState(String(binding.offsetUs / 1e6));
  useEffect(() => setOffset(String(binding.offsetUs / 1e6)), [binding.clipId, binding.wordId, binding.anchor, binding.offsetUs]);
  return <div className="stage-word-binding">
    <span>{name}</span>
    <label>{tr("词语锚点", "Word anchor")}<select aria-label={`${name} · ${tr("词语锚点", "Word anchor")}`} value={binding.anchor} disabled={disabled}
      onChange={change => onChange({ anchor: change.target.value as typeof binding.anchor })}>
      <option value="start">{tr("开始", "Start")}</option><option value="center">{tr("中点", "Center")}</option><option value="end">{tr("结束", "End")}</option></select></label>
    <label>{tr("峰值偏移 / 秒", "Apex offset / s")}<input aria-label={`${name} · ${tr("峰值偏移秒数", "Apex offset seconds")}`} type="number" step=".01" value={offset} disabled={disabled}
      onChange={change => setOffset(change.target.value)} onBlur={() => {
        const offsetUs = Math.round(Number(offset) * 1e6);
        if (!offset.trim() || !Number.isSafeInteger(offsetUs)) { setOffset(String(binding.offsetUs / 1e6)); return; }
        if (offsetUs !== binding.offsetUs) onChange({ offsetUs });
      }} onKeyDown={key => { if (key.key === "Enter") { key.preventDefault(); key.stopPropagation(); key.currentTarget.blur(); } }} /></label>
    <button type="button" disabled={disabled} onClick={onRemove}>{tr("解除此绑定", "Unbind this action")}</button>
  </div>;
}
