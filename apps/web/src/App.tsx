import { useEffect, useRef, useState } from 'react';
import { LessonMatcher } from '@pianohub/engine';
import type { ExpectedNote, NoteResult } from '@pianohub/engine';
import { listenToAllMidiInputs } from './midi';
import './App.css';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function pitchName(pitch: number): string {
  const octave = Math.floor(pitch / 12) - 1;
  return `${NOTE_NAMES[pitch % 12] ?? '?'}${octave}`;
}

// C major scale, one note every 600ms — just enough to validate the engine against
// real hardware before any real lesson content exists.
const SCALE: ExpectedNote[] = [60, 62, 64, 65, 67].map((pitch, i) => ({
  id: `scale-${i}`,
  pitch,
  startTime: i * 600,
  duration: 400,
}));

interface LiveResult extends NoteResult {
  key: number;
}

function App() {
  const [inputNames, setInputNames] = useState<string[]>([]);
  const [midiError, setMidiError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [liveResults, setLiveResults] = useState<LiveResult[]>([]);
  const [score, setScore] = useState<number | null>(null);

  const matcherRef = useRef<LessonMatcher | null>(null);
  const startRef = useRef<number | null>(null);
  const resultKeyRef = useRef(0);

  useEffect(() => {
    listenToAllMidiInputs((event) => {
      const matcher = matcherRef.current;
      const start = startRef.current;
      if (!matcher || start === null) return;

      const relativeTimestamp = event.timestamp - start;
      if (event.type === 'on') {
        const result = matcher.onNoteOn(event.pitch, relativeTimestamp, event.velocity);
        resultKeyRef.current += 1;
        setLiveResults((prev) => [...prev, { ...result, key: resultKeyRef.current }]);
      } else {
        matcher.onNoteOff(event.pitch, relativeTimestamp);
      }
    })
      .then((connection) => setInputNames(connection.inputNames))
      .catch((error: unknown) => setMidiError(error instanceof Error ? error.message : String(error)));
  }, []);

  const handleStart = () => {
    matcherRef.current = new LessonMatcher(SCALE);
    startRef.current = performance.now();
    resultKeyRef.current = 0;
    setLiveResults([]);
    setScore(null);
    setStarted(true);
  };

  const handleFinish = () => {
    const matcher = matcherRef.current;
    const start = startRef.current;
    if (!matcher || start === null) return;
    matcher.flushMissed(performance.now() - start);
    setScore(matcher.getScore().score);
    setStarted(false);
  };

  return (
    <main id="harness">
      <h1>PianoHub — MIDI engine test harness</h1>
      <p>
        Phase 1 goal: prove the matching engine works live against real hardware before any real
        UI gets built.
      </p>

      <section>
        <h2>MIDI devices</h2>
        {midiError && <p className="error">{midiError}</p>}
        {!midiError && inputNames.length === 0 && <p>No MIDI devices detected yet — plug in the CT-S1 or NP15.</p>}
        {inputNames.length > 0 && (
          <ul>
            {inputNames.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Test scale</h2>
        <p>Play this C major scale, one note at a time, roughly on the beat:</p>
        <ol className="scale">
          {SCALE.map((note) => (
            <li key={note.id}>{pitchName(note.pitch)}</li>
          ))}
        </ol>
      </section>

      <section>
        <div className="controls">
          <button type="button" onClick={handleStart} disabled={started}>
            Start
          </button>
          <button type="button" onClick={handleFinish} disabled={!started}>
            Finish
          </button>
        </div>

        <h2>Live results</h2>
        <ul className="results">
          {liveResults.map((result) => (
            <li key={result.key} className={`status-${result.status}`}>
              {pitchName(result.pitch)} — {result.status} ({result.timingScore.toFixed(2)})
            </li>
          ))}
        </ul>

        {score !== null && <p className="score">Score: {Math.round(score * 100)}%</p>}
      </section>
    </main>
  );
}

export default App;
