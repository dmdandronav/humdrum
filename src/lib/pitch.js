/**
 * pitch.js — lightweight monophonic pitch detector (McLeod-lite / ACF2+).
 *
 * Works on a Float32Array time-domain buffer from an AnalyserNode.
 * Autocorrelation with peak-picking and parabolic interpolation — plenty
 * for a hummed voice, no model download required.
 */

const DEFAULT_MIN_HZ = 70; // below a low male hum
const DEFAULT_MAX_HZ = 1000; // above any realistic hum
const RMS_GATE = 0.01; // ignore near-silence
const CLARITY_THRESHOLD = 0.9; // normalized correlation required at the peak

/**
 * Detect the fundamental frequency of `buffer`.
 *
 * @param {Float32Array} buffer - time-domain samples.
 * @param {number} sampleRate - e.g. 44100 or 48000.
 * @param {object} [opts]
 * @returns {number | null} frequency in Hz, or null when no clear pitch.
 */
export function detectPitch(buffer, sampleRate, opts = {}) {
  const minHz = opts.minHz ?? DEFAULT_MIN_HZ;
  const maxHz = opts.maxHz ?? DEFAULT_MAX_HZ;
  const n = buffer.length;

  // 1. Energy gate — don't chase pitch in silence.
  let sumSq = 0;
  for (let i = 0; i < n; i++) sumSq += buffer[i] * buffer[i];
  const rms = Math.sqrt(sumSq / n);
  if (rms < RMS_GATE) return null;

  // 2. Autocorrelation, normalized ACF2+ style:
  //    r(tau) = sum(x[i] * x[i+tau]) / sqrt(sum(x[i]^2) * sum(x[i+tau]^2))
  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.min(Math.floor(sampleRate / minHz), n - 1);
  if (minLag >= maxLag) return null;

  const corr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let num = 0;
    let den0 = 0;
    let den1 = 0;
    for (let i = 0; i < n - lag; i++) {
      num += buffer[i] * buffer[i + lag];
      den0 += buffer[i] * buffer[i];
      den1 += buffer[i + lag] * buffer[i + lag];
    }
    const den = Math.sqrt(den0 * den1);
    corr[lag] = den > 0 ? num / den : 0;
  }

  // 3. Pick the first strong peak after the correlation first dips —
  //    this avoids the trivial lag-0 region and octave errors from
  //    grabbing a later, taller harmonic peak.
  let dipped = false;
  let bestLag = -1;
  let bestVal = -1;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (!dipped) {
      if (corr[lag] < 0) dipped = true;
      continue;
    }
    if (corr[lag] > corr[lag - 1] && corr[lag] >= corr[lag + 1] && corr[lag] > bestVal) {
      bestVal = corr[lag];
      bestLag = lag;
      // Stop at the first peak that clears the clarity bar.
      if (bestVal >= CLARITY_THRESHOLD) break;
    }
  }
  // Fallback for very clean signals that never cross zero.
  if (bestLag === -1) {
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (corr[lag] > bestVal) {
        bestVal = corr[lag];
        bestLag = lag;
      }
    }
  }
  if (bestLag <= 0 || bestVal < 0.5) return null;

  // 4. Parabolic interpolation around the peak for sub-sample precision.
  const y0 = corr[bestLag - 1];
  const y1 = corr[bestLag];
  const y2 = corr[bestLag + 1];
  const denom = y0 - 2 * y1 + y2;
  const shift = denom === 0 ? 0 : (0.5 * (y0 - y2)) / denom;
  const period = bestLag + shift;

  const hz = sampleRate / period;
  if (hz < minHz || hz > maxHz) return null;
  return hz;
}
