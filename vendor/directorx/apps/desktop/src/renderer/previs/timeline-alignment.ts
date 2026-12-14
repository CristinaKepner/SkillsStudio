import "./timeline-alignment.css";

export type AlignmentPart = "move" | "start" | "end";
/** Return the closest edge correction. The caller retains its own trim and duration bounds. */
export function snapTimelineEdges(startUs: number, endUs: number, part: AlignmentPart,
  targets: readonly number[], toleranceUs: number): { deltaUs: number; guideUs: number | null } {
  let deltaUs = 0, guideUs: number | null = null, distance = Math.max(0, toleranceUs) + 1;
  for (const target of targets) for (const edge of part === "move" ? [startUs, endUs] : [part === "start" ? startUs : endUs]) {
    const difference = target - edge;
    if (Number.isFinite(difference) && Math.abs(difference) <= toleranceUs && Math.abs(difference) < distance) {
      deltaUs = difference; guideUs = target; distance = Math.abs(difference);
    }
  }
  return { deltaUs, guideUs };
}

/** A drag snapshots only rendered, onscreen edges, in the displayed timeline clock. */
export class TimelineAlignment {
  readonly targets: number[] = [];
  private guide: HTMLDivElement | null = null;
  private host: HTMLElement | null;
  private lane: HTMLElement | null;
  constructor(private target: HTMLElement, excludeId: string) {
    this.host = target.closest<HTMLElement>(".stage-track-scroll");
    this.lane = target.closest<HTMLElement>(".stage-track-lane");
    if (!this.host) return;
    const bounds = this.host.getBoundingClientRect();
    const rulerBottom = this.host.querySelector(".stage-track-ruler")?.getBoundingClientRect().bottom ?? bounds.top;
    for (const block of this.host.querySelectorAll<HTMLElement>("[data-timeline-id][data-timeline-start][data-timeline-end]")) {
      if (block.dataset.timelineId === excludeId || !block.getClientRects().length) continue;
      const rect = block.getBoundingClientRect(), lane = block.closest<HTMLElement>(".stage-track-lane")?.getBoundingClientRect();
      if (!lane || rect.width <= 0 || rect.height <= 0 || rect.bottom <= Math.max(bounds.top, rulerBottom) || rect.top >= bounds.bottom) continue;
      const left = Math.max(bounds.left + 164, lane.left), right = Math.min(bounds.right, lane.right);
      if (rect.left >= left && rect.left <= right) this.targets.push(Number(block.dataset.timelineStart));
      if (rect.right >= left && rect.right <= right) this.targets.push(Number(block.dataset.timelineEnd));
    }
  }
  show(timeUs: number | null, durationUs: number): void {
    if (timeUs === null || !this.host || !this.lane || durationUs <= 0) { this.clear(); return; }
    const bounds = this.host.getBoundingClientRect(), lane = this.lane.getBoundingClientRect();
    const x = lane.left + timeUs / durationUs * lane.width;
    if (x < bounds.left + 164 || x > bounds.right) { this.clear(); return; }
    if (!this.guide) {
      this.guide = this.target.ownerDocument.createElement("div");
      this.guide.className = "stage-timeline-alignment";
      this.guide.setAttribute("aria-hidden", "true");
      this.target.ownerDocument.body.append(this.guide);
    }
    Object.assign(this.guide.style, { left: `${x}px`, top: `${bounds.top}px`, height: `${bounds.height}px` });
    this.guide.textContent = `${(timeUs / 1e6).toFixed(2)} s`;
  }
  clear(): void { this.guide?.remove(); this.guide = null; }
}
