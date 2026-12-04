import { describe, expect, it } from 'vitest';
import { estimateTempo } from './tempo';

describe('estimateTempo', () => {
  it('reads 120bpm off quarter notes spaced exactly 500ms apart', () => {
    const notes = [0, 500, 1000, 1500, 2000].map((startTime) => ({ startTime }));
    expect(estimateTempo(notes)).toBe(120);
  });

  it('folds a too-fast interval into the 60-180bpm range', () => {
    // 125ms apart is 480bpm raw; folding by half until it fits lands in range
    const notes = [0, 125, 250, 375, 500].map((startTime) => ({ startTime }));
    expect(estimateTempo(notes)).toBeGreaterThanOrEqual(60);
    expect(estimateTempo(notes)).toBeLessThanOrEqual(180);
  });

  it('falls back to 120 for fewer than two distinct onsets', () => {
    expect(estimateTempo([])).toBe(120);
    expect(estimateTempo([{ startTime: 0 }])).toBe(120);
    expect(estimateTempo([{ startTime: 0 }, { startTime: 0 }])).toBe(120);
  });
});
