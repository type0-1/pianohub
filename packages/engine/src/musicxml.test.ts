import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseMusicXmlToLesson } from './musicxml';

const here = dirname(fileURLToPath(import.meta.url));

describe('parseMusicXmlToLesson', () => {
  it('parses the Hanon-style fixture into a flat, correctly-timed note sequence', () => {
    const xml = readFileSync(join(here, 'fixtures/hanon-1.musicxml'), 'utf-8');
    const notes = parseMusicXmlToLesson(xml);

    const expectedPitches = [
      60, 64, 65, 67, 69, 67, 65, 64, // measure 1: C E F G A G F E
      62, 65, 67, 69, 71, 69, 67, 65, // measure 2: D F G A B A G F
    ];

    expect(notes).toHaveLength(16);
    expect(notes.map((n) => n.pitch)).toEqual(expectedPitches);

    // 120bpm, eighth notes -> 250ms apart, 250ms long, no gaps
    notes.forEach((note, i) => {
      expect(note.startTime).toBe(i * 250);
      expect(note.duration).toBe(250);
      expect(note.chordGroup).toBeUndefined();
    });
  });

  it('groups simultaneous notes (<chord/>) into one chordGroup, independent of melody notes', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <direction><sound tempo="60"/></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><rest/><duration>1</duration><type>quarter</type></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>
    </measure>
  </part>
</score-partwise>`;

    const notes = parseMusicXmlToLesson(xml);

    // C4 alone, then E4+G4 as a chord at the same onset, a rest advances the
    // clock with nothing emitted, then a final lone C5.
    expect(notes).toHaveLength(4);

    const c4 = notes.find((n) => n.pitch === 60)!;
    const e4 = notes.find((n) => n.pitch === 64)!;
    const g4 = notes.find((n) => n.pitch === 67)!;
    const c5 = notes.find((n) => n.pitch === 72)!;

    expect(c4.startTime).toBe(0);
    expect(c4.chordGroup).toBeUndefined();

    expect(e4.startTime).toBe(1000); // 60bpm quarter note = 1000ms
    expect(g4.startTime).toBe(1000);
    expect(e4.chordGroup).toBeDefined();
    expect(e4.chordGroup).toBe(g4.chordGroup);

    // rest occupies the slot at 2000ms, so the final note lands at 3000ms
    expect(c5.startTime).toBe(3000);
    expect(c5.chordGroup).toBeUndefined();
  });
});
