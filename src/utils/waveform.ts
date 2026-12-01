const waveformCache = new Map<string, number[]>();

export function getFallbackWaveform(seedKey: string, barCount = 72): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < barCount; i++) {
    hash ^= i * 37 + 13;
    hash = Math.imul(hash, 16777619);
    const norm = ((hash >>> 0) % 1000) / 1000;
    const envelope = Math.sin((i / barCount) * Math.PI) * 0.45 + 0.55;
    bars.push(Math.max(0.14, Math.min(1, (0.25 + norm * 0.75) * envelope)));
  }
  return bars;
}

export async function extractWaveformPeaks(
  blob: Blob,
  cacheKey: string,
  barCount = 72
): Promise<number[]> {
  const cached = waveformCache.get(cacheKey);
  if (cached && cached.length === barCount) {
    return cached;
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return getFallbackWaveform(cacheKey, barCount);
    }

    const arrayBuffer = await blob.arrayBuffer();
    const ctx = new AudioCtx();
    try {
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const channelData = audioBuffer.getChannelData(0);
      const samplesPerBar = Math.max(1, Math.floor(channelData.length / barCount));
      const peaks: number[] = [];
      let maxPeak = 0.001;

      for (let i = 0; i < barCount; i++) {
        const start = i * samplesPerBar;
        const end = Math.min(channelData.length, start + samplesPerBar);
        let sumSq = 0;
        let step = Math.max(1, Math.floor((end - start) / 120));
        let count = 0;
        for (let s = start; s < end; s += step) {
          const val = channelData[s];
          sumSq += val * val;
          count++;
        }
        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        peaks.push(rms);
        if (rms > maxPeak) maxPeak = rms;
      }

      const normalized = peaks.map((p) => Math.max(0.1, Math.min(1, p / maxPeak)));
      waveformCache.set(cacheKey, normalized);
      return normalized;
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    const fallback = getFallbackWaveform(cacheKey, barCount);
    waveformCache.set(cacheKey, fallback);
    return fallback;
  }
}
