import type { DialogueClip, PrevisOperation } from "@dx/previs";
import { trackPendingEdit } from "../pending-edits";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Field = Exclude<keyof DialogueClip, "id">;
const fields: Field[] = ["partnerId", "objectId", "text", "clock", "startUs", "durationUs", "audio", "gain", "muted", "spatial", "refDistance", "rolloff", "wordAlignmentEnabled", "wordTimingLocked", "wordAlignment"];
const changed = (base: DialogueClip, next: DialogueClip) => fields.filter(field => !same(base[field], next[field]));
const merge = (base: DialogueClip, next: DialogueClip, keys: Field[]) => {
  const result = structuredClone(base);
  for (const field of keys) Object.assign(result, { [field]: structuredClone(next[field]) });
  return result;
};

/** Only edited fields are submitted, so an inspector never overwrites newer word or action work. */
export function dialogueDraftOperation(current: DialogueClip | undefined, base: DialogueClip | undefined, draft: DialogueClip): PrevisOperation | null {
  if (!base) {
    if (current) throw new Error("dialogue-draft-conflict");
    return draft.text.trim() || draft.audio ? { op: "dialogue.add", clip: structuredClone(draft) } : null;
  }
  if (!current || current.id !== draft.id) throw new Error("dialogue-draft-conflict");
  const keys = changed(base, draft);
  if (keys.some(key => !same(current[key], base[key]) && !same(current[key], draft[key]))) throw new Error("dialogue-draft-conflict");
  const patch = Object.fromEntries(keys.filter(key => !same(current[key], draft[key])).map(key => [key, draft[key] ?? null]));
  return Object.keys(patch).length ? { op: "dialogue.update", clipId: draft.id, patch } : null;
}

export type DialogueDraftState = { draft: DialogueClip; pending: boolean; saving: boolean; error: string };
type Save = (base: DialogueClip | undefined, draft: DialogueClip) => Promise<DialogueClip | false>;

/** One write at a time; edits entered during an acknowledgement are kept for the next write. */
export class DialogueAutosave {
  private base: DialogueClip | undefined;
  private draft: DialogueClip;
  private timer?: ReturnType<typeof setTimeout>;
  private task?: Promise<boolean>;
  private submitted?: { base: DialogueClip | undefined; draft: DialogueClip; acknowledged?: boolean };
  private error = "";
  private generation = 0;
  private deleted = false;
  private listener?: (state: DialogueDraftState) => void;
  constructor(initial: DialogueClip, base: DialogueClip | undefined, private save: Save) {
    this.base = base && structuredClone(base); this.draft = structuredClone(initial);
  }
  get state(): DialogueDraftState {
    return { draft: this.draft, pending: !!this.task || this.dirty(), saving: !!this.task, error: this.error };
  }
  private dirty() { return !this.deleted && (this.base ? changed(this.base, this.draft).length > 0 : !!(this.draft.text.trim() || this.draft.audio)); }
  listen(listener?: (state: DialogueDraftState) => void) { this.listener = listener; listener?.(this.state); }
  private emit() { this.listener?.(this.state); }
  acknowledges(current: DialogueClip | undefined) {
    return !!(current && this.submitted && current.id === this.submitted.draft.id && (!this.submitted.base || changed(this.submitted.base, this.submitted.draft)
      .every(key => same(current[key], this.submitted!.draft[key]))));
  }
  retarget(initial: DialogueClip, base: DialogueClip | undefined, save: Save) {
    this.generation++; clearTimeout(this.timer); this.timer = undefined;
    this.base = base && structuredClone(base); this.draft = structuredClone(initial); this.error = ""; this.deleted = false; this.save = save; this.emit();
  }
  setWriter(save: Save) { this.save = save; }
  change(patch: Partial<DialogueClip>, delay: number | null = 450) {
    if (this.deleted) { this.error = "dialogue-draft-conflict"; this.emit(); return; }
    this.draft = { ...this.draft, ...patch }; this.error = "";
    clearTimeout(this.timer); this.timer = undefined; this.emit();
    if (delay === 0) void this.flush();
    else if (delay !== null) this.timer = setTimeout(() => { this.timer = undefined; void this.flush(); }, delay);
  }
  /** Rebase independent remote changes; Undo/conflicts discard pending writes instead of replaying them. */
  receive(current: DialogueClip | undefined) {
    if (same(current, this.base)) return;
    if (!current && this.base) {
      this.generation++; clearTimeout(this.timer); this.timer = undefined; this.deleted = true;
      this.draft = structuredClone(this.base); this.error = "dialogue-draft-conflict"; this.emit(); return;
    }
    let anchor = this.base;
    if (this.acknowledges(current)) { anchor = this.submitted!.draft; this.submitted!.acknowledged = true; }
    else if (current && this.submitted?.acknowledged) { this.retarget(current, current, this.save); return; }
    const local = anchor ? changed(anchor, this.draft) : [];
    const conflict = !current || !anchor || current.id !== this.draft.id || local.some(key => !same(current[key], anchor![key]) && !same(current[key], this.draft[key]));
    if (conflict) {
      clearTimeout(this.timer); this.timer = undefined;
      this.error = this.dirty() ? "dialogue-draft-conflict" : "";
      if (current) this.draft = structuredClone(current);
      else this.draft = { ...this.draft, text: "", audio: undefined };
    } else this.draft = merge(current, this.draft, local);
    this.base = current && structuredClone(current); this.emit();
  }
  async flush(): Promise<boolean> {
    clearTimeout(this.timer); this.timer = undefined;
    if (this.task) { const ok = await this.task; return ok && this.dirty() ? this.flush() : ok; }
    if (!this.dirty()) return true;
    const submitted = { base: this.base && structuredClone(this.base), draft: structuredClone(this.draft) };
    const generation = this.generation, save = this.save;
    this.submitted = submitted;
    this.task = trackPendingEdit(Promise.resolve().then(async () => {
      try {
        const saved = await save(submitted.base, submitted.draft);
        if (generation !== this.generation) return true;
        if (!saved) { this.error = "dialogue-draft-save-failed"; return false; }
        this.receive(saved); this.error = ""; return true;
      } catch (error) { if (generation === this.generation) this.error = String(error); return generation !== this.generation; }
      finally { this.task = undefined; this.submitted = undefined; this.emit(); }
    }));
    this.emit();
    return this.task;
  }
  discard() { clearTimeout(this.timer); this.timer = undefined; this.draft = this.base ? structuredClone(this.base) : { ...this.draft, text: "", audio: undefined }; this.error = ""; this.emit(); }
}
