import { describe, expect, it } from 'vitest';
import { levelDifficulty, DIFFICULTY_TIERS } from './difficulty';
import type { ExpectedNote } from './types';

// A short two-hand passage: a melody note at each onset plus a 3-note chord
// underneath on every other onset, so chord-reduction and rhythm-quantization
// both have something to act on.
const SAMPLE: ExpectedNote[] = [
  { id: 'n0', pitch: 72, startTime: 0, duration: 200 },
  { id: 'n1', pitch: 60, startTime: 0, duration: 200, chordGroup: 'c0' },
  { id: 'n2', pitch: 64, startTime: 0, duration: 200, chordGroup: 'c0' },
  { id: 'n3', pitch: 67, startTime: 0, duration: 200, chordGroup: 'c0' },
  { id: 'n4', pitch: 74, startTime: 220, duration: 200 },
  { id: 'n5', pitch: 76, startTime: 440, duration: 200 },
  { id: 'n6', pitch: 60, startTime: 440, duration: 200, chordGroup: 'c1' },
  { id: 'n7', pitch: 64, startTime: 440, duration: 200, chordGroup: 'c1' },
];

describe('levelDifficulty', () => {
  it('passes the original tier through unchanged (aside from a defensive copy)', () => {
    const result = levelDifficulty(SAMPLE, 'original');
    expect(result).toEqual(SAMPLE);
    expect(result).not.toBe(SAMPLE);
  });

  it('melody-only tiers keep exactly the highest note per onset and never emit a chordGroup', () => {
    const result = levelDifficulty(SAMPLE, 'early-beginner'); // 500ms grid
    expect(result.every((note) => note.chordGroup === undefined)).toBe(true);
    // the 500ms grid quantizes both the t=0 chord and the t=220 melody note
    // into the same onset, so only the single highest pitch there (74)
    // survives, followed by the t=440 group's highest pitch (76)
    expect(result.map((n) => n.pitch)).toEqual([74, 76]);
  });

  it('keeps more of the chord as the tier allows larger chords', () => {
    const earlyIntermediate = levelDifficulty(SAMPLE, 'early-intermediate'); // maxChordSize 2
    const lateIntermediate = levelDifficulty(SAMPLE, 'late-intermediate'); // maxChordSize 5

    const chordAt0Early = earlyIntermediate.filter((n) => n.startTime === 0);
    const chordAt0Late = lateIntermediate.filter((n) => n.startTime === 0);

    expect(chordAt0Early.length).toBeLessThanOrEqual(2);
    expect(chordAt0Late.length).toBeGreaterThanOrEqual(chordAt0Early.length);
  });

  it('quantizes onsets onto each tier\'s rhythm grid', () => {
    const result = levelDifficulty(SAMPLE, 'beginner'); // 250ms grid
    for (const note of result) {
      expect(note.startTime % 250).toBe(0);
    }
  });

  it('defines all six tiers in beginner-to-original order', () => {
    expect(DIFFICULTY_TIERS).toEqual([
      'early-beginner',
      'beginner',
      'early-intermediate',
      'intermediate',
      'late-intermediate',
      'original',
    ]);
  });
});
