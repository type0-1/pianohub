import { useEffect, useRef, useState } from 'react';
import { LessonMatcher, parseMusicXmlToLesson } from '@pianohub/engine';
import type { NoteResult } from '@pianohub/engine';
// Shared content fixture lives in the engine package, read as a raw string.
import hanonXml from '../../../../packages/engine/src/fixtures/hanon-1.musicxml?raw';
import { listenToAllMidiInputs } from '../midi';
import { listenToComputerKeyboard } from '../keyboardInput';
import { unlockAudio } from '../audioContext';
import { playFeedback } from '../synth';
import { ensureInstrumentLoaded, playInstrumentNote } from '../instruments';
import { FallingNotes } from './FallingNotes';
import './ReadingLesson.css';

const LESSON_NOTES = parseMusicXmlToLesson(hanonXml);
const LOW_PITCH = 55; // G3
const HIGH_PITCH = 84; // C6 — comfortably spans this lesson's C4–B4 range
const INSTRUMENT_ID = 'acoustic-piano';

type Phase = 'idle' | 'listening' | 'finished';

export function ReadingLesson() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const matcherRef = useRef<LessonMatcher | null>(null);
  const startRef = useRef<number | null>(null);
  const phaseRef = useRef<Phase>('idle');

  const [osmdReady, setOsmdReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [results, setResults] = useState<NoteResult[]>([]);
  const [score, setScore] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Render the same MusicXML file via OSMD — real engraving, independent of
  // the lightweight parse musicxml.ts does for the matching engine's data.
  // Dynamically imported: OSMD is a large dependency that only this view needs.
  useEffect(() => {
    if (!containerRef.current) return;
    let destroyed = false;
    let osmdInstance: InstanceType<typeof import('opensheetmusicdisplay').OpenSheetMusicDisplay> | null = null;

    import('opensheetmusicdisplay')
      .then(({ OpenSheetMusicDisplay }) => {
        if (destroyed || !containerRef.current) return;
        const osmd = new OpenSheetMusicDisplay(containerRef.current, { autoResize: true, drawTitle: true });
        osmdInstance = osmd;
        return osmd.load(hanonXml).then(() => {
          if (destroyed) return;
          osmd.render();
          setOsmdReady(true);
        });
      })
      .catch((error: unknown) => {
        console.error('Failed to load/render the lesson score', error);
      });

    return () => {
      destroyed = true;
      osmdInstance?.destroy();
    };
  }, []);

  useEffect(() => {
    void ensureInstrumentLoaded(INSTRUMENT_ID);

    const handleNoteOn = (pitch: number, timestamp: number, velocity: number) => {
      void unlockAudio();
      playInstrumentNote(INSTRUMENT_ID, pitch, velocity);

      const matcher = matcherRef.current;
      const start = startRef.current;
      if (!matcher || start === null || phaseRef.current !== 'listening') return;

      const result = matcher.onNoteOn(pitch, timestamp - start, velocity);
      setResults((prev) => [...prev, result]);
      playFeedback(result.status);
    };

    const handleNoteOff = (pitch: number, timestamp: number) => {
      const matcher = matcherRef.current;
      const start = startRef.current;
      if (!matcher || start === null) return;
      matcher.onNoteOff(pitch, timestamp - start);
    };

    listenToAllMidiInputs((event) => {
      if (event.type === 'on') handleNoteOn(event.pitch, event.timestamp, event.velocity);
      else handleNoteOff(event.pitch, event.timestamp);
    }).catch(() => {
      // No Web MIDI support/hardware — computer-keyboard input below still works.
    });

    const stopComputerKeyboard = listenToComputerKeyboard((event) => {
      if (event.type === 'on') handleNoteOn(event.pitch, event.timestamp, event.velocity);
      else handleNoteOff(event.pitch, event.timestamp);
    });

    return stopComputerKeyboard;
    // Mount-only: handleNoteOn/handleNoteOff read everything mutable through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drives the falling-notes animation while a lesson attempt is in progress.
  useEffect(() => {
    if (phase !== 'listening') return;

    let frameId: number;
    const tick = () => {
      const start = startRef.current;
      if (start !== null) setCurrentTime(performance.now() - start);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frameId);
  }, [phase]);

  const handleStart = () => {
    matcherRef.current = new LessonMatcher(LESSON_NOTES);
    startRef.current = performance.now();
    setResults([]);
    setScore(null);
    setCurrentTime(0);
    setPhase('listening');
  };

  const handleFinish = () => {
    const matcher = matcherRef.current;
    const start = startRef.current;
    if (!matcher || start === null) return;
    matcher.flushMissed(performance.now() - start);
    setScore(matcher.getScore().score);
    setPhase('finished');
  };

  return (
    <div className="reading-lesson">
      <div className="osmd-container" ref={containerRef} />
      {!osmdReady && <p className="hint">Loading score…</p>}

      <FallingNotes notes={LESSON_NOTES} currentTime={currentTime} lowPitch={LOW_PITCH} highPitch={HIGH_PITCH} />

      <div className="controls">
        <button type="button" className="btn-primary" onClick={handleStart} disabled={phase === 'listening'}>
          Start
        </button>
        <button type="button" className="btn-secondary" onClick={handleFinish} disabled={phase !== 'listening'}>
          Finish
        </button>
      </div>

      <p className="hint">{results.length} note{results.length === 1 ? '' : 's'} played this attempt.</p>

      {score !== null && (
        <section className="panel score-panel score-reveal" aria-label="Final score">
          <p className="score-label">Score</p>
          <p className="score-value tabular">{Math.round(score * 100)}%</p>
        </section>
      )}
    </div>
  );
}
