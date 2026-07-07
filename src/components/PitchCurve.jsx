import { useEffect, useRef } from 'react';

// Scrolling visualization of the sung pitch. Reads the tracker's pitchHistory
// each frame and draws it as a glowing line; silent frames leave gaps.
const MIDI_LOW = 48; // C3
const MIDI_HIGH = 84; // C6

export default function PitchCurve({ tracker, active }) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');

    function draw() {
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      // Faint reference grid at octave lines.
      ctx.strokeStyle = 'oklch(30% 0.02 275)';
      ctx.lineWidth = 1;
      for (let m = MIDI_LOW; m <= MIDI_HIGH; m += 12) {
        const y = midiToY(m, height);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      const history = tracker?.pitchHistory ?? [];
      if (history.length > 1) {
        const n = history.length;
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'oklch(80% 0.17 85)';
        ctx.shadowColor = 'oklch(80% 0.17 85)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        let pen = false;
        history.forEach((pt, i) => {
          const x = (i / (n - 1)) * width;
          if (pt.midi == null) {
            pen = false;
            return;
          }
          const y = midiToY(pt.midi, height);
          if (!pen) {
            ctx.moveTo(x, y);
            pen = true;
          } else {
            ctx.lineTo(x, y);
          }
        });
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      rafRef.current = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [tracker, active]);

  return <canvas ref={canvasRef} className="pitch-curve" width={900} height={220} />;
}

function midiToY(midi, height) {
  const clamped = Math.max(MIDI_LOW, Math.min(MIDI_HIGH, midi));
  const frac = (clamped - MIDI_LOW) / (MIDI_HIGH - MIDI_LOW);
  return height - frac * height;
}
