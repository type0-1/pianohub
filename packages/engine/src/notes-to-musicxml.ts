import type { ExpectedNote } from './types.js';

/**
 * The reverse of musicxml.ts: a best-effort, intentionally rough MusicXML
 * generator for a transcribed (not hand-curated) ExpectedNote[]. Quantizes to
 * a 16th-note grid in a fixed 4/4 meter and never ties notes across chunks —
 * a note or chord that's held longer than one notateable duration is
 * re-struck at each chunk boundary rather than shown as tied. That's a
 * deliberate, documented simplification (per the "rough notation now, polish
 * later" scope): the matching engine and falling-notes view don't go through
 * this at all (they use the quantized notes directly), only the OSMD
 * display does.
 */

const DIVISIONS = 4; // ticks per quarter note -> 16th-note resolution
const BEATS_PER_MEASURE = 4;
const TICKS_PER_MEASURE = DIVISIONS * BEATS_PER_MEASURE; // 16

const TYPE_BY_TICKS: Record<number, string> = { 16: 'whole', 8: 'half', 4: 'quarter', 2: 'eighth', 1: '16th' };
const POWERS_OF_TWO = [16, 8, 4, 2, 1];

/** Greedily decomposes any 1-16 tick span into whole/half/quarter/eighth/16th chunks (always exact, never overshoots). */
function decomposeTicks(length: number): number[] {
  const chunks: number[] = [];
  let remaining = length;
  for (const size of POWERS_OF_TWO) {
    while (remaining >= size) {
      chunks.push(size);
      remaining -= size;
    }
  }
  return chunks;
}

const SEMITONE_TO_STEP: [step: string, alter: number][] = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['D', 1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['G', 1],
  ['A', 0],
  ['A', 1],
  ['B', 0],
];

function pitchXml(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const semitone = ((midi % 12) + 12) % 12;
  const entry = SEMITONE_TO_STEP[semitone] ?? ['C', 0];
  const [step, alter] = entry;
  return `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
}

function keyOf(pitches: number[]): string {
  return [...new Set(pitches)].sort((a, b) => a - b).join(',');
}

export function notesToMusicXml(notes: ExpectedNote[], options: { tempo?: number; title?: string } = {}): string {
  const tempo = options.tempo ?? 120;
  const title = options.title ?? 'Transcribed song';
  const msPerTick = 60000 / tempo / DIVISIONS;

  const quantized = notes.map((note) => ({
    pitch: note.pitch,
    startTick: Math.max(0, Math.round(note.startTime / msPerTick)),
    durationTicks: Math.max(1, Math.round(note.duration / msPerTick)),
  }));

  const totalTicks = quantized.length
    ? Math.max(...quantized.map((note) => note.startTick + note.durationTicks))
    : TICKS_PER_MEASURE;
  const measureCount = Math.max(1, Math.ceil(totalTicks / TICKS_PER_MEASURE));
  const timelineLength = measureCount * TICKS_PER_MEASURE;

  const soundingAt: number[][] = Array.from({ length: timelineLength }, () => []);
  for (const note of quantized) {
    const end = Math.min(timelineLength, note.startTick + note.durationTicks);
    for (let t = note.startTick; t < end; t += 1) {
      soundingAt[t]?.push(note.pitch);
    }
  }

  let measuresXml = '';
  for (let m = 0; m < measureCount; m += 1) {
    let measureXml = '';
    let posInMeasure = 0;

    while (posInMeasure < TICKS_PER_MEASURE) {
      const globalTick = m * TICKS_PER_MEASURE + posInMeasure;
      const currentKey = keyOf(soundingAt[globalTick] ?? []);

      let runLength = 1;
      while (
        posInMeasure + runLength < TICKS_PER_MEASURE &&
        keyOf(soundingAt[globalTick + runLength] ?? []) === currentKey
      ) {
        runLength += 1;
      }

      const pitches = [...new Set(soundingAt[globalTick] ?? [])].sort((a, b) => a - b);
      for (const chunkTicks of decomposeTicks(runLength)) {
        const type = TYPE_BY_TICKS[chunkTicks];
        if (pitches.length === 0) {
          measureXml += `<note><rest/><duration>${chunkTicks}</duration><type>${type}</type></note>`;
        } else {
          pitches.forEach((pitch, i) => {
            const chordTag = i > 0 ? '<chord/>' : '';
            measureXml += `<note>${chordTag}${pitchXml(pitch)}<duration>${chunkTicks}</duration><type>${type}</type></note>`;
          });
        }
      }

      posInMeasure += runLength;
    }

    const attributes =
      m === 0
        ? `<attributes><divisions>${DIVISIONS}</divisions><key><fifths>0</fifths></key><time><beats>${BEATS_PER_MEASURE}</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempo}</per-minute></metronome></direction-type><sound tempo="${tempo}"/></direction>`
        : '';

    measuresXml += `<measure number="${m + 1}">${attributes}${measureXml}</measure>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>${title}</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">${measuresXml}</part>
</score-partwise>`;
}
