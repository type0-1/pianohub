import type { MidiNoteEvent, MidiNoteListener } from './midi';

// Classic "computer-keyboard piano" layout (same convention as GarageBand's Musical
// Typing): bottom row is the white keys, top row fills in the black keys between
// them. Starts at C4 so it lines up directly with the test scale's pitches.
const KEY_TO_PITCH: Record<string, number> = {
  a: 60, // C4
  w: 61, // C#4
  s: 62, // D4
  e: 63, // D#4
  d: 64, // E4
  f: 65, // F4
  t: 66, // F#4
  g: 67, // G4
  y: 68, // G#4
  h: 69, // A4
  u: 70, // A#4
  j: 71, // B4
  k: 72, // C5
};

const FIXED_VELOCITY = 100;

/**
 * Lets the user play notes with their computer keyboard as a stand-in for real MIDI
 * hardware. Returns a cleanup function; dedupes key-repeat so holding a key down
 * doesn't fire repeated note-on events.
 */
export function listenToComputerKeyboard(onEvent: MidiNoteListener): () => void {
  const heldKeys = new Set<string>();

  const handleKeyDown = (domEvent: KeyboardEvent) => {
    if (domEvent.repeat || domEvent.metaKey || domEvent.ctrlKey || domEvent.altKey) return;
    const key = domEvent.key.toLowerCase();
    const pitch = KEY_TO_PITCH[key];
    if (pitch === undefined || heldKeys.has(key)) return;
    heldKeys.add(key);
    const event: MidiNoteEvent = { type: 'on', pitch, velocity: FIXED_VELOCITY, timestamp: performance.now() };
    onEvent(event);
  };

  const handleKeyUp = (domEvent: KeyboardEvent) => {
    const key = domEvent.key.toLowerCase();
    const pitch = KEY_TO_PITCH[key];
    if (pitch === undefined) return;
    heldKeys.delete(key);
    const event: MidiNoteEvent = { type: 'off', pitch, velocity: 0, timestamp: performance.now() };
    onEvent(event);
  };

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  return () => {
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
  };
}

export const COMPUTER_KEYBOARD_HINT = 'A S D F G H J K  (white keys)   ·   W E T Y U  (black keys)';
