/**
 * theory.js — pure music-theory functions. No audio, no DOM, no state.
 *
 * Pitch-class convention: 0 = C, 1 = C#, ... 11 = B.
 */

export const NOTE_NAMES = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

const A4_HZ = 440;
const A4_MIDI = 69;
const SEMITONES_PER_OCTAVE = 12;

/** Convert a frequency in Hz to a (fractional) MIDI note number. */
export function hzToMidi(hz) {
  if (!Number.isFinite(hz) || hz <= 0) return null;
  return A4_MIDI + SEMITONES_PER_OCTAVE * Math.log2(hz / A4_HZ);
}

/** Convert a MIDI note number to a name like "A4" or "C#3". */
export function midiToNoteName(midi) {
  if (!Number.isFinite(midi)) return null;
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[pitchClass]}${octave}`;
}

/** Convert a MIDI note number to a frequency in Hz. */
export function midiToHz(midi) {
  return A4_HZ * Math.pow(2, (midi - A4_MIDI) / SEMITONES_PER_OCTAVE);
}

/**
 * Krumhansl-Schmuckler key profiles (major/minor), normalized enough for
 * Pearson correlation. Index 0 corresponds to the tonic.
 */
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function pearson(x, y) {
  const n = x.length;
  const meanX = x.reduce((a, b) => a + b, 0) / n;
  const meanY = y.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? 0 : num / den;
}

function rotate(arr, k) {
  return arr.map((_, i) => arr[(i + k) % arr.length]);
}

/**
 * Infer the most likely key from a 12-bin pitch-class histogram
 * (Krumhansl-lite: correlate the histogram against all 24 rotated profiles).
 *
 * @param {number[]} histogram - 12 weights, index 0 = C.
 * @returns {{ tonic: number, tonicName: string, mode: 'major'|'minor', score: number } | null}
 */
export function inferKey(histogram) {
  if (!Array.isArray(histogram) || histogram.length !== 12) return null;
  if (histogram.every((v) => v === 0)) return null;

  let best = null;
  for (let tonic = 0; tonic < 12; tonic++) {
    // Rotating the histogram so `tonic` sits at index 0 lets us compare
    // against the profiles, whose index 0 is the tonic.
    const rotated = rotate(histogram, tonic);
    for (const [mode, profile] of [['major', MAJOR_PROFILE], ['minor', MINOR_PROFILE]]) {
      const score = pearson(rotated, profile);
      if (best === null || score > best.score) {
        best = { tonic, tonicName: NOTE_NAMES[tonic], mode, score };
      }
    }
  }
  return best;
}

/**
 * Diatonic chord palette used by the band: I, IV, V, vi in major;
 * i, iv, v, VI (borrowed as bVI relative to tonic) in minor.
 * Degrees are semitone offsets of the chord root from the key tonic.
 */
const MAJOR_PALETTE = [
  { degree: 'I', rootOffset: 0, quality: 'major' },
  { degree: 'IV', rootOffset: 5, quality: 'major' },
  { degree: 'V', rootOffset: 7, quality: 'major' },
  { degree: 'vi', rootOffset: 9, quality: 'minor' },
];
const MINOR_PALETTE = [
  { degree: 'i', rootOffset: 0, quality: 'minor' },
  { degree: 'iv', rootOffset: 5, quality: 'minor' },
  { degree: 'v', rootOffset: 7, quality: 'minor' },
  { degree: 'VI', rootOffset: 8, quality: 'major' },
];

/** Pitch classes of a triad built on `root` (0-11). */
export function triadPitchClasses(root, quality) {
  const third = quality === 'minor' ? 3 : 4;
  return [root % 12, (root + third) % 12, (root + 7) % 12];
}

/**
 * Pick the chord (from the key's I/IV/V/vi-style palette) that best fits the
 * recently sung notes. Chord tones score by how much the melody dwells on
 * them, with the chord root weighted extra. When the melody leans on the
 * minor third of the key, the minor palette's colors take over naturally
 * because inferKey flips the mode — but we also apply a direct minor
 * substitution here: in a major key, if the melody centers on scale degree
 * b3, the vi chord (relative minor) is boosted.
 *
 * @param {number[]} recentNotes - MIDI note numbers (or pitch classes) of recent melody notes.
 * @param {{ tonic: number, mode: 'major'|'minor' }} key
 * @returns {{ degree: string, root: number, rootName: string, quality: 'major'|'minor', pitchClasses: number[] } | null}
 */
export function chordForBar(recentNotes, key) {
  if (!key) return null;
  const palette = key.mode === 'minor' ? MINOR_PALETTE : MAJOR_PALETTE;

  // Weight of each pitch class in the recent melody.
  const weights = new Array(12).fill(0);
  for (const note of recentNotes ?? []) {
    if (Number.isFinite(note)) weights[((Math.round(note) % 12) + 12) % 12] += 1;
  }
  const total = weights.reduce((a, b) => a + b, 0);

  // Silence: rest on the tonic chord.
  if (total === 0) {
    const tonicChord = palette[0];
    return buildChord(tonicChord, key);
  }

  const minorThirdWeight = weights[(key.tonic + 3) % 12] / total;
  const MINOR_LEAN_THRESHOLD = 0.4;

  let best = null;
  for (const candidate of palette) {
    const root = (key.tonic + candidate.rootOffset) % 12;
    const tones = triadPitchClasses(root, candidate.quality);
    let score = 0;
    for (const pc of tones) score += weights[pc];
    score += weights[root] * 0.5; // root support counts extra
    // Minor substitution: melody dwelling on b3 in a major key pulls
    // toward the relative minor (vi).
    if (key.mode === 'major' && candidate.degree === 'vi' && minorThirdWeight >= MINOR_LEAN_THRESHOLD) {
      score += total * 0.5;
    }
    if (best === null || score > best.score) {
      best = { candidate, score };
    }
  }
  return buildChord(best.candidate, key);
}

function buildChord(candidate, key) {
  const root = (key.tonic + candidate.rootOffset) % 12;
  return {
    degree: candidate.degree,
    root,
    rootName: NOTE_NAMES[root],
    quality: candidate.quality,
    pitchClasses: triadPitchClasses(root, candidate.quality),
  };
}

/**
 * Estimate tempo (BPM) from note-onset timestamps (seconds).
 * Median inter-onset interval, folded into a comfortable 70-160 BPM band.
 *
 * @param {number[]} onsetTimes - ascending onset times in seconds.
 * @returns {number | null} BPM, or null when there aren't enough onsets.
 */
export function estimateTempo(onsetTimes) {
  if (!Array.isArray(onsetTimes) || onsetTimes.length < 3) return null;

  const MIN_INTERVAL_S = 0.15; // ignore re-triggers faster than a 16th at 100bpm
  const intervals = [];
  for (let i = 1; i < onsetTimes.length; i++) {
    const dt = onsetTimes[i] - onsetTimes[i - 1];
    if (dt >= MIN_INTERVAL_S) intervals.push(dt);
  }
  if (intervals.length < 2) return null;

  const sorted = [...intervals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];

  let bpm = 60 / median;
  const MIN_BPM = 70;
  const MAX_BPM = 160;
  while (bpm < MIN_BPM) bpm *= 2;
  while (bpm > MAX_BPM) bpm /= 2;
  return Math.round(bpm);
}

/**
 * Build a 12-bin pitch-class histogram from MIDI note numbers.
 * Fractional MIDI values are rounded to the nearest semitone.
 */
export function noteHistogram(midiNotes) {
  const bins = new Array(12).fill(0);
  for (const midi of midiNotes ?? []) {
    if (Number.isFinite(midi)) bins[((Math.round(midi) % 12) + 12) % 12] += 1;
  }
  return bins;
}
