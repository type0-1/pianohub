import { useEffect, useRef, useState } from 'react';
import { LessonMatcher } from '@pianohub/engine';
import type { ExpectedNote, NoteResult } from '@pianohub/engine';
import { listenToAllMidiInputs } from './midi';
import { listenToComputerKeyboard, COMPUTER_KEYBOARD_HINT } from './keyboardInput';
import { unlockAudio } from './audioContext';
import { playFeedback } from './synth';
import { ensureInstrumentLoaded, playInstrumentNote, INSTRUMENT_OPTIONS, type InstrumentId } from './instruments';
import { Keyboard, type KeyVisualStatus } from './Keyboard';
import './MidiHarness.css';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function pitchName(pitch: number): string {
  const octave = Math.floor(pitch / 12) - 1;
  return `${NOTE_NAMES[pitch % 12] ?? '?'}${octave}`;
}

// C major scale, one note every 600ms — just enough to validate the engine against
// real input (hardware or computer-keyboard) before any real lesson content exists.
const SCALE: ExpectedNote[] = [60, 62, 64, 65, 67].map((pitch, i) => ({
  id: `scale-${i}`,
  pitch,
  startTime: i * 600,
  duration: 400,
}));

const KEYBOARD_LOW = 36; // C2
const KEYBOARD_HIGH = 96; // C7 — 61 keys, matching the CT-S1/NP15's real range
const TARGET_PITCHES = new Set(SCALE.map((note) => note.pitch));
const KEY_RESET_MS = 650;

type Phase = 'idle' | 'demo' | 'listening' | 'finished';

interface LiveResult extends NoteResult {
  key: number;
}

export function MidiHarness() {
  const [inputNames, setInputNames] = useState<string[]>([]);
  const [midiError, setMidiError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [liveResults, setLiveResults] = useState<LiveResult[]>([]);
  const [score, setScore] = useState<number | null>(null);
  const [keyStates, setKeyStates] = useState<Partial<Record<number, KeyVisualStatus>>>({});
  const [announcement, setAnnouncement] = useState('');
  const [instrumentId, setInstrumentId] = useState<InstrumentId>('acoustic-piano');
  const [instrumentReady, setInstrumentReady] = useState(false);
  const [instrumentError, setInstrumentError] = useState<string | null>(null);

  const instrumentIdRef = useRef<InstrumentId>('acoustic-piano');

  const loadInstrument = (id: InstrumentId) => {
    instrumentIdRef.current = id;
    setInstrumentReady(false);
    setInstrumentError(null);
    ensureInstrumentLoaded(id)
      .then(() => {
        if (instrumentIdRef.current === id) setInstrumentReady(true);
      })
      .catch((error: unknown) => {
        if (instrumentIdRef.current === id) {
          setInstrumentError(error instanceof Error ? error.message : String(error));
        }
      });
  };

  useEffect(() => {
    // Preload the default instrument on mount. instrumentReady already starts
    // false (its useState default), so there's nothing to set synchronously here
    // — only the eventual async resolution flips it.
    ensureInstrumentLoaded(instrumentIdRef.current)
      .then(() => setInstrumentReady(true))
      .catch((error: unknown) => setInstrumentError(error instanceof Error ? error.message : String(error)));
  }, []);

  const matcherRef = useRef<LessonMatcher | null>(null);
  const startRef = useRef<number | null>(null);
  const resultKeyRef = useRef(0);
  const phaseRef = useRef<Phase>('idle');
  const resetTimeoutsRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const flashKey = (pitch: number, status: KeyVisualStatus) => {
    setKeyStates((prev) => ({ ...prev, [pitch]: status }));
    const existing = resetTimeoutsRef.current.get(pitch);
    if (existing) clearTimeout(existing);
    const timeout = setTimeout(() => {
      setKeyStates((prev) => {
        const next = { ...prev };
        delete next[pitch];
        return next;
      });
      resetTimeoutsRef.current.delete(pitch);
    }, KEY_RESET_MS);
    resetTimeoutsRef.current.set(pitch, timeout);
  };

  // Freeplay: every key always makes sound and flashes, hardware or not — lesson
  // grading (matching + scoring) layers on top of that only while actively listening.
  const handleNoteOn = (pitch: number, timestamp: number, velocity: number) => {
    void unlockAudio(); // harmless if already unlocked; lets freeplay work before Start is ever pressed
    playInstrumentNote(instrumentIdRef.current, pitch, velocity);

    const matcher = matcherRef.current;
    const start = startRef.current;
    if (!matcher || start === null || phaseRef.current !== 'listening') {
      flashKey(pitch, 'played');
      return;
    }

    const result = matcher.onNoteOn(pitch, timestamp - start, velocity);
    resultKeyRef.current += 1;
    setLiveResults((prev) => [...prev, { ...result, key: resultKeyRef.current }]);
    flashKey(pitch, result.status);
    playFeedback(result.status);
    setAnnouncement(`${pitchName(pitch)}: ${result.status}`);
  };

  const handleNoteOff = (pitch: number, timestamp: number) => {
    const matcher = matcherRef.current;
    const start = startRef.current;
    if (!matcher || start === null) return;
    matcher.onNoteOff(pitch, timestamp - start);
  };

  useEffect(() => {
    listenToAllMidiInputs((event) => {
      if (event.type === 'on') handleNoteOn(event.pitch, event.timestamp, event.velocity);
      else handleNoteOff(event.pitch, event.timestamp);
    })
      .then((connection) => setInputNames(connection.inputNames))
      .catch((error: unknown) => setMidiError(error instanceof Error ? error.message : String(error)));

    const stopComputerKeyboard = listenToComputerKeyboard((event) => {
      if (event.type === 'on') handleNoteOn(event.pitch, event.timestamp, event.velocity);
      else handleNoteOff(event.pitch, event.timestamp);
    });

    return stopComputerKeyboard;
    // Intentionally mount-only: handleNoteOn/handleNoteOff read everything mutable
    // through refs, so this closure never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStart = async () => {
    setPhase('demo');
    setLiveResults([]);
    setScore(null);
    setKeyStates({});
    await unlockAudio();
    await ensureInstrumentLoaded(instrumentId);
    const sortedScale = [...SCALE].sort((a, b) => a.startTime - b.startTime);
    let elapsed = 0;
    for (const note of sortedScale) {
      await new Promise<void>((resolve) => setTimeout(resolve, note.startTime - elapsed));
      elapsed = note.startTime;
      playInstrumentNote(instrumentId, note.pitch, 100, note.duration / 1000);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 400)); // let the last note ring out
    matcherRef.current = new LessonMatcher(SCALE);
    startRef.current = performance.now();
    resultKeyRef.current = 0;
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

  const displayKeyStates: Partial<Record<number, KeyVisualStatus>> = {};
  for (const pitch of TARGET_PITCHES) displayKeyStates[pitch] = 'target';
  Object.assign(displayKeyStates, keyStates);

  return (
    <main id="harness">
      <header className="harness-header">
        <p className="eyebrow">PianoHub · Phase 1 prototype</p>
        <h1>MIDI engine test harness</h1>
        <p className="lede">
          Proves live note-matching works before any real lesson UI exists. No hardware handy?
          Click any of the 61 keys below, or play with your computer keyboard — freeplay always
          makes sound, and Start grades you against the test scale on top of that.
        </p>
      </header>

      <section className="panel" aria-label="Input devices">
        <div className="device-status">
          <span className={`status-dot ${inputNames.length ? 'status-dot-on' : 'status-dot-off'}`} aria-hidden="true" />
          <span>
            {midiError
              ? midiError
              : inputNames.length > 0
                ? `Connected: ${inputNames.join(', ')}`
                : 'No MIDI hardware detected — that’s fine, use the keyboard below.'}
          </span>
        </div>
        <p className="hint">Computer keyboard: {COMPUTER_KEYBOARD_HINT}</p>
      </section>

      <section className="panel keyboard-panel" aria-label="Piano, freeplay, and live feedback">
        <div className="keyboard-toolbar">
          <ol className="scale-reference">
            {SCALE.map((note) => (
              <li key={note.id}>{pitchName(note.pitch)}</li>
            ))}
          </ol>
          <label className="tone-picker">
            Instrument
            <select
              value={instrumentId}
              onChange={(event) => {
                const id = event.target.value as InstrumentId;
                setInstrumentId(id);
                loadInstrument(id);
              }}
            >
              {INSTRUMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {instrumentError ? (
              <span className="hint error">{instrumentError}</span>
            ) : (
              !instrumentReady && <span className="hint">loading…</span>
            )}
          </label>
        </div>
        <Keyboard
          lowPitch={KEYBOARD_LOW}
          highPitch={KEYBOARD_HIGH}
          keyStates={displayKeyStates}
          onKeyDown={(pitch) => handleNoteOn(pitch, performance.now(), 100)}
          onKeyUp={(pitch) => handleNoteOff(pitch, performance.now())}
        />
      </section>

      <section className="panel controls-panel">
        <div className="controls">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleStart()}
            disabled={phase === 'demo' || phase === 'listening' || !instrumentReady}
          >
            {phase === 'demo' ? 'Playing demo…' : 'Start'}
          </button>
          <button type="button" className="btn-secondary" onClick={handleFinish} disabled={phase !== 'listening'}>
            Finish
          </button>
        </div>
        <p className="phase-label">
          {phase === 'idle' && 'Press Start to hear the scale, then play it back.'}
          {phase === 'demo' && 'Listen…'}
          {phase === 'listening' && 'Your turn — play the scale.'}
          {phase === 'finished' && 'Lesson complete.'}
        </p>
      </section>

      <section className="panel results-panel" aria-label="Live results">
        <h2>Live results</h2>
        {liveResults.length === 0 ? (
          <p className="hint">Results appear here as you play.</p>
        ) : (
          <ul className="results">
            {liveResults.map((result) => (
              <li key={result.key} className={`status-${result.status}`}>
                <span className="result-pitch">{pitchName(result.pitch)}</span>
                <span className="result-status">{result.status}</span>
                <span className="result-score tabular">{result.timingScore.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>
      </section>

      {score !== null && (
        <section className="panel score-panel score-reveal" aria-label="Final score">
          <p className="score-label">Score</p>
          <p className="score-value tabular">{Math.round(score * 100)}%</p>
        </section>
      )}
    </main>
  );
}
