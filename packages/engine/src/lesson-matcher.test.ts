import { describe, expect, it } from 'vitest';
import { LessonMatcher } from './lesson-matcher';
import type { ExpectedNote } from './types';

const note = (overrides: Partial<ExpectedNote> & Pick<ExpectedNote, 'id' | 'pitch' | 'startTime'>): ExpectedNote => ({
  duration: 200,
  ...overrides,
});

describe('LessonMatcher', () => {
  it('scores an exact-time hit as correct with timingScore 1', () => {
    const matcher = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })]);
    const result = matcher.onNoteOn(60, 1000, 100);
    expect(result).toMatchObject({ expectedNoteId: 'n1', status: 'correct', timingScore: 1 });
  });

  it('decays the timing score linearly towards the window edge', () => {
    const matcher = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })], { toleranceMs: 150 });
    // 75ms late = half the 150ms window
    const result = matcher.onNoteOn(60, 1075, 100);
    expect(result.status).toBe('late');
    expect(result.timingScore).toBeCloseTo(0.5, 5);
  });

  it('still matches exactly at the window edge, and misses just past it', () => {
    const atEdge = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })], { toleranceMs: 150 });
    const edgeResult = atEdge.onNoteOn(60, 1150, 100);
    expect(edgeResult).toMatchObject({ expectedNoteId: 'n1', status: 'late', timingScore: 0 });

    const pastEdge = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })], { toleranceMs: 150 });
    const missedResult = pastEdge.onNoteOn(60, 1151, 100);
    expect(missedResult.status).toBe('extra'); // the late note-on no longer matches n1...
    const { results } = pastEdge.getScore();
    expect(results.some((r) => r.expectedNoteId === 'n1' && r.status === 'missed')).toBe(true); // ...which is missed
  });

  it('marks a note missed once its window closes with nothing played', () => {
    const matcher = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })], { toleranceMs: 150 });
    const missed = matcher.flushMissed(1151);
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatchObject({ expectedNoteId: 'n1', status: 'missed', timingScore: 0 });
    // calling it again doesn't double-report the same note
    expect(matcher.flushMissed(2000)).toHaveLength(0);
  });

  it('logs an unexpected note as extra without disrupting other matches', () => {
    const matcher = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })]);
    const extra = matcher.onNoteOn(67, 1000, 100); // pitch 67 isn't expected at all
    expect(extra).toMatchObject({ expectedNoteId: null, status: 'extra', timingScore: 0 });

    const matched = matcher.onNoteOn(60, 1000, 100);
    expect(matched).toMatchObject({ expectedNoteId: 'n1', status: 'correct' });
  });

  it('gives a chord full credit only when every member is hit, else partial credit', () => {
    const chord: ExpectedNote[] = [
      note({ id: 'c1', pitch: 60, startTime: 1000, chordGroup: 'chord-1' }),
      note({ id: 'c2', pitch: 64, startTime: 1000, chordGroup: 'chord-1' }),
      note({ id: 'c3', pitch: 67, startTime: 1000, chordGroup: 'chord-1' }),
    ];

    const fullChord = new LessonMatcher(chord);
    fullChord.onNoteOn(60, 1000, 100);
    fullChord.onNoteOn(64, 1000, 100);
    fullChord.onNoteOn(67, 1000, 100);
    expect(fullChord.getScore().score).toBeCloseTo(1, 5);

    const partialChord = new LessonMatcher(chord, { toleranceMs: 150 });
    partialChord.onNoteOn(60, 1000, 100); // only 1 of 3 notes played
    partialChord.flushMissed(2000);
    // all three expected notes share the chord's (1/3) group score, so the lesson score is 1/3
    expect(partialChord.getScore().score).toBeCloseTo(1 / 3, 5);
  });

  it('debounces duplicate note-on messages on the same pitch within the debounce window', () => {
    const matcher = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })], { debounceMs: 15 });
    const first = matcher.onNoteOn(60, 1000, 100);
    const bounce = matcher.onNoteOn(60, 1005, 100); // 5ms later — hardware bounce
    expect(bounce).toBe(first);
    expect(matcher.getScore().results.filter((r) => r.pitch === 60)).toHaveLength(1);
  });

  it('does not debounce a second legitimate press of the same pitch outside the debounce window', () => {
    const matcher = new LessonMatcher(
      [
        note({ id: 'n1', pitch: 60, startTime: 1000 }),
        note({ id: 'n2', pitch: 60, startTime: 1200 }),
      ],
      { toleranceMs: 150 },
    );
    const firstHit = matcher.onNoteOn(60, 1000, 100);
    const secondHit = matcher.onNoteOn(60, 1200, 100); // 200ms later, a real repeated note
    expect(firstHit.expectedNoteId).toBe('n1');
    expect(secondHit.expectedNoteId).toBe('n2');
    expect(secondHit).not.toBe(firstHit);
  });

  it('accepts onNoteOff without throwing (duration grading is not implemented yet)', () => {
    const matcher = new LessonMatcher([note({ id: 'n1', pitch: 60, startTime: 1000 })]);
    matcher.onNoteOn(60, 1000, 100);
    expect(() => matcher.onNoteOff(60, 1200)).not.toThrow();
  });

  it('scores a short mixed lesson end to end (correct, missed, extra, partial chord)', () => {
    const lesson: ExpectedNote[] = [
      note({ id: 'n1', pitch: 60, startTime: 0 }), // will be hit correct
      note({ id: 'n2', pitch: 62, startTime: 500 }), // will be missed
      note({ id: 'c1', pitch: 64, startTime: 1000, chordGroup: 'chord-1' }), // chord, both hit
      note({ id: 'c2', pitch: 67, startTime: 1000, chordGroup: 'chord-1' }),
    ];
    const matcher = new LessonMatcher(lesson, { toleranceMs: 150 });

    matcher.onNoteOn(60, 0, 100); // n1: correct, timingScore 1
    matcher.onNoteOn(71, 500, 100); // unrelated extra note
    matcher.onNoteOn(64, 1000, 100); // c1: correct
    matcher.onNoteOn(67, 1000, 100); // c2: correct
    matcher.flushMissed(5000); // n2 never played -> missed

    const { score, results } = matcher.getScore();
    expect(results.find((r) => r.expectedNoteId === 'n2')?.status).toBe('missed');
    // (1 + 0 + 1 + 1) / 4 expected notes = 0.75; the one extra note is within the free allowance
    expect(score).toBeCloseTo(0.75, 5);
  });
});
