export { LessonMatcher } from './lesson-matcher.js';
export type { ExpectedNote, LessonScore, MatcherOptions, NoteResult, NoteStatus } from './types.js';
export { parseMusicXmlToLesson } from './musicxml.js';
export { notesToMusicXml } from './notes-to-musicxml.js';
export { levelDifficulty, DIFFICULTY_TIERS, DIFFICULTY_TIER_LABELS } from './difficulty.js';
export type { DifficultyTier } from './difficulty.js';
export { estimateTempo } from './tempo.js';
