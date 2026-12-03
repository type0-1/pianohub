// Shared across the oscillator feedback blips (synth.ts) and the sampled
// instruments (instruments.ts) so there's only ever one AudioContext.

let audioContext: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  audioContext ??= new AudioContext();
  return audioContext;
}

/** Must be called from inside a user-gesture handler to satisfy autoplay policies. */
export async function unlockAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (ctx.state === 'suspended') await ctx.resume();
}
