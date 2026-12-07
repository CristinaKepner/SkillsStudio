import { trackPendingEdit } from "../pending-edits";

/** A single editor's changes are grouped until typing pauses or the field loses focus. */
export class AutoSaveFields<T> {
  value: T;
  busy = false;
  private source: string;
  private key: string;
  private dirty = false;
  private closed = false;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(key: string, value: T, private readonly options: {
    save(value: T): Promise<boolean>; disabled(): boolean; change(): void; delay?: number;
  }) { this.key = key; this.value = value; this.source = JSON.stringify(value); }
  sync(key: string, value: T) {
    const source = JSON.stringify(value);
    if (key === this.key && source === this.source) return;
    this.generation++; this.stop(); this.key = key; this.source = source; this.value = value; this.dirty = false; this.options.change();
  }
  update(value: T, immediate = false) {
    if (this.closed || this.busy || this.options.disabled()) return;
    this.value = value; this.dirty = JSON.stringify(value) !== this.source; this.stop(); this.options.change();
    if (immediate) void this.flush();
    else if (this.dirty) this.timer = setTimeout(() => { this.timer = undefined; void this.flush(); }, this.options.delay ?? 600);
  }
  async flush(): Promise<boolean> {
    this.stop();
    if (this.closed || this.busy || this.options.disabled()) return false;
    if (!this.dirty) return true;
    const value = this.value, key = this.key, generation = this.generation;
    this.busy = true; this.dirty = false; this.options.change();
    let saved = false;
    try { saved = await trackPendingEdit(this.options.save(value)); return saved; }
    catch { return false; }
    finally {
      this.busy = false;
      if (!this.closed && this.key === key) {
        // Source changes (including an undo back to the same value) supersede this acknowledgement.
        if (this.generation === generation) {
          if (saved) this.source = JSON.stringify(value);
          // A failed value remains visible for correction; never retry forever in the background.
          this.dirty = !saved && JSON.stringify(this.value) !== this.source;
        }
        this.options.change();
      }
    }
  }
  pause() { this.stop(); }
  close() { this.closed = true; this.stop(); }
  reopen() { this.closed = false; }
  private stop() { if (this.timer !== undefined) clearTimeout(this.timer); this.timer = undefined; }
}
