import { describe, expect, it } from 'vitest';
import { notesToMusicXml } from './notes-to-musicxml';
import { parseMusicXmlToLesson } from './musicxml';
import type { ExpectedNote } from './types';

describe('notesToMusicXml', () => {
  it('round-trips a simple melody through parseMusicXmlToLesson', () => {
    // Quarter notes at 120bpm (500ms apart) land exactly on the 16th-note
    // grid notesToMusicXml quantizes to, so this round-trip should be exact.
    const notes: ExpectedNote[] = [
      { id: 'a', pitch: 60, startTime: 0, duration: 500 },
      { id: 'b', pitch: 64, startTime: 500, duration: 500 },
      { id: 'c', pitch: 67, startTime: 1000, duration: 500 },
      { id: 'd', pitch: 72, startTime: 1500, duration: 500 },
    ];

    const xml = notesToMusicXml(notes, { tempo: 120 });
    const parsed = parseMusicXmlToLesson(xml);

    expect(parsed.map((n) => n.pitch)).toEqual([60, 64, 67, 72]);
    expect(parsed.map((n) => n.startTime)).toEqual([0, 500, 1000, 1500]);
  });

  it('represents simultaneous notes as a chord', () => {
    const notes: ExpectedNote[] = [
      { id: 'a', pitch: 60, startTime: 0, duration: 1000 },
      { id: 'b', pitch: 64, startTime: 0, duration: 1000 },
      { id: 'c', pitch: 67, startTime: 0, duration: 1000 },
    ];

    const xml = notesToMusicXml(notes, { tempo: 120 });
    const parsed = parseMusicXmlToLesson(xml);

    expect(parsed).toHaveLength(3);
    const chordGroups = new Set(parsed.map((n) => n.chordGroup));
    expect(chordGroups.size).toBe(1);
    expect(parsed.every((n) => n.chordGroup !== undefined)).toBe(true);
  });

  it('fills silence with rests, producing a valid parseable score', () => {
    const notes: ExpectedNote[] = [
      { id: 'a', pitch: 60, startTime: 0, duration: 250 },
      { id: 'b', pitch: 64, startTime: 1500, duration: 250 },
    ];

    const xml = notesToMusicXml(notes, { tempo: 120 });
    const parsed = parseMusicXmlToLesson(xml);

    expect(parsed.map((n) => n.pitch)).toEqual([60, 64]);
    expect(parsed[0]?.startTime).toBe(0);
    expect(parsed[1]?.startTime).toBe(1500);
  });

  it('produces a valid score even with no notes at all', () => {
    const xml = notesToMusicXml([], { tempo: 120 });
    expect(() => parseMusicXmlToLesson(xml)).not.toThrow();
  });
});
