// Signal maths for Genie's voice mode. Plain JavaScript with no DOM and no Web Audio objects, so it
// is unit-tested with node:test (web/e2e/voiceFocus.test.js). The browser wrapper is voiceAudio.ts.
//
//   bandsFromSpectrum  analyser bytes -> a few log-spaced speech bands (drives the wave ribbons)
//   rmsLevel           analyser waveform bytes -> linear loudness 0..1
//   loudness           linear loudness -> a 0..1 decibel scale that looks right on screen
//   createFocusGate    "voice focus": a near-field LOUDNESS GATE
//
// What voice focus is, honestly: the person holding the device is much louder at its microphone
// than the room is. The gate learns how loud the room is (noise floor) and how loud the user is
// (speaking level), and calls a frame "near" only when it is clearly above the room AND at least
// a fraction of the user's own level. It is not speaker identification: it cannot tell voices
// apart, and anyone who is as loud at the microphone as the user will pass.

const SPEECH_LOW_HZ = 80;
const SPEECH_HIGH_HZ = 8000;

function zeros(count) {
  const out = [];
  for (let i = 0; i < count; i += 1) out.push(0);
  return out;
}

function clamp01(value) {
  if (!(value > 0)) return 0; // also catches NaN
  return value > 1 ? 1 : value;
}

/**
 * Collapse AnalyserNode.getByteFrequencyData() output into `bandCount` values in 0..1.
 * Bands are log-spaced between about 80 Hz and 8 kHz (the range that carries speech); mains hum
 * below and hiss above are left out. Each band is the average of the bins it covers, weighted by
 * overlap, so a tone sliding across a band edge moves smoothly from one band to the next.
 */
export function bandsFromSpectrum(byteFrequencyData, sampleRate, bandCount) {
  const count = Math.max(0, Math.floor(Number(bandCount) || 0));
  const out = zeros(count);
  const bins = byteFrequencyData ? byteFrequencyData.length : 0;
  if (!count || !bins || !(sampleRate > 0)) return out;

  const binHz = sampleRate / (2 * bins); // bin i is centred on i * binHz
  const low = SPEECH_LOW_HZ;
  const high = Math.min(SPEECH_HIGH_HZ, sampleRate / 2);
  if (!(high > low)) return out;

  const ratio = high / low;
  for (let band = 0; band < count; band += 1) {
    const from = low * Math.pow(ratio, band / count);
    const to = low * Math.pow(ratio, (band + 1) / count);
    const first = Math.max(0, Math.floor(from / binHz + 0.5));
    const last = Math.min(bins - 1, Math.floor(to / binHz + 0.5));
    let sum = 0;
    let weight = 0;
    for (let bin = first; bin <= last; bin += 1) {
      const overlap = Math.min(to, (bin + 0.5) * binHz) - Math.max(from, (bin - 0.5) * binHz);
      if (overlap > 0) {
        sum += byteFrequencyData[bin] * overlap;
        weight += overlap;
      }
    }
    out[band] = weight > 0 ? clamp01(sum / weight / 255) : 0;
  }
  return out;
}

/** Root-mean-square of AnalyserNode.getByteTimeDomainData() output (128 = silence), 0..1. */
export function rmsLevel(byteTimeDomainData) {
  const length = byteTimeDomainData ? byteTimeDomainData.length : 0;
  if (!length) return 0;
  let sum = 0;
  for (let i = 0; i < length; i += 1) {
    const sample = (byteTimeDomainData[i] - 128) / 128;
    sum += sample * sample;
  }
  return clamp01(Math.sqrt(sum / length));
}

/**
 * Linear RMS (what rmsLevel returns) -> 0..1 on a decibel scale: -50 dB and quieter is 0,
 * -10 dB and louder is 1. Normal speech near the mic (about -20 dB) lands around 0.75.
 * For drawing only; the focus gate works on the linear level.
 */
export function loudness(level) {
  if (!(level > 0)) return 0;
  return clamp01((20 * Math.log10(level) + 50) / 40);
}

const GATE_DEFAULTS = {
  nearFraction: 0.45, // near = at least this share of the user's own speaking level
  floorRatio: 2, // "clearly above the floor" = floor * floorRatio + floorMargin
  floorMargin: 0.012,
  releaseRatio: 0.75, // once open, stay open down to this share of the opening threshold
  holdMs: 300, // ...and for this long after the last frame that was loud enough
  floorRiseMs: 1500, // floor time constants, applied on quiet frames only
  floorFallMs: 1500,
  seedCap: 0.06, // the first frame seeds the floor, but never higher than this
  sustainMs: 400, // sound must last this long before it can teach the speaking level
  attackMs: 150, // smoothing of the level inside one stretch of sound
  latchMs: 5000, // a steady sound this long is the room (a fan), not speech
  steadyRatio: 0.5, // "steady" = its quietest frame is at least this share of its average
  autoForgetMs: 45000, // the self-learned speaking level fades, so one shout cannot lock the user out
};

/**
 * Near-field loudness gate ("voice focus"). Feed it one linear level per frame:
 *
 *   const { level, floor, threshold, near } = gate.update(rmsLevel(bytes), performance.now());
 *
 * - floor: the room. It follows the level slowly, up and down, on quiet frames only, so speech
 *   does not drag it up. A sound that stays loud and steady for `latchMs` (a fan switching on) is
 *   treated as the new room.
 * - speaking level: set by calibrate(levels) from a sample of the user talking, or, until then,
 *   learned as the loudest sustained sound heard so far (clicks and slams are too short to count).
 * - threshold: the larger of "clearly above the floor" and `nearFraction` x speaking level.
 * - near: level >= threshold, with hysteresis (a lower release threshold plus a `holdMs` hold) so
 *   it does not flicker between syllables.
 *
 * This is a loudness gate, NOT speaker identification. Before any speaking level is known, every
 * sound clearly above the room counts as near.
 */
export function createFocusGate(options) {
  const cfg = Object.assign({}, GATE_DEFAULTS, options || {});

  let floor = 0;
  let seeded = false;
  let lastAt = null;
  let open = false;
  let lastStrongAt = 0;
  let learned = 0; // self-learned speaking level
  let calibratedLevel = 0; // from calibrate(); wins over `learned`
  // The current unbroken stretch of sound above the floor.
  let runStart = null;
  let runMin = 0;
  let runAvg = 0;
  let runIsRoom = false;
  let learnedBeforeRun = 0;

  const aboveFloorAt = () => floor * cfg.floorRatio + cfg.floorMargin;
  const speech = () => (calibratedLevel > 0 ? calibratedLevel : learned);
  const thresholdNow = () => Math.max(aboveFloorAt(), speech() * cfg.nearFraction);
  const blend = (dt, ms) => (ms > 0 ? 1 - Math.exp(-dt / ms) : 1);

  function reset() {
    floor = 0;
    seeded = false;
    lastAt = null;
    open = false;
    lastStrongAt = 0;
    learned = 0;
    calibratedLevel = 0;
    runStart = null;
    runIsRoom = false;
  }

  function update(rawLevel, nowMs) {
    const level = clamp01(Number(rawLevel));
    const now = Number.isFinite(nowMs) ? nowMs : lastAt === null ? 0 : lastAt;
    // A long gap (hidden tab) or a clock that went backwards counts as no time at all.
    const dt = lastAt === null || now <= lastAt ? 0 : Math.min(now - lastAt, 250);
    lastAt = now;

    if (!seeded) {
      floor = Math.min(level, cfg.seedCap);
      seeded = true;
    }
    learned *= Math.exp(-dt / cfg.autoForgetMs);

    if (level < aboveFloorAt()) {
      // Quiet frame: the only place the floor moves (slow rise, slow fall).
      floor += (level - floor) * blend(dt, level > floor ? cfg.floorRiseMs : cfg.floorFallMs);
      runStart = null;
      runIsRoom = false;
    } else {
      if (runStart === null) {
        runStart = now;
        runMin = level;
        runAvg = level;
        runIsRoom = false;
        learnedBeforeRun = learned;
      } else {
        runMin = Math.min(runMin, level);
        runAvg += (level - runAvg) * blend(dt, cfg.attackMs);
      }
      const lasted = now - runStart;
      if (!runIsRoom && lasted >= cfg.latchMs && runMin >= runAvg * cfg.steadyRatio) {
        // Loud, long and steady: that is the room, not a voice. Forget what it taught us.
        runIsRoom = true;
        learned = learnedBeforeRun;
      }
      if (runIsRoom) floor += (runMin - floor) * blend(dt, cfg.floorRiseMs);
      else if (lasted >= cfg.sustainMs) learned = Math.max(learned, runAvg);
    }

    const threshold = thresholdNow();
    if (level >= threshold || (open && level >= threshold * cfg.releaseRatio)) {
      open = true;
      lastStrongAt = now;
    } else if (open && now - lastStrongAt > cfg.holdMs) {
      open = false;
    }
    return { level, floor, threshold, near: open };
  }

  /**
   * Teach the gate the user's speaking level from levels sampled while they talk (about 1.5 s).
   * Uses the louder half of the samples that are clearly above the floor, so pauses between words
   * do not pull it down. Returns the level, or 0 (and changes nothing) if the sample was silence.
   */
  function calibrate(levels) {
    const cut = aboveFloorAt();
    const voiced = [];
    for (const value of levels || []) {
      if (Number.isFinite(value) && value >= cut) voiced.push(Math.min(1, value));
    }
    if (!voiced.length) return 0;
    voiced.sort((a, b) => a - b);
    const upper = voiced.slice(Math.floor(voiced.length / 2));
    calibratedLevel = upper.reduce((sum, value) => sum + value, 0) / upper.length;
    return calibratedLevel;
  }

  return {
    update,
    calibrate,
    reset,
    /** The user's speaking level the gate is using (0 = not known yet). */
    get speechLevel() {
      return speech();
    },
    /** True once calibrate() has set the speaking level (false while it is only self-learned). */
    get calibrated() {
      return calibratedLevel > 0;
    },
  };
}
