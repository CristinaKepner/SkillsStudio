import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { shotWhiteModelPromptAt, type SceneDocument, type Shot } from "@dx/previs";
import { dx } from "../bridge";
import "./shot-prompt.css";

type Props = {
  scene: SceneDocument;
  shot?: Shot;
  timeUs: number;
  tr(zh: string, en: string): string;
};

export function ShotPrompt({ scene, shot, timeUs, tr }: Props) {
  const prompt = shot && shotWhiteModelPromptAt(scene, shot.id, timeUs);
  const [feedback, setFeedback] = useState<{ text: string; copied: boolean }>();
  const copied = prompt && feedback?.text === prompt.text && feedback.copied;
  const title = tr("推荐 Prompt", "Recommended prompt");
  return (
    <aside className="stage-shot-prompt" aria-label={title} data-testid="stage-shot-prompt">
      <div className="stage-shot-prompt-title">
        <strong>{title}</strong>
        {prompt && <button type="button" aria-label={tr("复制推荐 Prompt", "Copy recommended prompt")}
          title={tr("复制推荐 Prompt", "Copy recommended prompt")}
          onClick={async () => {
            try {
              await dx().referenceVideo.copyPrompt(prompt.text);
              setFeedback({ text: prompt.text, copied: true });
            } catch { setFeedback({ text: prompt.text, copied: false }); }
          }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>}
      </div>
      {shot && <small>{shot.name}{prompt && <> · {(prompt.startUs / 1e6).toFixed(2)}–{(prompt.endUs / 1e6).toFixed(2)} s</>}</small>}
      <p>{prompt?.text || tr("当前片段暂无推荐 Prompt。", "No recommended prompt for this segment.")}</p>
      {prompt && feedback?.text === prompt.text && !feedback.copied && <small role="status">
        {tr("请选中文字并复制。", "Select the text to copy it.")}
      </small>}
    </aside>
  );
}
