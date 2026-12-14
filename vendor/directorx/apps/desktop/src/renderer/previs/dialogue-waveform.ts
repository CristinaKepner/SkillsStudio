/** Missing entries are loading; null means decoding failed. Zero peaks are valid silence. */
export type DialogueWaveforms = ReadonlyMap<string, readonly number[] | null>;

/** Max-pool each visible source interval so short syllables survive timeline downsampling. */
export function dialogueWaveformSamples(peaks: readonly number[], audioDurationUs: number,
  offsetUs: number, visibleDurationUs: number, count = 64): number[] {
  if (!peaks.length || audioDurationUs <= 0 || visibleDurationUs <= 0) return [];
  return Array.from({ length: count }, (_, i) => {
    const start = (offsetUs + i / count * visibleDurationUs) / audioDurationUs * peaks.length;
    const end = (offsetUs + (i + 1) / count * visibleDurationUs) / audioDurationUs * peaks.length;
    let peak = 0;
    for (let bin = Math.max(0, Math.floor(start)); bin < Math.min(peaks.length, Math.ceil(end)); bin++)
      peak = Math.max(peak, peaks[bin] ?? 0);
    return peak;
  });
}
