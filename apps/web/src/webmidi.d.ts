// Web MIDI API isn't part of TypeScript's bundled DOM lib — minimal ambient
// declarations for the subset this app actually uses.

interface MIDIMessageEvent extends Event {
  readonly data: Uint8Array | null;
  readonly timeStamp: number;
}

interface MIDIInput extends EventTarget {
  readonly name: string | null;
  onmidimessage: ((this: MIDIInput, event: MIDIMessageEvent) => void) | null;
}

interface MIDIAccess {
  readonly inputs: ReadonlyMap<string, MIDIInput>;
}

interface Navigator {
  requestMIDIAccess(options?: { sysex?: boolean }): Promise<MIDIAccess>;
}
