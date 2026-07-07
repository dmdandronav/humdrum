# HUMDRUM

**Hum a melody and a full band joins you live** — in your key, at your tempo,
entirely in the browser. No backend, no API keys, no accounts. Your voice never
leaves the tab.

## The 30-second demo

1. Open the app and click **Demo without a mic** (or **Hum into the mic** and
   sing a few steady notes).
2. Within two bars, drums, bass, and keys fade in underneath you — in the key
   HUMDRUM inferred from what you sang, locked to your tempo.
3. The bundled demo melody starts bright and major, then leans on a minor third
   near the end — watch the **chord** readout flip from major to minor as the
   band follows the mood down.

The scrolling pitch curve shows exactly what the detector heard; the three cards
show the inferred **key**, the current **chord**, and the estimated **tempo**.

## How it works

Everything runs client-side in one pipeline, shared by the microphone and the
demo melody so both behave identically:

```
mic / demo melody
      │  frames of { Hz, t } at ~60fps
      ▼
 pitch.js      autocorrelation pitch detector (ACF2+/McLeod-lite) → Hz | null
      ▼
 tracker.js    debounced note onsets, pitch-class histogram, onset times
      ▼
 theory.js     inferKey (Krumhansl-lite) · chordForBar (I/IV/V/vi + minor
      │        substitution) · estimateTempo (median inter-onset interval)
      ▼
 band.js       Tone.js drums/bass/keys — chord applied on the next bar
                boundary, band faded in over two bars
```

- **`src/lib/pitch.js`** — autocorrelation detector over an `AnalyserNode`
  buffer. No ML model; ~60 lines.
- **`src/lib/theory.js`** — pure music-theory functions (fully unit-tested).
- **`src/lib/tracker.js`** — turns per-frame pitches into notes, key, and tempo.
- **`src/lib/band.js`** — the Tone.js band; `setChord` takes effect at the next
  bar so changes land musically.
- **`src/lib/demoMelody.js`** — a synthetic hum (vibrato, scoops, breaths) so the
  app is demoable with no mic, in CI, and in screenshots.

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # vitest — music-theory + pitch + tracker units
npm run build
```

## Honest limitations

- **Monophonic.** It follows one sung line; it won't harmonize chords you hum.
- **Bar-quantized.** Chord changes land on bar boundaries, so a very fast melodic
  turn resolves to one chord per bar rather than following every note.
- **Key inference needs a few notes.** The first bar or two may sit on the tonic
  until enough pitches accumulate for the Krumhansl correlation to lock in.
- Pitch detection favors clear, steady humming; heavy vibrato or breathy tone
  raises the null-frame rate.

## License

MIT — see [LICENSE](LICENSE).
