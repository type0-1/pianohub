// Real sampled instruments (not oscillator synthesis) via smplr. SplendidGrandPiano
// is actual recorded grand-piano samples; the rest are General MIDI soundfont
// samples, offered mainly as a "different tones" option alongside the real piano.

import { ElectricPiano, Soundfont, SplendidGrandPiano } from 'smplr';
import type { Smplr } from 'smplr';
import { getAudioContext } from './audioContext';

export type InstrumentId = 'acoustic-piano' | 'electric-piano' | 'vibraphone' | 'music-box';

export const INSTRUMENT_OPTIONS: { value: InstrumentId; label: string }[] = [
  { value: 'acoustic-piano', label: 'Acoustic Grand Piano' },
  { value: 'electric-piano', label: 'Electric Piano' },
  { value: 'vibraphone', label: 'Vibraphone' },
  { value: 'music-box', label: 'Music Box' },
];

const instruments = new Map<InstrumentId, Smplr>();

// Prefer m4a (AAC) over ogg: some of these sample sets encode their "ogg" files as
// Ogg-Opus, which Chrome's decodeAudioData fails to decode (EncodingError) even
// though the file itself is valid and fetches fine — a known Chromium limitation,
// not a bug in this app. m4a decodes reliably everywhere.
const PREFER_M4A = { formats: ['m4a', 'ogg'] };

function createInstrument(id: InstrumentId): Smplr {
  const ctx = getAudioContext();
  switch (id) {
    case 'acoustic-piano':
      return new SplendidGrandPiano(ctx, PREFER_M4A);
    case 'electric-piano':
      return new ElectricPiano(ctx, { instrument: 'WurlitzerEP200', ...PREFER_M4A });
    case 'vibraphone':
      return new Soundfont(ctx, { instrument: 'vibraphone' });
    case 'music-box':
      return new Soundfont(ctx, { instrument: 'music_box' });
  }
}

function getInstrument(id: InstrumentId): Smplr {
  let instrument = instruments.get(id);
  if (!instrument) {
    instrument = createInstrument(id);
    instruments.set(id, instrument);
  }
  return instrument;
}

/** Samples are fetched over the network on first use — call this before relying on sound. */
export async function ensureInstrumentLoaded(id: InstrumentId): Promise<void> {
  await getInstrument(id).load;
}

export function playInstrumentNote(id: InstrumentId, pitch: number, velocity = 100, durationSeconds = 1.5): void {
  getInstrument(id).start({ note: pitch, velocity, duration: durationSeconds });
}
