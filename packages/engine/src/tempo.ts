/**
 * Rough tempo estimate from a transcription's note onsets: median inter-onset
 * interval, folded by octaves (halving/doubling) into a plausible 60-180bpm
 * range. Good enough to drive rhythm quantization and a displayed tempo —
 * not a real beat-tracking algorithm.
 */
export function estimateTempo(notes: { startTime: number }[]): number {
  const onsets = [...new Set(notes.map((n) => n.startTime))].sort((a, b) => a - b);
  if (onsets.length < 2) return 120;

  const intervals: number[] = [];
  for (let i = 1; i < onsets.length; i += 1) {
    const prev = onsets[i - 1];
    const curr = onsets[i];
    if (prev === undefined || curr === undefined) continue;
    const interval = curr - prev;
    if (interval > 0) intervals.push(interval);
  }
  if (intervals.length === 0) return 120;

  intervals.sort((a, b) => a - b);
  const median = intervals[Math.floor(intervals.length / 2)];
  if (!median || median <= 0) return 120;

  let bpm = 60000 / median;
  while (bpm < 60) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return Math.round(bpm);
}
