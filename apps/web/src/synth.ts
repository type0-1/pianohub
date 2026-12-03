// A tiny oscillator-based UI feedback sound — a short chime/buzz per note result.
// The actual note sound you hear when you play a key comes from instruments.ts
// (real sampled instruments), not this.

import { getAudioContext } from './audioContext';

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
      playTone(84, 120, { gain: 0.1 });
      break;
    case 'early':
    case 'late':
      playTone(76, 100, { gain: 0.08, type: 'triangle' });
      break;
    case 'missed':
    case 'extra':
      playTone(45, 180, { gain: 0.07, type: 'sawtooth' });
      break;
  }
}
