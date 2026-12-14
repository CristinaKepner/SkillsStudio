export type HistoryDirection = "undo" | "redo";
export interface EditorHistory {
  canUndo: boolean;
  canRedo: boolean;
  run(direction: HistoryDirection): void | Promise<void>;
}

// The active editor may mix transient UI changes with the project's persistent history.
// One route is shared by menu accelerators and title-bar buttons.
let active: { owner: object; history: EditorHistory } | null = null;
const listeners = new Set<() => void>();
export const getEditorHistory = () => active?.history ?? null;
export const subscribeEditorHistory = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export function publishEditorHistory(owner: object, history: EditorHistory | null) {
  if (!history && active?.owner !== owner) return;
  active = history ? { owner, history } : null;
  for (const listener of listeners) listener();
}
export const isEditorHistoryInput = (element: Element | null) => !!element?.closest('[data-stage-history="true"]');

/** An unconfirmed numeric draft gets first refusal; committed values use editor history. */
export function cancelNumericHistoryDraft(direction: HistoryDirection): boolean {
  const input = document.activeElement;
  if (!isEditorHistoryInput(input)) return false;
  return !input!.dispatchEvent(new CustomEvent("stage:numeric-history", { cancelable: true, detail: { direction } }));
}
