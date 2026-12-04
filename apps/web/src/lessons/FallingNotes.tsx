import { useEffect, useRef } from 'react';
import type { ExpectedNote } from '@pianohub/engine';
import './FallingNotes.css';

interface FallingNotesProps {
  notes: ExpectedNote[];
  /** Milliseconds since the lesson started. */
  currentTime: number;
  lowPitch: number;
  highPitch: number;
}

const PIXELS_PER_MS = 0.15;
const HIT_LINE_RATIO = 0.85;
const CANVAS_WIDTH = 900;
const CANVAS_HEIGHT = 240;

// Canvas, not DOM nodes: this redraws every animation frame, and per PLAN.md's
// efficiency notes a falling-notes view should not pay React's reconciliation
// cost per note per frame.
export function FallingNotes({ notes, currentTime, lowPitch, highPitch }: FallingNotesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const hitLineY = height * HIT_LINE_RATIO;
    const pitchRange = highPitch - lowPitch || 1;

    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(170, 59, 255, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, hitLineY);
    ctx.lineTo(width, hitLineY);
    ctx.stroke();

    for (const note of notes) {
      const y = hitLineY - (note.startTime - currentTime) * PIXELS_PER_MS;
      const blockHeight = Math.max(8, note.duration * PIXELS_PER_MS);
      if (y + blockHeight < 0 || y - blockHeight > height) continue;

      const x = ((note.pitch - lowPitch) / pitchRange) * width;
      const blockWidth = Math.max(6, (width / pitchRange) * 0.8);
      const isPast = note.startTime < currentTime;
      ctx.fillStyle = isPast ? 'rgba(170, 59, 255, 0.35)' : 'rgba(170, 59, 255, 0.9)';
      ctx.fillRect(x - blockWidth / 2, y - blockHeight, blockWidth, blockHeight);
    }
  }, [notes, currentTime, lowPitch, highPitch]);

  return <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} className="falling-notes" />;
}
