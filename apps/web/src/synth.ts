// A tiny Web Audio synth — just enough to demo the test scale audibly and give a
// sound cue per note result. Deliberately not a real piano voice; that's a later phase.

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  audioContext ??= new AudioContext();
  return audioContext;
}

/** Must be called from inside a user-gesture handler (e.g. a click) to satisfy autoplay policies. */
export async function unlockAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (ctx.state === 'suspended') await ctx.resume();
}

function midiToFrequency(pitch: number): number {
  return 440 * Math.pow(2, (pitch - 69) / 12);
}

export function playTone(
  pitch: number,
  durationMs = 350,
  options: { gain?: number; type?: OscillatorType } = {},
): void {
  const ctx = getAudioContext();
  const oscillator = ctx.createOscillator();
  const gainNode = ctx.createGain();
  oscillator.type = options.type ?? 'sine';
  oscillator.frequency.value = midiToFrequency(pitch);

  const now = ctx.currentTime;
  const peak = options.gain ?? 0.2;
  gainNode.gain.setValueAtTime(0, now);
  gainNode.gain.linearRampToValueAtTime(peak, now + 0.01);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);

  oscillator.connect(gainNode).connect(ctx.destination);
  oscillator.start(now);
  oscillator.stop(now + durationMs / 1000 + 0.02);
}

export type FeedbackStatus = 'correct' | 'early' | 'late' | 'missed' | 'extra';

export function playFeedback(status: FeedbackStatus): void {
  switch (status) {
    case 'correct':
      playTone(84, 120, { gain: 0.12 });
      break;
    case 'early':
    case 'late':
      playTone(76, 100, { gain: 0.1, type: 'triangle' });
      break;
    case 'missed':
    case 'extra':
      playTone(45, 180, { gain: 0.08, type: 'sawtooth' });
      break;
  }
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface DemoNote {
  pitch: number;
  startTime: number;
  duration: number;
}

/** Plays a lesson's notes audibly in sequence, relative to each note's startTime. */
export async function playDemo(notes: DemoNote[], options: { type?: OscillatorType } = {}): Promise<void> {
  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime);
  let elapsed = 0;
  for (const noteEvent of sorted) {
    await delay(noteEvent.startTime - elapsed);
    elapsed = noteEvent.startTime;
    playTone(noteEvent.pitch, Math.min(noteEvent.duration, 450), { gain: 0.15, type: options.type });
  }
  await delay(300); // let the last note ring out
}
