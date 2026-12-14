/** Trim capture latency at the end; pad an early release to preserve an existing dialogue interval. */
export function recordingSamples(decoded: Pick<AudioBuffer, "sampleRate" | "length" | "numberOfChannels" | "getChannelData">,
  durationUs: number, keepInterval: boolean): Float32Array {
  const limit = Math.ceil(Math.min(600_000_000, durationUs) / 1e6 * decoded.sampleRate);
  const samples = new Float32Array(keepInterval ? limit : Math.min(decoded.length, limit));
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = decoded.getChannelData(c);
    for (let i = 0; i < Math.min(samples.length, channel.length); i++) samples[i]! += channel[i]! / decoded.numberOfChannels;
  }
  return samples;
}
