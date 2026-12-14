import type { ActivityEvent } from "@dx/director";
import type { ReferenceAnalysis, ReferenceProgress } from "../shared/reference-video";
import type { VisionActivity } from "./reference-vision";

const phases = {
  scan: ["正在查找镜头切换。", "Finding shot changes."],
  frames: ["正在提取镜头关键帧。", "Extracting representative frames."],
  faces: ["正在本地定位人物。", "Locating people locally."],
  dialogue: ["正在提取对白。", "Extracting dialogue."],
  vision: ["正在准备 Codex 画面分析。", "Preparing the frames for Codex."],
  audio: ["正在准备参考音轨。", "Preparing the reference audio."],
} as const;

/** Records public observations at the same batch boundaries as the reconstruction draft. */
export function referenceTranscript(turnId: string, language: "en" | "zh", publish: (event: ActivityEvent) => void) {
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const stamp = () => ({ turnId, at: new Date().toISOString() });
  const text = (value: string) => publish({ kind: "text", ...stamp(), text: value });
  let phase: ReferenceProgress["phase"] | undefined;
  let batchId: string | undefined;
  let publicNotes: string[] = [];
  let prepared = false;
  const localPhases: string[] = [];
  const closePreparation = (ok: boolean) => {
    if (prepared || !localPhases.length) return;
    prepared = true;
    publish({ kind: "tool_result", ...stamp(), callId: turnId + ":prepare", ok, summary: localPhases.join("\n") });
  };
  const closeBatch = (ok: boolean, summary: string) => {
    if (batchId) publish({ kind: "tool_result", ...stamp(), callId: batchId, ok, summary: [...publicNotes, summary].join("\n\n") });
    publicNotes = [];
    batchId = undefined;
  };
  return {
    phase(next: ReferenceProgress["phase"]) {
      if (next === phase) return;
      phase = next;
      const label = phases[next][language === "zh" ? 0 : 1];
      if (next === "vision") closePreparation(true);
      else if (!prepared && next !== "audio") {
        if (!localPhases.length)
          publish({ kind: "tool", ...stamp(), callId: turnId + ":prepare", tool: tr("本地视频分析", "Local video analysis"), input: {} });
        localPhases.push(label);
      }
      text(label);
    },
    vision(event: VisionActivity) {
      switch (event.kind) {
        case "batch": {
          batchId = turnId + ":" + event.from;
          const range = event.to === event.from + 1 ? String(event.to) : (event.from + 1) + "–" + event.to;
          const label = tr(`Codex 分析镜头 ${range}（共 ${event.total} 个）`, `Codex analyzing shots ${range} of ${event.total}`);
          publish({ kind: "tool", ...stamp(), callId: batchId, tool: label, input: {} });
          text(label);
          break;
        }
        case "started":
          if (event.selection) publish({ kind: "start", ...stamp(), runtime: "codex", ...event.selection });
          text(tr("Codex 已开始处理这组画面。", "Codex started processing these frames."));
          break;
        case "commentary":
          publicNotes.push(event.text);
          text(event.text);
          break;
        case "observations": {
          const lines = event.shots.flatMap((shot, i) => shot.peopleSource === "vision" && shot.description
            ? [tr("镜头 ", "Shot ") + (event.from + i + 1) + " · " + shot.description]
            : []);
          const result = lines.join("\n\n") || tr("这组镜头使用本地分析。", "These shots use local analysis.");
          text(result);
          closeBatch(lines.length > 0, result);
          break;
        }
      }
    },
    finish(result: ReferenceAnalysis) {
      closePreparation(true);
      closeBatch(false, tr("Codex 没有返回可用结果。", "Codex did not return usable observations."));
      const total = result.shots.length, observed = result.shots.filter(s => s.peopleSource === "vision").length;
      const summary = tr(`已生成 ${total} 个镜头的重建草稿，识别到 ${result.dialogue.lines.length} 条对白。`,
        `The reconstruction draft contains ${total} shots and ${result.dialogue.lines.length} dialogue lines.`);
      const vision = tr(`Codex 完成了 ${observed}/${total} 个镜头的画面分析。`, `Codex supplied observations for ${observed}/${total} shots.`);
      const fallback = result.visionStatus === "unavailable"
        ? tr("Codex 未返回可用结果，草稿使用本地分析。请检查 Codex 安装和登录状态。",
          "Codex did not return usable observations. The draft uses local analysis. Check the Codex installation and sign-in.")
        : observed < total ? tr("其余镜头使用本地分析。", "The remaining shots use local analysis.") : "";
      const observations = result.shots.flatMap((shot, i) => shot.peopleSource === "vision" && shot.description
        ? [tr("镜头 ", "Shot ") + (i + 1) + " · " + shot.description] : []);
      const answer = [[summary, vision, fallback].filter(Boolean).join(" "), ...observations.slice(0, 4)];
      if (observations.length > 4) answer.push(tr("展开上方的分析批次，可查看其余镜头。", "Expand the analysis batches above to read the other shots."));
      publish({ kind: "done", ...stamp(), result: answer.join("\n\n"), usage: null });
    },
    fail(cancelled: boolean) {
      closePreparation(false);
      closeBatch(false, cancelled ? tr("已停止。", "Stopped.") : tr("分析失败。", "Analysis failed."));
      publish({ kind: "error", ...stamp(), message: cancelled ? "Stopped" :
        tr("未能完成参考视频分析，请在重建窗口检查视频和媒体工具。", "Reference analysis failed. Check the video and media tools in the reconstruction window.") });
    },
  };
}
