import { DOMParser } from '@xmldom/xmldom';
import type { ExpectedNote } from './types.js';

/**
 * Parses the MusicXML subset PianoHub's drills/exercises actually need:
 * sequential measures, one or more parts merged into a single timeline,
 * <chord/>-grouped simultaneous notes, rests, and a single constant tempo.
 *
 * Explicitly out of scope for v1: repeats/codas, tuplets, grace notes, ties
 * (a tied note is treated as two separate notes), multiple voices within one
 * part (<backup>/<forward>), and tempo changes mid-piece. This covers scale
 * drills, Hanon-style exercises, and simple melodies — everything Phase 2
 * needs — without the complexity of a full MusicXML engine.
 */

const STEP_TO_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

interface TimedNote {
  pitch: number;
  startTime: number;
  duration: number;
}

function textOf(parent: Element, tag: string): string | null {
  const el = parent.getElementsByTagName(tag)[0];
  return el?.textContent ?? null;
}

function pitchToMidi(pitchEl: Element): number {
  const step = textOf(pitchEl, 'step') ?? 'C';
  const octave = Number(textOf(pitchEl, 'octave') ?? '4');
  const alter = Number(textOf(pitchEl, 'alter') ?? '0');
  const semitone = STEP_TO_SEMITONE[step] ?? 0;
  return semitone + alter + (octave + 1) * 12;
}

function parsePart(partEl: Element): TimedNote[] {
  const notes: TimedNote[] = [];
  let divisions = 1;
  let tempo = 120; // MusicXML tempo is always in quarter notes per minute
  let cursorTicks = 0;
  let pendingAdvance = 0;

  const measures = Array.from(partEl.getElementsByTagName('measure'));
  for (const measure of measures) {
    for (const child of Array.from(measure.childNodes)) {
      if (child.nodeType !== 1) continue; // element nodes only
      const el = child as unknown as Element;

      if (el.tagName === 'attributes') {
        const divisionsText = textOf(el, 'divisions');
        if (divisionsText) divisions = Number(divisionsText);
      }

      if (el.tagName === 'direction') {
        const soundEl = el.getElementsByTagName('sound')[0];
        const tempoAttr = soundEl?.getAttribute('tempo');
        if (tempoAttr) tempo = Number(tempoAttr);
      }

      if (el.tagName === 'note') {
        const isChord = el.getElementsByTagName('chord').length > 0;
        const isRest = el.getElementsByTagName('rest').length > 0;
        const durationTicks = Number(textOf(el, 'duration') ?? '0');

        if (!isChord) {
          cursorTicks += pendingAdvance;
          pendingAdvance = durationTicks;
        }

        if (!isRest) {
          const pitchEl = el.getElementsByTagName('pitch')[0];
          if (pitchEl) {
            const msPerTick = 60000 / tempo / divisions;
            notes.push({
              pitch: pitchToMidi(pitchEl),
              startTime: Math.round(cursorTicks * msPerTick),
              duration: Math.round(durationTicks * msPerTick),
            });
          }
        }
      }
    }
  }

  return notes;
}

export function parseMusicXmlToLesson(xml: string): ExpectedNote[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const parts = Array.from(doc.getElementsByTagName('part'));
  const allNotes = parts.flatMap((part) => parsePart(part as unknown as Element));

  // Group simultaneous notes (same startTime, possibly from different
  // parts/hands) into chords — only when more than one note shares an onset.
  const byStart = new Map<number, TimedNote[]>();
  for (const note of allNotes) {
    const group = byStart.get(note.startTime) ?? [];
    group.push(note);
    byStart.set(note.startTime, group);
  }

  const result: ExpectedNote[] = [];
  let index = 0;
  for (const [startTime, group] of Array.from(byStart.entries()).sort((a, b) => a[0] - b[0])) {
    const chordGroup = group.length > 1 ? `chord-${startTime}` : undefined;
    for (const note of group) {
      result.push({
        id: `n${index}`,
        pitch: note.pitch,
        startTime: note.startTime,
        duration: note.duration,
        ...(chordGroup ? { chordGroup } : {}),
      });
      index += 1;
    }
  }

  return result.sort((a, b) => a.startTime - b.startTime);
}
