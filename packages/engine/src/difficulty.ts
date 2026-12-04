import type { ExpectedNote } from './types.js';

export const DIFFICULTY_TIERS = [
  'early-beginner',
  'beginner',
  'early-intermediate',
  'intermediate',
  'late-intermediate',
  'original',
] as const;

export type DifficultyTier = (typeof DIFFICULTY_TIERS)[number];

export const DIFFICULTY_TIER_LABELS: Record<DifficultyTier, string> = {
  'early-beginner': 'Early beginner',
  beginner: 'Beginner',
  'early-intermediate': 'Early intermediate',
  intermediate: 'Intermediate',
  'late-intermediate': 'Late intermediate',
  original: 'Original',
};

interface TierConfig {
  /** How many simultaneous notes a chord may keep; 1 = melody only. */
  maxChordSize: number;
  /** Rhythm-quantization grid in ms, or null to leave timing untouched (the 'original' tier). */
  gridMs: number | null;
}

const TIER_CONFIG: Record<DifficultyTier, TierConfig> = {
  'early-beginner': { maxChordSize: 1, gridMs: 500 },
  beginner: { maxChordSize: 1, gridMs: 250 },
  'early-intermediate': { maxChordSize: 2, gridMs: 250 },
  intermediate: { maxChordSize: 3, gridMs: 125 },
  'late-intermediate': { maxChordSize: 5, gridMs: 125 },
  original: { maxChordSize: Infinity, gridMs: null },
};

/**
 * Derives a simplified difficulty tier from one real transcription — not a
 * separate transcription attempt. Melody-only tiers keep each onset's
 * highest-pitched note (the common "tune is in the top voice" assumption);
 * higher tiers keep progressively more of the original chord.
 */
export function levelDifficulty(notes: ExpectedNote[], tier: DifficultyTier): ExpectedNote[] {
  const config = TIER_CONFIG[tier];
  if (tier === 'original') return notes.map((note) => ({ ...note }));

  const quantize = (value: number): number =>
    config.gridMs ? Math.round(value / config.gridMs) * config.gridMs : value;

  const byStart = new Map<number, ExpectedNote[]>();
  for (const note of notes) {
    const startTime = quantize(note.startTime);
    const group = byStart.get(startTime) ?? [];
    group.push(note);
    byStart.set(startTime, group);
  }

  const result: ExpectedNote[] = [];
  let index = 0;
  for (const [startTime, group] of Array.from(byStart.entries()).sort((a, b) => a[0] - b[0])) {
    const kept = [...group].sort((a, b) => b.pitch - a.pitch).slice(0, config.maxChordSize);
    const chordGroup = kept.length > 1 ? `chord-${startTime}` : undefined;

    for (const note of kept) {
      const duration = config.gridMs ? Math.max(config.gridMs, quantize(note.duration)) : note.duration;
      result.push({
        id: `n${index}`,
        pitch: note.pitch,
        startTime,
        duration,
        ...(chordGroup ? { chordGroup } : {}),
      });
      index += 1;
    }
  }

  return result.sort((a, b) => a.startTime - b.startTime);
}
