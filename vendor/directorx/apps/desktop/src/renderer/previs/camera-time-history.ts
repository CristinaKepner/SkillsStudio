interface CameraTimeEntry { head: string; fromUs: number; toUs: number }

const HISTORY_LIMIT = 100;
const MAX_TIME_US = 86_400_000_000;
const validTime = (time: number) => Number.isSafeInteger(time) && time >= 0 && time <= MAX_TIME_US;

/** Local playhead history interleaves with document edits by requiring the original project head.
 * A different head blocks the top entry; it never skips across a newer edit to reach older seeks. */
export class CameraTimeHistory {
  private past: CameraTimeEntry[] = [];
  private future: CameraTimeEntry[] = [];

  record(head: string, fromUs: number, toUs: number): void {
    if (!head || !validTime(fromUs) || !validTime(toUs) || fromUs === toUs) return;
    this.past.push({ head, fromUs, toUs });
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
  }

  canUndo(head: string): boolean { return !!head && this.past.at(-1)?.head === head; }
  canRedo(head: string): boolean { return !!head && this.future.at(-1)?.head === head; }

  undo(head: string): number | null {
    if (!this.canUndo(head)) return null;
    const entry = this.past.pop()!;
    this.future.push(entry);
    return entry.fromUs;
  }

  redo(head: string): number | null {
    if (!this.canRedo(head)) return null;
    const entry = this.future.pop()!;
    this.past.push(entry);
    return entry.toUs;
  }

  /** Call when a new document edit replaces the redo branch, rather than when moving through history. */
  clearRedo(): void { this.future = []; }

  /** Scene, camera and mode changes end the local seek-history scope. */
  clear(): void { this.past = []; this.future = []; }
}
