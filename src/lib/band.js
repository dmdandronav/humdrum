/**
 * band.js — the virtual band. Drums, bass, and keys built on Tone.js.
 *
 * The band follows a chord that the caller updates (quantized to bar
 * boundaries by Tone.Transport), and fades in over two bars so it feels
 * like musicians joining rather than a backing track starting.
 */

import * as Tone from 'tone';
import { midiToHz, NOTE_NAMES } from './theory.js';

const FADE_BARS = 2;
const KEYS_OCTAVE = 4;
const BASS_OCTAVE = 2;

function pitchClassToMidi(pc, octave) {
  return 12 * (octave + 1) + pc;
}

export function createBand() {
  let chord = null;
  let started = false;
  let scheduleId = null;
  let disposables = [];

  // --- master fade bus ---------------------------------------------------
  const master = new Tone.Gain(0).toDestination();

  // --- drums --------------------------------------------------------------
  const kick = new Tone.MembraneSynth({
    pitchDecay: 0.04,
    octaves: 6,
    envelope: { attack: 0.001, decay: 0.35, sustain: 0 },
  }).connect(master);
  const snare = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.18, sustain: 0 },
  }).connect(new Tone.Filter(1800, 'highpass').connect(master));
  const hat = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.05, sustain: 0 },
    volume: -14,
  }).connect(new Tone.Filter(8000, 'highpass').connect(master));

  // --- bass ----------------------------------------------------------------
  const bass = new Tone.MonoSynth({
    oscillator: { type: 'square' },
    filter: { Q: 2, type: 'lowpass', rolloff: -24 },
    envelope: { attack: 0.01, decay: 0.3, sustain: 0.4, release: 0.4 },
    filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.3, baseFrequency: 120, octaves: 2.5 },
    volume: -6,
  }).connect(master);

  // --- keys ----------------------------------------------------------------
  const keys = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.05, decay: 0.4, sustain: 0.5, release: 1.2 },
    volume: -10,
  }).connect(new Tone.Filter(3200, 'lowpass').connect(master));

  disposables = [master, kick, snare, hat, bass, keys];

  function playBar(time) {
    const beat = Tone.Time('4n').toSeconds();

    // Drums: kick 1 & 3, snare 2 & 4, hats on 8ths.
    kick.triggerAttackRelease('C1', '8n', time);
    kick.triggerAttackRelease('C1', '8n', time + 2 * beat);
    snare.triggerAttackRelease('16n', time + beat);
    snare.triggerAttackRelease('16n', time + 3 * beat);
    for (let i = 0; i < 8; i++) {
      hat.triggerAttackRelease('32n', time + (i * beat) / 2);
    }

    if (!chord) return;

    // Bass: root on 1 and 3, fifth on the "and of 2".
    const rootHz = midiToHz(pitchClassToMidi(chord.root, BASS_OCTAVE));
    const fifthHz = midiToHz(pitchClassToMidi(chord.pitchClasses[2], BASS_OCTAVE));
    bass.triggerAttackRelease(rootHz, '8n', time);
    bass.triggerAttackRelease(fifthHz, '8n', time + 1.5 * beat);
    bass.triggerAttackRelease(rootHz, '8n', time + 2 * beat);

    // Keys: sustained triad on 1, restated softly on the "and of 3".
    const triad = chord.pitchClasses.map((pc) => midiToHz(pitchClassToMidi(pc, KEYS_OCTAVE)));
    keys.triggerAttackRelease(triad, '2n', time);
    keys.triggerAttackRelease(triad, '4n', time + 2.5 * beat, 0.5);
  }

  return {
    /** Start the transport and fade the band in over two bars. */
    async startBand(bpm) {
      await Tone.start();
      Tone.Transport.bpm.value = bpm;
      const barSeconds = (60 / bpm) * 4;
      master.gain.cancelScheduledValues(Tone.now());
      master.gain.setValueAtTime(0, Tone.now());
      master.gain.linearRampToValueAtTime(0.9, Tone.now() + FADE_BARS * barSeconds);
      scheduleId = Tone.Transport.scheduleRepeat((time) => playBar(time), '1m');
      Tone.Transport.start();
      started = true;
    },

    /** Update the chord; takes effect at the next bar boundary. */
    setChord(nextChord) {
      chord = nextChord;
    },

    setBpm(bpm) {
      Tone.Transport.bpm.rampTo(bpm, 1);
    },

    get isPlaying() {
      return started;
    },

    stop() {
      if (scheduleId !== null) Tone.Transport.clear(scheduleId);
      scheduleId = null;
      Tone.Transport.stop();
      master.gain.cancelScheduledValues(Tone.now());
      master.gain.rampTo(0, 0.3);
      started = false;
    },

    dispose() {
      this.stop();
      disposables.forEach((node) => node.dispose());
    },
  };
}

export { NOTE_NAMES };
