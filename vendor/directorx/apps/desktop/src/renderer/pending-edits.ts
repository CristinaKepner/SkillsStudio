// History targets must be read after blur-triggered saves and their projection refreshes finish.
const pending = new Set<Promise<unknown>>();
export function trackPendingEdit<T>(task: Promise<T>): Promise<T> {
  pending.add(task);
  void task.then(() => pending.delete(task), () => pending.delete(task));
  return task;
}
export async function waitForPendingEdits(): Promise<void> {
  while (pending.size) await Promise.allSettled([...pending]);
}
