import { describe, test, expect } from 'vitest';
import { createTracker } from '../src/lib/tracker.js';
import { midiToHz } from '../src/lib/theory.js';
import { buildDemoMelody } from '../src/lib/demoMelody.js';

const FRAME_S = 1 / 60;

/** Feed a held note of `frames` frames at `midi`, then an optional gap. */
function hum(tracker, midi, frames, startT, gapFrames = 6) {
  let t = startT;
  for (let i = 0; i < frames; i++) {
    tracker.push(midiToHz(midi), t);
    t += FRAME_S;
  }
  for (let i = 0; i < gapFrames; i++) {
    tracker.push(null, t);
    t += FRAME_S;
  }
  return t;
}

describe('createTracker', () => {
  test('commits a note after a stable stretch of pitch', () => {
    const tracker = createTracker();
    hum(tracker, 60, 20, 0);
    expect(tracker.notes).toEqual([60]);
  });

  test('debounces single-frame pitch blips', () => {
    const tracker = createTracker();
    tracker.push(midiToHz(60), 0); // one lonely frame
    tracker.push(null, FRAME_S);
    expect(tracker.notes).toEqual([]);
  });

  test('a semitone jump starts a new note; vibrato does not', () => {
    const tracker = createTracker();
    let t = 0;
    // 30 frames of A4 with +/-0.15 semitone vibrato
    for (let i = 0; i < 30; i++) {
      tracker.push(midiToHz(69 + 0.15 * Math.sin(i)), t);
      t += FRAME_S;
    }
    // jump a whole tone up, hold
    for (let i = 0; i < 20; i++) {
      tracker.push(midiToHz(71), t);
      t += FRAME_S;
    }
    expect(tracker.notes).toEqual([69, 71]);
  });

  test('records one onset per committed note', () => {
    const tracker = createTracker();
    let t = 0;
    for (const midi of [60, 64, 67, 72]) t = hum(tracker, midi, 20, t);
    expect(tracker.notes).toEqual([60, 64, 67, 72]);
  });

  test('infers a key once enough notes have been sung', () => {
    const tracker = createTracker();
    let t = 0;
    expect(tracker.inferKey()).toBeNull();
    for (const midi of [60, 64, 67, 64, 65, 67, 60, 62]) t = hum(tracker, midi, 20, t);
    const key = tracker.inferKey();
    expect(key.tonicName).toBe('C');
    expect(key.mode).toBe('major');
  });

  test('reset clears all state', () => {
    const tracker = createTracker();
    hum(tracker, 60, 20, 0);
    tracker.reset();
    expect(tracker.notes).toEqual([]);
    expect(tracker.pitchHistory).toEqual([]);
    expect(tracker.inferKey()).toBeNull();
  });
});

describe('demo melody through the tracker pipeline', () => {
  test('the bundled demo hum lands in C and estimates a plausible tempo', () => {
    const tracker = createTracker();
    const { frames, bpm } = buildDemoMelody();
    for (const { hz, t } of frames) tracker.push(hz, t);

    const key = tracker.inferKey();
    expect(key).not.toBeNull();
    expect(key.tonicName).toBe('C');

    const tempo = tracker.estimateTempo();
    expect(tempo).not.toBeNull();
    // folded into the 70-160 band around the demo's actual BPM
    expect(Math.abs(tempo - bpm)).toBeLessThanOrEqual(12);
  });
});
