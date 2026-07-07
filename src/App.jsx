import { useEffect, useRef, useState } from 'react';
import { detectPitch } from './lib/pitch.js';
import { createTracker } from './lib/tracker.js';
import { createBand } from './lib/band.js';
import { chordForBar, midiToNoteName } from './lib/theory.js';
import { buildDemoMelody } from './lib/demoMelody.js';
import PitchCurve from './components/PitchCurve.jsx';

const DEFAULT_BPM = 100;
const CHORD_REFRESH_MS = 500;
const FFT_SIZE = 2048;

export default function App() {
  const [status, setStatus] = useState('idle'); // idle | listening | demo
  const [key, setKey] = useState(null); // { tonic, mode }
  const [chord, setChord] = useState(null);
  const [tempo, setTempo] = useState(DEFAULT_BPM);
  const [error, setError] = useState('');

  const trackerRef = useRef(null);
  const bandRef = useRef(null);
  const rafRef = useRef(null);
  const audioRef = useRef(null); // { ctx, analyser, buffer, stream }
  const lastChordAtRef = useRef(0);

  useEffect(() => () => teardown(), []);

  function teardown() {
    cancelAnimationFrame(rafRef.current);
    bandRef.current?.dispose();
    bandRef.current = null;
    if (audioRef.current) {
      audioRef.current.stream?.getTracks().forEach((t) => t.stop());
      audioRef.current.ctx?.close();
      audioRef.current = null;
    }
  }

  // Recompute key/chord/tempo from the tracker and push the chord to the band.
  function refreshHarmony(now) {
    if (now - lastChordAtRef.current < CHORD_REFRESH_MS) return;
    lastChordAtRef.current = now;
    const tracker = trackerRef.current;
    const k = tracker.inferKey();
    const c = chordForBar(tracker.recentNotes, k);
    const bpm = tracker.estimateTempo();
    setKey(k);
    setChord(c);
    if (c) bandRef.current?.setChord(c);
    if (bpm) {
      setTempo(Math.round(bpm));
      bandRef.current?.setBpm(bpm);
    }
  }

  async function startMic() {
    teardown(); // dispose any previous band/stream so restarts don't stack audio
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      source.connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      audioRef.current = { ctx, analyser, buffer, stream };

      trackerRef.current = createTracker();
      bandRef.current = createBand();
      await bandRef.current.startBand(DEFAULT_BPM);
      setStatus('listening');

      const t0 = performance.now();
      const loop = () => {
        const now = performance.now();
        analyser.getFloatTimeDomainData(buffer);
        const hz = detectPitch(buffer, ctx.sampleRate);
        trackerRef.current.push(hz, (now - t0) / 1000);
        refreshHarmony(now);
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch (e) {
      setError(`Microphone unavailable: ${e.message}. Try the demo instead.`);
    }
  }

  async function startDemo() {
    teardown(); // dispose any previous band/stream so restarts don't stack audio
    setError('');
    const { frames, bpm } = buildDemoMelody();
    trackerRef.current = createTracker();
    bandRef.current = createBand();
    try {
      await bandRef.current.startBand(bpm);
    } catch {
      // Audio may be blocked (e.g. headless CI) — the visual pipeline still runs.
    }
    setTempo(bpm);
    setStatus('demo');

    const start = performance.now();
    let i = 0;
    const loop = () => {
      const elapsed = (performance.now() - start) / 1000;
      // Feed every frame whose timestamp has passed.
      while (i < frames.length && frames[i].t <= elapsed) {
        trackerRef.current.push(frames[i].hz, frames[i].t);
        i += 1;
      }
      refreshHarmony(performance.now());
      if (i < frames.length) {
        rafRef.current = requestAnimationFrame(loop);
      } else {
        bandRef.current?.stop(); // otherwise the band loops the last chord forever
        setStatus('idle-done');
      }
    };
    loop();
  }

  function stop() {
    teardown();
    setStatus('idle');
  }

  const playing = status === 'listening' || status === 'demo';

  return (
    <div className="stage">
      <div className="spotlight" aria-hidden />
      <header className="masthead">
        <h1 className="wordmark">HUMDRUM</h1>
        <p className="tagline">Hum, and the band follows.</p>
      </header>

      <section className="readouts">
        <KeyCard label="key" value={key ? `${midiToNoteName(key.tonic + 60).replace(/\d/, '')} ${key.mode}` : '—'} lane="key" />
        <KeyCard
          label="chord"
          value={chord ? `${chord.rootName} ${chord.quality === 'minor' ? 'min' : 'maj'}` : '—'}
          sub={chord ? chord.degree : ''}
          lane="chord"
        />
        <KeyCard label="tempo" value={`${tempo}`} sub="bpm" lane="tempo" />
      </section>

      <PitchCurve tracker={trackerRef.current} active={playing} />

      <div className="controls">
        {!playing ? (
          <>
            <button className="btn btn--primary" onClick={startMic}>● Hum into the mic</button>
            <button className="btn btn--ghost" onClick={startDemo}>▶ Demo without a mic</button>
          </>
        ) : (
          <button className="btn btn--stop" onClick={stop}>■ Stop</button>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {status === 'idle-done' && <p className="hint">Demo finished — hit it again or grab the mic.</p>}
      {status === 'listening' && <p className="hint">Sing a few steady notes; the band joins within two bars.</p>}
    </div>
  );
}

function KeyCard({ label, value, sub, lane }) {
  return (
    <div className={`card card--${lane}`}>
      <span className="card__label">{label}</span>
      <span className="card__value">{value}</span>
      {sub ? <span className="card__sub">{sub}</span> : null}
    </div>
  );
}
