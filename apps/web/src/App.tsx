import { useState } from 'react';
import { MidiHarness } from './MidiHarness';
import { ReadingLesson } from './lessons/ReadingLesson';
import './AppShell.css';

type View = 'harness' | 'lesson';

function App() {
  const [view, setView] = useState<View>('lesson');

  return (
    <>
      <nav className="app-tabs" aria-label="PianoHub views">
        <button type="button" className={view === 'lesson' ? 'active' : ''} onClick={() => setView('lesson')}>
          Hanon Lesson
        </button>
        <button type="button" className={view === 'harness' ? 'active' : ''} onClick={() => setView('harness')}>
          MIDI Test Harness
        </button>
      </nav>
      {view === 'lesson' ? (
        <main id="lesson-page">
          <ReadingLesson />
        </main>
      ) : (
        <MidiHarness />
      )}
    </>
  );
}

export default App;
