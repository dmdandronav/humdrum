/**
 * demoMelody.js — a bundled synthetic "hummed" melody.
 *
 * Feeds the exact same pipeline as the microphone (frames of Hz values at
 * ~60fps), so the whole app can be demoed in CI, screenshots, or on a
 * laptop with no mic permission. Includes vibrato, slight pitch drift, and
 * breath gaps so it behaves like a real hum, not a MIDI file.
 */

import { midiToHz } from './theory.js';

const FPS = 60;
const BPM = 104;
const BEAT_S = 60 / BPM;

// A wistful little melody in C that starts major and leans minor at the end
// (dwells on Eb) — showing off the "hum sadder → chords go minor" moment.
// [midi, beats] — null midi = breath.
const PHRASE = [
  [60, 1], [64, 1], [67, 1], [64, 1],      // C E G E   → I
  [65, 1], [69, 1], [65, 1], [null, 1],    // F A F     → IV
  [67, 1], [71, 1], [74, 1], [67, 1],      // G B D G   → V
  [60, 2], [null, 2],                      // C         → I
  [63, 1], [63, 1], [60, 1], [63, 1],      // Eb Eb C Eb → sadder, pulls minor
  [63, 2], [60, 1], [null, 1],
];

/**
 * Build the frame list: one { hz, t } entry per animation frame.
 * @returns {{ frames: Array<{hz: number|null, t: number}>, bpm: number }}
 */
export function buildDemoMelody() {
  const frames = [];
  let t = 0;
  let phase = 0;
  for (const [midi, beats] of PHRASE) {
    const durS = beats * BEAT_S;
    const frameCount = Math.round(durS * FPS);
    for (let i = 0; i < frameCount; i++) {
      const frac = i / frameCount;
      if (midi === null || frac > 0.92) {
        // breath / note release gap
        frames.push({ hz: null, t });
      } else {
        phase += (2 * Math.PI * 5.5) / FPS; // ~5.5 Hz vibrato
        const vibrato = 0.12 * Math.sin(phase);
        const scoop = frac < 0.08 ? -0.8 * (1 - frac / 0.08) : 0; // slide into the note
        frames.push({ hz: midiToHz(midi + vibrato + scoop), t });
      }
      t += 1 / FPS;
    }
  }
  return { frames, bpm: BPM };
}
