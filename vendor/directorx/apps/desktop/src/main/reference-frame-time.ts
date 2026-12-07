/** Read the selected decoded image's PTS on the source clock. Run FFmpeg with
 * -copyts -start_at_zero and showinfo. Seeking may land on the following frame. */
export function referenceFrameTimeUs(log: string, pictureStartUs: number, last = false): number | undefined {
  const base = /config in time_base:\s*(\d+)\/(\d+)/.exec(log);
  const frame = last ? Array.from(log.matchAll(/\bn:\s*\d+\s+pts:\s*(-?\d+)/g)).at(-1) : /\bn:\s*0\s+pts:\s*(-?\d+)/.exec(log);
  if (!base || !frame || Number(base[2]) <= 0) return;
  const us = Math.round(Number(frame[1]) * Number(base[1]) / Number(base[2]) * 1_000_000);
  return Number.isSafeInteger(us) ? us - pictureStartUs : undefined;
}
