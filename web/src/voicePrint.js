// Experimental "voice check": does this voice sound like the one usually heard on this device?
//
// What it is: a PITCH-ONLY heuristic, kept per browser. It estimates how high or low a voice is,
// remembers the usual value, and says when a new voice is far from it.
// What it is NOT: speaker identification, authentication or security. Two people can share a
// pitch; one person's pitch moves with a cold, a whisper, a laugh or a different microphone.
// It may only ever be used to ASK a question, never to allow or refuse anything.
// It fails safe: with too little data, or any doubt, the answer is "unknown" and the caller does nothing.
//
// Only numbers (one pitch in Hz per utterance) are stored. Audio is never stored or sent.
//
// Pure functions, no DOM access. Kept as plain JavaScript so it is unit-tested without a build:
// web/e2e/voicePrint.test.js

/** Human speaking pitch range that is looked for, in Hz. */
export const PITCH_MIN_HZ = 70;
export const PITCH_MAX_HZ = 400;
/** Below this RMS (samples in -1..1) the frame is treated as silence. */
export const MIN_RMS = 0.01;
/** The normalised autocorrelation peak must be at least this strong to count as a voiced sound. */
export const MIN_PEAK = 0.5;
/** compare() answers "unknown" until this many utterances are stored. */
export const ENROLL_MIN = 5;
/** "different" = more than this many octaves above or below the usual pitch (0.32 is about 25 %). */
export const DIFF_OCTAVES = 0.32;
/** How many utterance pitches are kept (the oldest are dropped). */
export const MAX_SAMPLES = 40;
export const DEFAULT_KEY = "twiggy.voicePrint";

// The first autocorrelation peak is searched only after the curve has fallen below this, so the
// trivial "a wave looks like itself a moment later" region near lag 0 is never mistaken for a pitch.
const DIP = 0.3;
// The earliest peak within this share of the best one wins: it avoids reporting half the pitch.
const FIRST_PEAK_SHARE = 0.9;

const isPitch = (v) => typeof v === "number" && Number.isFinite(v) && v >= PITCH_MIN_HZ && v <= PITCH_MAX_HZ;

/**
 * Fundamental frequency of a short frame of audio, in Hz, or null when there is no clear pitch
 * (silence, noise, a tone outside 70 to 400 Hz, bad input).
 * `samples`: time-domain audio in -1..1 (AnalyserNode.getFloatTimeDomainData output).
 * Method: normalised autocorrelation; the lag of the first strong peak is the period.
 */
export function estimatePitch(samples, sampleRate) {
  const n = samples && typeof samples.length === "number" ? samples.length : 0;
  if (n < 64 || !Number.isFinite(sampleRate) || sampleRate <= 0) return null;

  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i];
  mean /= n;
  // x = the frame without its DC offset; sq[k] = energy of x[0..k-1], for the normalisation.
  const x = new Float64Array(n);
  const sq = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    x[i] = samples[i] - mean;
    sq[i + 1] = sq[i] + x[i] * x[i];
  }
  const rms = Math.sqrt(sq[n] / n);
  if (!(rms >= MIN_RMS)) return null; // also catches NaN

  // Each lag is compared over the part of the frame that overlaps; keep at least a quarter of it.
  const minOverlap = Math.max(32, Math.floor(n / 4));
  const minLag = Math.max(2, Math.floor(sampleRate / PITCH_MAX_HZ));
  const maxLag = Math.min(Math.ceil(sampleRate / PITCH_MIN_HZ), n - minOverlap);
  if (maxLag <= minLag + 1) return null;

  const r = new Float64Array(maxLag + 2);
  r[0] = 1;
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    const len = n - lag;
    let dot = 0;
    for (let i = 0; i < len; i++) dot += x[i] * x[i + lag];
    const energy = Math.sqrt(sq[len] * (sq[n] - sq[lag]));
    r[lag] = energy > 0 ? dot / energy : 0;
  }

  let from = 1;
  while (from <= maxLag && r[from] >= DIP) from++;
  if (from > maxLag) return null; // never dips: no period inside the frame

  let best = 0;
  for (let lag = from; lag <= maxLag; lag++) if (r[lag] > best) best = r[lag];
  if (!(best >= MIN_PEAK)) return null;

  for (let lag = from; lag <= maxLag; lag++) {
    if (r[lag] < best * FIRST_PEAK_SHARE || r[lag] <= r[lag - 1] || r[lag] < r[lag + 1]) continue;
    if (lag < minLag) return null; // the real period is shorter: a tone above the voice range
    // Parabola through the peak and its neighbours, for a period finer than one sample.
    const a = r[lag - 1], b = r[lag], c = r[lag + 1];
    const curve = a - 2 * b + c;
    const shift = curve < 0 ? Math.max(-1, Math.min(1, (0.5 * (a - c)) / curve)) : 0;
    const hz = sampleRate / (lag + shift);
    return isPitch(hz) ? hz : null;
  }
  return null;
}

/** Median of the finite numbers in `numbers` (other entries are ignored), or null if there are none. */
export function median(numbers) {
  if (!numbers || typeof numbers[Symbol.iterator] !== "function") return null;
  const sorted = Array.from(numbers).filter((v) => typeof v === "number" && Number.isFinite(v)).sort((p, q) => p - q);
  if (!sorted.length) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * The usual pitch heard on this device: the last MAX_SAMPLES utterance pitches, kept in `storage`
 * (a localStorage-like object; if it is missing or throws, the print lives in memory only).
 */
export function createVoicePrint(storage, key = DEFAULT_KEY) {
  let pitches = [];
  try {
    const saved = JSON.parse(storage.getItem(key));
    if (Array.isArray(saved)) pitches = saved.filter(isPitch).slice(-MAX_SAMPLES);
  } catch (e) { /* nothing stored, or storage is blocked: start empty */ }

  function save() {
    try { storage.setItem(key, JSON.stringify(pitches)); } catch (e) { /* kept in memory only */ }
  }

  return {
    /** Remember one utterance's pitch. Anything that is not a voice pitch is ignored. */
    add(pitchHz) {
      if (!isPitch(pitchHz)) return;
      pitches.push(Math.round(pitchHz * 10) / 10);
      if (pitches.length > MAX_SAMPLES) pitches = pitches.slice(-MAX_SAMPLES);
      save();
    },
    count() {
      return pitches.length;
    },
    /** The median stored pitch in Hz, or null when nothing is stored. */
    usual() {
      return median(pitches);
    },
    /** "unknown" (too little data, or no pitch), "match", or "different". Never a proof of identity. */
    compare(pitchHz) {
      if (pitches.length < ENROLL_MIN || typeof pitchHz !== "number" || !Number.isFinite(pitchHz) || pitchHz <= 0) return "unknown";
      const usual = median(pitches);
      if (usual === null || usual <= 0) return "unknown";
      return Math.abs(Math.log2(pitchHz / usual)) > DIFF_OCTAVES ? "different" : "match";
    },
    reset() {
      pitches = [];
      try {
        if (typeof storage.removeItem === "function") storage.removeItem(key);
        else storage.setItem(key, "[]");
      } catch (e) { /* kept in memory only */ }
    },
  };
}
