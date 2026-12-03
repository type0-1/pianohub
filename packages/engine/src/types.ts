/** One note the lesson expects, derived from a parsed MusicXML/MIDI source file. */
export interface ExpectedNote {
  id: string;
  /** MIDI note number, 0-127, octave-specific. */
  pitch: number;
  /** Milliseconds on the lesson's clock (same clock as incoming note timestamps). */
  startTime: number;
  duration: number;
  /** Notes sharing a chordGroup must all be struck within the window to count as a complete chord. */
  chordGroup?: string;
  targetVelocity?: number;
}

export type NoteStatus = 'correct' | 'early' | 'late' | 'missed' | 'extra';

export interface NoteResult {
  /** null when status is 'extra' — there's no expected note to attach it to. */
  expectedNoteId: string | null;
  pitch: number;
  status: NoteStatus;
  /** 1 at the exact target time, decaying linearly to 0 at the tolerance window's edge. 0 for missed/extra. */
  timingScore: number;
  timestamp: number;
}

export interface MatcherOptions {
  /** Half-width of the matching window in ms either side of startTime. Default 150. */
  toleranceMs?: number;
  /** Within this many ms of startTime, a match is graded 'correct' rather than 'early'/'late'. Default 30. */
  tightToleranceMs?: number;
  /** Duplicate note-on messages on the same pitch within this many ms are debounced (key-bounce). Default 15. */
  debounceMs?: number;
  /** Extra notes up to this count don't incur a scoring penalty. Default 1. */
  freeExtraNotes?: number;
  /** Score penalty per extra note beyond freeExtraNotes. Default 0.05. */
  extraNotePenalty?: number;
}

export interface LessonScore {
  results: NoteResult[];
  /** Aggregate 0-1 score for the whole lesson. */
  score: number;
}
