import { useState } from "react";
import { emptyWordAlignment, hasAudioWordAlignment, timedWord, wordAlignmentCurrent, wordTimingLocked, type DialogueClip, type PrevisOperation, type SceneDocument } from "@dx/previs";
import type { useWordAlignment } from "./use-word-alignment";
import "./word-alignment.css";

export type SelectedWord = { clipId: string; wordId: string };
export function DialogueWords(props: { clip: DialogueClip; scene: SceneDocument; language: string; timeUs: number; disabled: boolean;
  selectedWord: SelectedWord | null; onSelectWord(word: SelectedWord): void; onSeek(timeUs: number): void;
  onApply(ops: PrevisOperation[]): Promise<boolean>; alignment: ReturnType<typeof useWordAlignment> }) {
  const { clip, alignment } = props, tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const current = wordAlignmentCurrent(clip), data = current ? clip.wordAlignment! : emptyWordAlignment(clip);
  const missing = data.words.filter(word => !timedWord(word));
  const [message, setMessage] = useState("");
  const [switching, setSwitching] = useState(false);
  const locked = props.disabled || alignment.busy || switching, audioLocked = wordTimingLocked(clip);
  const toggleAudioLock = async (enabled: boolean) => {
    if (locked) return;
    setSwitching(true); setMessage("");
    try {
      if (enabled && !hasAudioWordAlignment(clip)) await alignment.run(clip.id);
      else if (!await props.onApply([{ op: "dialogue.update", clipId: clip.id, patch: { wordTimingLocked: enabled } }]))
        setMessage(tr("开关未保存，请重试。", "The switch was not saved; retry."));
    } catch (error) { setMessage(String(error)); }
    finally { setSwitching(false); }
  };
  return <div className="stage-word-editor">
    <p>{tr("点击时间线中的词语，在左侧调整窗中修改时间或绑定动作峰值。", "Click a timeline word to adjust its timing or action bindings in the panel on the left.")}</p>
    <label className="stage-dialogue-check"><input type="checkbox" checked={audioLocked} disabled={locked || (!audioLocked && !clip.audio)}
      aria-label={tr("与音频对齐", "Align words to audio")} onChange={event => void toggleAudioLock(event.target.checked)} />{tr("与音频对齐", "Align words to audio")}</label>
    <p>{audioLocked ? tr("词时间已锁定。关闭后可在时间线上拖动词语或调整两端。", "Word timing is locked. Turn off to move words or resize their edges on the timeline.")
      : tr("可拖动词语和两端；重新开启会按音频对齐并锁定词时间。", "Drag words and their edges. Turning this on aligns to the audio again and locks word timing.")}</p>
    {!current && clip.wordAlignment && <p role="status">{tr("文字、音频或裁切已改变，旧对齐已暂停。请重新对齐或手动标记。", "Text, audio or trimming changed. Old alignment is suspended; align again or mark manually.")}</p>}
    <div className="stage-word-buttons">
      <button type="button" disabled={locked || !clip.audio || !clip.text.trim()} onClick={() => void alignment.run(clip.id)}>{tr("自动对齐", "Align audio")}</button>
      {alignment.busy && <button type="button" onClick={alignment.cancel}>{tr("取消", "Cancel")}</button>}
    </div>
    <p>{clip.audio ? tr("本机处理中英文；单条最多 30 秒。首次需下载离线模型（中文约 321 MB，英文约 95 MB）。", "Chinese/English processed locally, up to 30 s per clip. First use downloads a model (Chinese ~321 MB; English ~95 MB).")
      : tr("尚未配音：可手动标记词的起止时间，之后再绑定动作。", "No audio: mark word boundaries manually before binding actions.")}</p>
    {alignment.progress && <p role="status">{alignment.progress.stage === "downloading" ? tr("准备离线模型", "Preparing model") + (alignment.progress.percent === undefined ? "" : ` · ${alignment.progress.percent}%`)
      : alignment.progress.stage === "decoding" ? tr("正在读取音频…", "Reading audio…") : tr("正在对齐词语…", "Aligning words…")}</p>}
    {alignment.error && <p role="alert">{alignment.error}</p>}
    {current && data.words.some(w => !timedWord(w)) && <p role="status">{tr("带问号的词尚未对齐或可信度较低；关闭「与音频对齐」后可手动校正。", "Words marked ? need timing or review; turn off Align words to audio to correct them manually.")}</p>}
    {!!missing.length && <button type="button" disabled={locked} onClick={() => props.onSelectWord({ clipId: clip.id, wordId: missing[0]!.id })}>
      {tr("调整待标记词语", "Adjust untimed words")} · {missing.length}
    </button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
