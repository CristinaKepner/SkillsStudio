export function motionReplanError(error: unknown, language: string): string {
  const text = String(error);
  const messages: Record<string, [string, string]> = {
    "replan-speed-limit": ["峰值移动过大，请将目标移近原峰值。", "Move the target closer to the original apex."],
    "replan-peak-outside-window": ["原峰值与新峰值都须位于编辑区间及动作内部。", "Keep both original and new peaks inside the action and edit window."],
    "replan-window-cuts-transition": ["区间截断了已有衔接，请明确包含整段衔接后重试。", "The window cuts an existing transition. Include the whole transition and retry."],
    "replan-apex-too-close-to-join": ["峰值太靠近动作切换，无法同时保留峰值并平滑衔接。请调整峰值标注或动作位置。", "An apex is too close to a cut for a smooth join. Adjust the apex marker or action placement."],
    "replan-binding-needs-current-words": ["绑定对白的词级对齐已关闭或过期，请先启用并校正，或明确解除绑定。", "The bound dialogue timing is disabled or stale. Enable and correct it, or explicitly unbind."],
    "replan-no-change": ["区间内没有需要调整的峰值或动作切换。", "No peak change or action cut exists inside this window."],
    "replan-preview-already-open": ["请先应用或取消当前重规划预览。", "Apply or cancel the existing replan preview first."],
    "replan-source-changed": ["工程版本已变化，请重新生成预览。", "The project changed. Create a fresh preview."],
    "invalid-replan-request": ["请检查时间：编辑区间为 0–24 小时内、最长 30 秒；衔接两侧各 20–500 毫秒。", "Check times: a window of up to 30 seconds within 0–24 hours, with 20–500 ms on each side of a join."],
  };
  const match = Object.entries(messages).find(([reason]) => text.includes(reason));
  return match ? match[1][language === "zh" ? 0 : 1] : text;
}
