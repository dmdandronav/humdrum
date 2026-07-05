import { describe, test, expect } from 'vitest';
import {
  hzToMidi,
  midiToNoteName,
  midiToHz,
  inferKey,
  chordForBar,
  triadPitchClasses,
  estimateTempo,
  noteHistogram,
} from '../src/lib/theory.js';

describe('hzToMidi', () => {
  test('maps A4 (440 Hz) to MIDI 69', () => {
    expect(hzToMidi(440)).toBeCloseTo(69, 6);
  });

  test('maps middle C (261.63 Hz) to MIDI 60', () => {
    expect(hzToMidi(261.63)).toBeCloseTo(60, 2);
  });

  test('an octave up doubles frequency and adds 12 semitones', () => {
    expect(hzToMidi(880)).toBeCloseTo(81, 6);
  });

  test('returns null for zero, negative, and non-finite input', () => {
    expect(hzToMidi(0)).toBeNull();
    expect(hzToMidi(-5)).toBeNull();
    expect(hzToMidi(NaN)).toBeNull();
    expect(hzToMidi(Infinity)).toBeNull();
  });

  test('roundtrips with midiToHz', () => {
    for (const midi of [48, 57, 60, 69, 72]) {
      expect(hzToMidi(midiToHz(midi))).toBeCloseTo(midi, 6);
    }
  });
});

describe('midiToNoteName', () => {
  test('names A4, C4, and sharps correctly', () => {
    expect(midiToNoteName(69)).toBe('A4');
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(61)).toBe('C#4');
  });

  test('rounds fractional MIDI to the nearest semitone', () => {
    expect(midiToNoteName(60.4)).toBe('C4');
    expect(midiToNoteName(60.6)).toBe('C#4');
  });

  test('handles octave boundaries (B3 → C4)', () => {
    expect(midiToNoteName(59)).toBe('B3');
    expect(midiToNoteName(72)).toBe('C5');
  });

  test('returns null for non-finite input', () => {
    expect(midiToNoteName(NaN)).toBeNull();
    expect(midiToNoteName(undefined)).toBeNull();
  });
});

describe('inferKey', () => {
  test('identifies C major from a C-major scale histogram', () => {
    // C D E F G A B weighted toward tonic/dominant
    const hist = [4, 0, 2, 0, 2, 2, 0, 3, 0, 1, 0, 1];
    const key = inferKey(hist);
    expect(key.tonicName).toBe('C');
    expect(key.mode).toBe('major');
  });

  test('identifies A minor from an A-minor melody histogram', () => {
    // A B C D E F G, dwelling on A, C, E (the minor triad)
    const hist = [3, 0, 1, 0, 3, 1, 0, 1, 0, 4, 0, 1];
    const key = inferKey(hist);
    expect(key.tonicName).toBe('A');
    expect(key.mode).toBe('minor');
  });

  test('identifies G major from a G-major melody histogram', () => {
    // G A B C D E F#
    const hist = [1, 0, 2, 0, 1, 0, 1, 4, 0, 1, 0, 3];
    const key = inferKey(hist);
    expect(key.tonicName).toBe('G');
    expect(key.mode).toBe('major');
  });

  test('distinguishes C major from C minor by the third', () => {
    const majorish = [4, 0, 1, 0, 3, 1, 0, 3, 0, 1, 0, 0]; // E natural present
    const minorish = [4, 0, 1, 3, 0, 1, 0, 3, 1, 0, 1, 0]; // Eb + Ab instead
    expect(inferKey(majorish).mode).toBe('major');
    const minorKey = inferKey(minorish);
    expect(minorKey.tonicName).toBe('C');
    expect(minorKey.mode).toBe('minor');
  });

  test('returns null for an empty histogram or wrong shape', () => {
    expect(inferKey(new Array(12).fill(0))).toBeNull();
    expect(inferKey([1, 2, 3])).toBeNull();
    expect(inferKey(null)).toBeNull();
  });
});

describe('triadPitchClasses', () => {
  test('builds a C major triad as C-E-G', () => {
    expect(triadPitchClasses(0, 'major')).toEqual([0, 4, 7]);
  });

  test('builds an A minor triad as A-C-E', () => {
    expect(triadPitchClasses(9, 'minor')).toEqual([9, 0, 4]);
  });
});

describe('chordForBar', () => {
  const C_MAJOR = { tonic: 0, mode: 'major' };
  const A_MINOR = { tonic: 9, mode: 'minor' };

  test('picks I when the melody sits on the tonic triad', () => {
    // C E G C (MIDI 60, 64, 67, 72)
    const chord = chordForBar([60, 64, 67, 72], C_MAJOR);
    expect(chord.degree).toBe('I');
    expect(chord.rootName).toBe('C');
    expect(chord.quality).toBe('major');
  });

  test('picks V when the melody outlines the dominant', () => {
    // G B D (MIDI 67, 71, 74)
    const chord = chordForBar([67, 71, 74, 67], C_MAJOR);
    expect(chord.degree).toBe('V');
    expect(chord.rootName).toBe('G');
  });

  test('picks IV when the melody outlines the subdominant', () => {
    // F A C (MIDI 65, 69, 72)
    const chord = chordForBar([65, 69, 65, 69], C_MAJOR);
    expect(chord.degree).toBe('IV');
    expect(chord.rootName).toBe('F');
  });

  test('substitutes the relative minor (vi) when the melody centers on the minor third', () => {
    // Melody dwelling on Eb/D# (b3 of C) — "hum sadder"
    const chord = chordForBar([63, 63, 63, 60], C_MAJOR);
    expect(chord.quality).toBe('minor');
    expect(chord.degree).toBe('vi');
  });

  test('uses the minor palette in a minor key', () => {
    // A C E — tonic triad of A minor
    const chord = chordForBar([57, 60, 64], A_MINOR);
    expect(chord.degree).toBe('i');
    expect(chord.rootName).toBe('A');
    expect(chord.quality).toBe('minor');
  });

  test('falls back to the tonic chord when no notes were sung', () => {
    expect(chordForBar([], C_MAJOR).degree).toBe('I');
    expect(chordForBar([], A_MINOR).degree).toBe('i');
  });

  test('returns null without a key', () => {
    expect(chordForBar([60, 64], null)).toBeNull();
  });

  test('chord pitch classes always contain the root', () => {
    const chord = chordForBar([67, 71, 74], C_MAJOR);
    expect(chord.pitchClasses).toContain(chord.root);
    expect(chord.pitchClasses).toHaveLength(3);
  });
});

describe('estimateTempo', () => {
  test('estimates 120 BPM from evenly spaced 0.5s onsets', () => {
    expect(estimateTempo([0, 0.5, 1.0, 1.5, 2.0])).toBe(120);
  });

  test('estimates 100 BPM from 0.6s onsets', () => {
    expect(estimateTempo([0, 0.6, 1.2, 1.8])).toBe(100);
  });

  test('folds slow humming (one onset per 1.2s = 50 BPM) up into the 70-160 band', () => {
    expect(estimateTempo([0, 1.2, 2.4, 3.6])).toBe(100);
  });

  test('folds very fast onsets (0.2s = 300 BPM) down into the band', () => {
    expect(estimateTempo([0, 0.2, 0.4, 0.6, 0.8])).toBe(150);
  });

  test('is robust to one outlier interval via the median', () => {
    // steady 0.5s with one long 2s gap (a breath)
    expect(estimateTempo([0, 0.5, 1.0, 3.0, 3.5, 4.0])).toBe(120);
  });

  test('ignores sub-150ms re-trigger jitter', () => {
    // 0.52 is a re-trigger of the 0.5 onset; its 0.02s interval is dropped
    expect(estimateTempo([0, 0.5, 0.52, 1.0, 1.5, 2.0])).toBe(120);
  });

  test('returns null with too few onsets', () => {
    expect(estimateTempo([])).toBeNull();
    expect(estimateTempo([0, 0.5])).toBeNull();
    expect(estimateTempo(null)).toBeNull();
  });
});

describe('noteHistogram', () => {
  test('bins MIDI notes by pitch class across octaves', () => {
    const hist = noteHistogram([60, 72, 48, 64, 67]); // C C C E G
    expect(hist[0]).toBe(3);
    expect(hist[4]).toBe(1);
    expect(hist[7]).toBe(1);
  });

  test('rounds fractional MIDI values and skips non-finite ones', () => {
    const hist = noteHistogram([59.6, NaN, null, 61.4]); // → 60 (C), 61 (C#)
    expect(hist[0]).toBe(1);
    expect(hist[1]).toBe(1);
    expect(hist.reduce((a, b) => a + b, 0)).toBe(2);
  });

  test('returns all zeros for empty input', () => {
    expect(noteHistogram([])).toEqual(new Array(12).fill(0));
  });
});
