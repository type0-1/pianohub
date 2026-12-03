export interface MidiNoteEvent {
  type: 'on' | 'off';
  pitch: number;
  velocity: number;
  /** DOMHighResTimeStamp — same timebase as performance.now(). */
  timestamp: number;
}

export type MidiNoteListener = (event: MidiNoteEvent) => void;

export interface MidiConnection {
  inputNames: string[];
}

export async function listenToAllMidiInputs(onEvent: MidiNoteListener): Promise<MidiConnection> {
  if (!('requestMIDIAccess' in navigator)) {
    throw new Error('Web MIDI API is not supported in this browser (try Chrome or Edge).');
  }

  const access = await navigator.requestMIDIAccess();
  const inputNames: string[] = [];

  for (const input of access.inputs.values()) {
    inputNames.push(input.name ?? 'Unknown MIDI device');
    input.onmidimessage = (message) => {
      const event = parseMidiMessage(message);
      if (event) onEvent(event);
    };
  }

  return { inputNames };
}

function parseMidiMessage(message: MIDIMessageEvent): MidiNoteEvent | null {
  const data = message.data;
  if (!data || data.length < 3) return null;

  const status = data[0];
  const pitch = data[1];
  const velocity = data[2];
  if (status === undefined || pitch === undefined || velocity === undefined) return null;

  const command = status & 0xf0;
  if (command === 0x90 && velocity > 0) {
    return { type: 'on', pitch, velocity, timestamp: message.timeStamp };
  }
  if (command === 0x80 || command === 0x90) {
    // note-on with velocity 0 is a note-off per the MIDI spec
    return { type: 'off', pitch, velocity, timestamp: message.timeStamp };
  }
  return null;
}
