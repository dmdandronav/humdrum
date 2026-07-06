/**
 * tracker.js — turns a stream of per-frame pitch readings into musical
 * knowledge: note onsets, a pitch-class histogram, an inferred key,
 * an estimated tempo, and the notes sung in the current bar.
 *
 * Shared by the microphone path and the bundled demo melody, so both go
 * through the identical pipeline.
 */

import { hzToMidi, noteHistogram, inferKey, estimateTempo } from './theory.js';

const ONSET_SEMITONE_JUMP = 0.8; // a jump this big starts a new note
const MIN_VOICED_FRAMES = 5; // debounce: frames of stable pitch before a note counts
const RECENT_NOTE_WINDOW = 24; // notes considered for the current bar's chord
const HISTORY_LIMIT = 512; // pitch-curve points kept for drawing

export function createTracker() {
  const state = {
    pitchHistory: [], // { t, midi|null } for the scrolling curve
    notes: [], // committed MIDI notes
    onsets: [], // onset times in seconds
    currentMidi: null,
    voicedFrames: 0,
    candidateMidi: null,
  };

  return {
    /** Feed one frame. @param hz frequency or null. @param t seconds. */
    push(hz, t) {
      const midi = hz === null ? null : hzToMidi(hz);
      state.pitchHistory.push({ t, midi });
      if (state.pitchHistory.length > HISTORY_LIMIT) state.pitchHistory.shift();

      if (midi === null) {
        state.currentMidi = null;
        state.voicedFrames = 0;
        state.candidateMidi = null;
        return;
      }

      const isNewNote =
        state.currentMidi === null ||
        Math.abs(midi - state.currentMidi) >= ONSET_SEMITONE_JUMP;

      if (isNewNote) {
        if (
          state.candidateMidi !== null &&
          Math.abs(midi - state.candidateMidi) < ONSET_SEMITONE_JUMP
        ) {
          state.voicedFrames += 1;
          // Follow scoops/slides so we commit where the pitch settles,
          // not where the slide began.
          state.candidateMidi = midi;
        } else {
          state.candidateMidi = midi;
          state.voicedFrames = 1;
        }
        if (state.voicedFrames >= MIN_VOICED_FRAMES) {
          state.currentMidi = midi;
          state.candidateMidi = null;
          state.voicedFrames = 0;
          state.notes.push(Math.round(midi));
          state.onsets.push(t);
        }
      } else {
        // Same note continuing; track slow drift so vibrato doesn't retrigger.
        state.currentMidi = 0.9 * state.currentMidi + 0.1 * midi;
      }
    },

    get pitchHistory() {
      return state.pitchHistory;
    },

    /** All committed notes so far. */
    get notes() {
      return state.notes;
    },

    /** Notes for the chord decision — the most recent window. */
    get recentNotes() {
      return state.notes.slice(-RECENT_NOTE_WINDOW);
    },

    /** Krumhansl-lite key estimate over everything sung so far. */
    inferKey() {
      if (state.notes.length < 4) return null;
      return inferKey(noteHistogram(state.notes));
    },

    /** Median-interval tempo estimate from note onsets. */
    estimateTempo() {
      return estimateTempo(state.onsets.slice(-16));
    },

    reset() {
      state.pitchHistory = [];
      state.notes = [];
      state.onsets = [];
      state.currentMidi = null;
      state.voicedFrames = 0;
      state.candidateMidi = null;
    },
  };
}
