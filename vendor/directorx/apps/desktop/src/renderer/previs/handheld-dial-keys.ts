type Dial = "style" | "speed" | "shake" | "height" | "aperture";
type Input = string | number; // Physical key code or captured pointer ID.
type DialStep = readonly [Dial, -1 | 1];

const steps: Record<string, DialStep | undefined> = {
  Tab: ["style", 1],
  KeyZ: ["speed", -1], KeyX: ["speed", 1],
  KeyG: ["shake", -1], KeyT: ["shake", 1],
  KeyQ: ["height", -1], KeyE: ["height", 1],
  BracketLeft: ["aperture", -1], BracketRight: ["aperture", 1],
};

/** OS key repeat follows the last key pressed. A held dial must keep stepping when the operator steers. */
export class HandheldDialKeys {
  private held = new Map<Input, {step: DialStep; timer: ReturnType<typeof setTimeout>}>();

  constructor(private adjust: (dial: Dial, direction: -1 | 1) => void) {}

  press(code: string, repeat: boolean) {
    const step = steps[code];
    if (!step) return false;
    if (!repeat) this.hold(code, step);
    return true;
  }

  pressPointer(id: number, dial: Dial, direction: -1 | 1) {
    this.hold(id, [dial, direction]);
  }

  tap(dial: Dial, direction: -1 | 1) {
    this.stepUnlessOpposed([dial, direction]);
  }

  private hold(input: Input, step: DialStep) {
    if (this.held.has(input)) return;
    const isStyle = step[0] === "style";
    const tick = () => {
      this.held.set(input, {step, timer: setTimeout(tick, isStyle ? 450 : 100)});
      this.stepUnlessOpposed(step);
    };
    this.held.set(input, {step, timer: setTimeout(tick, isStyle ? 450 : 300)});
    this.stepUnlessOpposed(step);
  }

  private stepUnlessOpposed(step: DialStep) {
    for (const {step: other} of this.held.values()) {
      if (other[0] === step[0] && other[1] !== step[1]) return;
    }
    this.adjust(...step);
  }

  release(input: Input) {
    clearTimeout(this.held.get(input)?.timer);
    this.held.delete(input);
  }

  clear() {
    for (const {timer} of this.held.values()) clearTimeout(timer);
    this.held.clear();
  }
}
