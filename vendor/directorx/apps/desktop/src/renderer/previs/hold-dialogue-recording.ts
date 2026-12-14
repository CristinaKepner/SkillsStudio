/** Key repeat never creates another take; release also cancels a pending permission request. */
export class HoldDialogueRecording {
  private held = false;
  constructor(private start: () => void, private stop: () => void) {}
  press(repeat: boolean): void {
    if (repeat || this.held) return;
    this.held = true; this.start();
  }
  release(): void { if (this.held) { this.held = false; this.stop(); } }
}
