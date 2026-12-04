import type { ExpectedNote, LessonScore, MatcherOptions, NoteResult, NoteStatus } from './types.js';

const DEFAULTS = {
  toleranceMs: 150,
  tightToleranceMs: 30,
  debounceMs: 15,
  freeExtraNotes: 1,
  extraNotePenalty: 0.05,
} satisfies Required<MatcherOptions>;

interface TrackedNote extends ExpectedNote {
  matchedResult: NoteResult | null;
  missedEmitted: boolean;
}

/**
 * Matches a live stream of MIDI note-on/off events against a lesson's expected-note
 * sequence. Callers (e.g. a Web MIDI listener timestamped off an AudioContext clock)
 * feed real timestamps in; this class has no notion of wall-clock time itself, which
 * keeps it fully deterministic and trivial to unit test.
 */
export class LessonMatcher {
  private readonly notes: TrackedNote[];
  private readonly options: Required<MatcherOptions>;
  private readonly results: NoteResult[] = [];
  private readonly lastResultByPitch = new Map<number, NoteResult>();
  private extraCount = 0;

  constructor(expectedNotes: ExpectedNote[], options: MatcherOptions = {}) {
    this.notes = expectedNotes
      .map((note) => ({ ...note, matchedResult: null, missedEmitted: false }))
      .sort((a, b) => a.startTime - b.startTime);
    this.options = { ...DEFAULTS, ...options };
  }

  onNoteOn(pitch: number, timestamp: number, _velocity: number): NoteResult {
    this.flushMissed(timestamp);

    const lastResult = this.lastResultByPitch.get(pitch);
    if (lastResult && timestamp - lastResult.timestamp < this.options.debounceMs) {
      return lastResult;
    }

    const candidate = this.findCandidate(pitch, timestamp);
    const result = candidate ? this.matchNote(candidate, timestamp) : this.extraResult(pitch, timestamp);

    this.results.push(result);
    this.lastResultByPitch.set(pitch, result);
    return result;
  }

  // Accepted for API stability; note-off/duration/sustain grading is a later phase.
  onNoteOff(_pitch: number, _timestamp: number): void {}

  /** Marks any expected note whose window has closed with no match as 'missed'. */
  flushMissed(currentTime: number): NoteResult[] {
    const newlyMissed: NoteResult[] = [];
    for (const note of this.notes) {
      const windowEnd = note.startTime + this.options.toleranceMs;
      if (!note.matchedResult && !note.missedEmitted && windowEnd < currentTime) {
        note.missedEmitted = true;
        const result: NoteResult = {
          expectedNoteId: note.id,
          pitch: note.pitch,
          status: 'missed',
          timingScore: 0,
          timestamp: currentTime,
        };
        note.matchedResult = result;
        this.results.push(result);
        newlyMissed.push(result);
      }
    }
    return newlyMissed;
  }

  getScore(): LessonScore {
    if (this.notes.length === 0) {
      return { results: this.results, score: 0 };
    }

    const chordGroupScores = new Map<string, { total: number; size: number }>();
    for (const note of this.notes) {
      if (!note.chordGroup) continue;
      const entry = chordGroupScores.get(note.chordGroup) ?? { total: 0, size: 0 };
      entry.size += 1;
      entry.total += note.matchedResult?.timingScore ?? 0;
      chordGroupScores.set(note.chordGroup, entry);
    }

    let sum = 0;
    for (const note of this.notes) {
      if (note.chordGroup) {
        const entry = chordGroupScores.get(note.chordGroup);
        sum += entry ? entry.total / entry.size : 0;
      } else {
        sum += note.matchedResult?.timingScore ?? 0;
      }
    }

    const base = sum / this.notes.length;
    const penalizedExtras = Math.max(0, this.extraCount - this.options.freeExtraNotes);
    const score = Math.max(0, Math.min(1, base - penalizedExtras * this.options.extraNotePenalty));
    return { results: this.results, score };
  }

  private findCandidate(pitch: number, timestamp: number): TrackedNote | null {
    let best: TrackedNote | null = null;
    let bestDiff = Infinity;
    for (const note of this.notes) {
      if (note.pitch !== pitch || note.matchedResult) continue;
      const diff = Math.abs(timestamp - note.startTime);
      if (diff <= this.options.toleranceMs && diff < bestDiff) {
        best = note;
        bestDiff = diff;
      }
    }
    return best;
  }

  private matchNote(note: TrackedNote, timestamp: number): NoteResult {
    const diff = timestamp - note.startTime;
    const absDiff = Math.abs(diff);
    const timingScore = Math.max(0, 1 - absDiff / this.options.toleranceMs);
    const status: NoteStatus = absDiff <= this.options.tightToleranceMs ? 'correct' : diff < 0 ? 'early' : 'late';
    const result: NoteResult = {
      expectedNoteId: note.id,
      pitch: note.pitch,
      status,
      timingScore,
      timestamp,
    };
    note.matchedResult = result;
    return result;
  }

  private extraResult(pitch: number, timestamp: number): NoteResult {
    this.extraCount += 1;
    return { expectedNoteId: null, pitch, status: 'extra', timingScore: 0, timestamp };
  }
}
