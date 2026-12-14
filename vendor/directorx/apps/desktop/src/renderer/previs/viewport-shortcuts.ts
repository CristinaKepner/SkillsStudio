export type StageShortcut =
  | "focus" | "reset" | "translate" | "rotate" | "scale" | "delete-selection"
  | "toggle-clean" | "exit-clean" | "toggle-play"
  | "previous-frame" | "next-frame" | "previous-12" | "next-12";

type KeyInput = Pick<KeyboardEvent,
  "code" | "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "isComposing" | "repeat" | "defaultPrevented">;
type ShortcutContext = { clean: boolean; navigating: boolean; dragging: boolean; drawing: boolean };

export function isSelectionDeleteKey(event: KeyInput): boolean {
  return event.key === "Delete" && !event.defaultPrevented && !event.repeat && !event.isComposing &&
    !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
}

/** Viewport commands. A focused light marker or list selection also accepts the move and rotate keys. */
export function stageShortcut(event: KeyInput, context: ShortcutContext): StageShortcut | null {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
      context.navigating || context.dragging || context.drawing) return null;
  const arrow = event.code === "ArrowLeft" || event.code === "ArrowRight";
  if (event.repeat && !arrow) return null;
  if (event.code === "ArrowLeft") return event.shiftKey ? "previous-12" : "previous-frame";
  if (event.code === "ArrowRight") return event.shiftKey ? "next-12" : "next-frame";
  if (event.code === "Space") return "toggle-play";
  if (event.code === "KeyP") return "toggle-clean";
  if (context.clean) return event.code === "Escape" ? "exit-clean" : null;
  if (isSelectionDeleteKey(event)) return "delete-selection";
  switch (event.code) {
    case "KeyF": return "focus";
    case "Home": return "reset";
    case "KeyW": return "translate";
    case "KeyE": return "rotate";
    case "KeyR": return "scale";
    default: return null;
  }
}

/** Output-frame stepping is temporary and bounded, including empty or one-frame timelines. */
export function stepStageFrame(frame: number, delta: number, totalFrames: number): number {
  return Math.max(0, Math.min(Math.max(0, totalFrames - 1), frame + delta));
}
