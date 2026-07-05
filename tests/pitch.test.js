import { describe, test, expect } from 'vitest';
import { detectPitch } from '../src/lib/pitch.js';

const SAMPLE_RATE = 44100;
const BUFFER_SIZE = 2048;

function sine(freq, { size = BUFFER_SIZE, amplitude = 0.5, harmonics = [] } = {}) {
  const buf = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const t = i / SAMPLE_RATE;
    let s = Math.sin(2 * Math.PI * freq * t);
    harmonics.forEach((amp, h) => {
      s += amp * Math.sin(2 * Math.PI * freq * (h + 2) * t);
    });
    buf[i] = amplitude * s;
  }
  return buf;
}

describe('detectPitch', () => {
  test('detects a pure 220 Hz sine within 1%', () => {
    const hz = detectPitch(sine(220), SAMPLE_RATE);
    expect(hz).not.toBeNull();
    expect(Math.abs(hz - 220) / 220).toBeLessThan(0.01);
  });

  test('detects a pure 440 Hz sine within 1%', () => {
    const hz = detectPitch(sine(440), SAMPLE_RATE);
    expect(Math.abs(hz - 440) / 440).toBeLessThan(0.01);
  });

  test('detects a low hum (110 Hz) within 1%', () => {
    const hz = detectPitch(sine(110), SAMPLE_RATE);
    expect(Math.abs(hz - 110) / 110).toBeLessThan(0.01);
  });

  test('finds the fundamental of a harmonic-rich (voice-like) tone', () => {
    // Fundamental at 196 Hz (G3) with strong 2nd and 3rd harmonics,
    // like a hummed vowel.
    const hz = detectPitch(sine(196, { harmonics: [0.5, 0.3] }), SAMPLE_RATE);
    expect(Math.abs(hz - 196) / 196).toBeLessThan(0.02);
  });

  test('returns null for silence', () => {
    expect(detectPitch(new Float32Array(BUFFER_SIZE), SAMPLE_RATE)).toBeNull();
  });

  test('returns null for very quiet signals below the energy gate', () => {
    expect(detectPitch(sine(220, { amplitude: 0.001 }), SAMPLE_RATE)).toBeNull();
  });

  test('returns null for white noise', () => {
    const buf = new Float32Array(BUFFER_SIZE);
    let seed = 42;
    for (let i = 0; i < BUFFER_SIZE; i++) {
      // deterministic LCG noise so the test can't flake
      seed = (seed * 1664525 + 1013904223) >>> 0;
      buf[i] = (seed / 0xffffffff) * 2 - 1;
    }
    expect(detectPitch(buf, SAMPLE_RATE)).toBeNull();
  });

  test('respects the min/max frequency range', () => {
    expect(detectPitch(sine(50), SAMPLE_RATE)).toBeNull(); // below default 70 Hz floor
  });
});
