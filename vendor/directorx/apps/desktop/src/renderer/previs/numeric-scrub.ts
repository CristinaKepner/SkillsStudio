export interface NumericScrubOptions {
  value: string; min?: number; max?: number; step?: number | "any"; scrubStep?: number;
}
interface Callbacks {
  options(): NumericScrubOptions;
  change(value: string): void;
  start(): void;
  end(cancelled: boolean, value: string): void;
}

function clamp(value: number, min?: number, max?: number) {
  return Math.min(Number.isFinite(max) ? max! : Infinity, Math.max(Number.isFinite(min) ? min! : -Infinity, value));
}
function increment(options: NumericScrubOptions) {
  const step = options.scrubStep ?? options.step;
  return typeof step === "number" && Number.isFinite(step) && step > 0 ? step : 1;
}
function formatted(value: number, step: number) {
  const [mantissa = "", exponent = "0"] = String(step).toLowerCase().split("e");
  const decimals = Math.max(0, (mantissa.split(".")[1]?.length ?? 0) - Number(exponent));
  return String(Number(value.toFixed(Math.min(8, Math.max(3, decimals + 1)))));
}

/** A scrub changes only a controlled draft; the release callback is the single commit boundary. */
export function attachNumericScrub(input: HTMLInputElement, callbacks: Callbacks) {
  const owner = input.ownerDocument, view = owner.defaultView;
  type Gesture = {
    pointerId: number; startX: number; lastX: number; original: string; value: number; text: string;
    active: boolean; options: NumericScrubOptions; cursor: string; userSelect: string;
  };
  let gesture: Gesture | null = null, suppressClick = false;
  const blocked = () => input.disabled || input.readOnly || !!input.matches?.(":disabled");
  const detachGesture = () => {
    view?.removeEventListener("pointermove", move, true); view?.removeEventListener("pointerup", up, true);
    view?.removeEventListener("pointercancel", cancelEvent, true); view?.removeEventListener("blur", cancelEvent);
    owner.removeEventListener("keydown", key, true); owner.removeEventListener("visibilitychange", hidden);
  };
  const finish = (cancelled: boolean) => {
    const ended = gesture;
    if (!ended) return false;
    gesture = null; detachGesture();
    if (input.hasPointerCapture?.(ended.pointerId)) input.releasePointerCapture(ended.pointerId);
    if (!ended.active) return false;
    delete input.dataset.scrubbing;
    owner.body.style.cursor = ended.cursor; owner.body.style.userSelect = ended.userSelect;
    suppressClick = true;
    if (cancelled) callbacks.change(ended.original);
    callbacks.end(cancelled, cancelled ? ended.original : ended.text);
    return true;
  };
  const move = (event: PointerEvent) => {
    const active = gesture;
    if (!active || event.pointerId !== active.pointerId) return;
    if (blocked() || !(event.buttons & 1)) { finish(true); return; }
    if (!active.active) {
      if (Math.abs(event.clientX - active.startX) < 4) return;
      active.active = true; active.cursor = owner.body.style.cursor; active.userSelect = owner.body.style.userSelect;
      owner.body.style.cursor = "ew-resize"; owner.body.style.userSelect = "none"; input.dataset.scrubbing = "true";
      input.setPointerCapture?.(event.pointerId); owner.getSelection?.()?.removeAllRanges(); callbacks.start();
      if (gesture !== active) return;
    }
    event.preventDefault(); event.stopPropagation();
    const step = increment(active.options), delta = event.clientX - active.lastX;
    active.lastX = event.clientX;
    active.value = clamp(active.value + delta * step * (event.shiftKey ? .1 : 1), active.options.min, active.options.max);
    const text = String(clamp(Number(formatted(active.value, step)), active.options.min, active.options.max));
    if (text !== active.text) { active.text = text; callbacks.change(text); }
  };
  const up = (event: PointerEvent) => {
    if (!gesture || event.pointerId !== gesture.pointerId || event.button !== 0) return;
    if (gesture.active) { event.preventDefault(); event.stopPropagation(); }
    finish(blocked());
  };
  const cancelEvent = () => { finish(true); };
  const hidden = () => { if (owner.hidden) finish(true); };
  const key = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !gesture?.active) return;
    event.preventDefault(); event.stopPropagation(); finish(true);
  };
  const down = (event: PointerEvent) => {
    if (!view || gesture || event.button !== 0 || event.isPrimary === false || blocked() ||
      (event.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen")) return;
    suppressClick = false;
    const options = callbacks.options(), number = Number(options.value);
    gesture = { pointerId: event.pointerId, startX: event.clientX, lastX: event.clientX,
      original: options.value, value: clamp(Number.isFinite(number) ? number : 0, options.min, options.max),
      text: options.value, active: false, options, cursor: "", userSelect: "" };
    view.addEventListener("pointermove", move, { capture: true, passive: false }); view.addEventListener("pointerup", up, true);
    view.addEventListener("pointercancel", cancelEvent, true); view.addEventListener("blur", cancelEvent);
    owner.addEventListener("keydown", key, true); owner.addEventListener("visibilitychange", hidden);
  };
  const click = (event: MouseEvent) => {
    if (!suppressClick) return;
    suppressClick = false; event.preventDefault(); event.stopImmediatePropagation();
  };
  const drag = (event: DragEvent) => { if (gesture) event.preventDefault(); };
  input.addEventListener("pointerdown", down);
  input.addEventListener("lostpointercapture", cancelEvent); input.addEventListener("click", click, true); input.addEventListener("dragstart", drag);
  return {
    cancel: () => finish(true),
    dispose() {
      finish(true); detachGesture();
      input.removeEventListener("pointerdown", down); input.removeEventListener("lostpointercapture", cancelEvent);
      input.removeEventListener("click", click, true); input.removeEventListener("dragstart", drag);
    },
  };
}
