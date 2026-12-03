import './Keyboard.css';

export type KeyVisualStatus = 'target' | 'played' | 'correct' | 'early' | 'late' | 'missed' | 'extra';

interface KeyboardProps {
  lowPitch: number;
  highPitch: number;
  keyStates: Partial<Record<number, KeyVisualStatus>>;
  onKeyDown?: (pitch: number) => void;
  onKeyUp?: (pitch: number) => void;
}

const WHITE_PITCH_CLASSES = new Set([0, 2, 4, 5, 7, 9, 11]);

function isWhite(pitch: number): boolean {
  return WHITE_PITCH_CLASSES.has(((pitch % 12) + 12) % 12);
}

export function Keyboard({ lowPitch, highPitch, keyStates, onKeyDown, onKeyUp }: KeyboardProps) {
  const pitches: number[] = [];
  for (let pitch = lowPitch; pitch <= highPitch; pitch += 1) pitches.push(pitch);

  const whitePitches = pitches.filter(isWhite);
  const whiteWidth = 100 / whitePitches.length;
  const whiteIndexByPitch = new Map<number, number>();
  whitePitches.forEach((pitch, index) => whiteIndexByPitch.set(pitch, index));

  const press = (pitch: number) => onKeyDown?.(pitch);
  const release = (pitch: number) => onKeyUp?.(pitch);

  return (
    <div className="keyboard" role="group" aria-label="On-screen piano — click or tap to play a note">
      {whitePitches.map((pitch) => (
        <button
          key={pitch}
          type="button"
          className={`key key-white ${keyStates[pitch] ? `key-${keyStates[pitch]}` : ''}`}
          style={{ width: `${whiteWidth}%` }}
          aria-label={`Play note ${pitch}`}
          onPointerDown={() => press(pitch)}
          onPointerUp={() => release(pitch)}
          onPointerLeave={() => release(pitch)}
        />
      ))}
      {pitches
        .filter((pitch) => !isWhite(pitch))
        .map((pitch) => {
          const leadingWhiteIndex = whiteIndexByPitch.get(pitch - 1);
          if (leadingWhiteIndex === undefined) return null;
          const left = (leadingWhiteIndex + 1) * whiteWidth;
          return (
            <button
              key={pitch}
              type="button"
              className={`key key-black ${keyStates[pitch] ? `key-${keyStates[pitch]}` : ''}`}
              style={{ left: `${left}%`, width: `${whiteWidth * 0.62}%` }}
              aria-label={`Play note ${pitch}`}
              onPointerDown={() => press(pitch)}
              onPointerUp={() => release(pitch)}
              onPointerLeave={() => release(pitch)}
            />
          );
        })}
    </div>
  );
}
