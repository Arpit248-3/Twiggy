// Types for voiceFocus.js (kept as plain JavaScript so it is unit-tested without a build).

/** Anything indexable that holds analyser bytes (a Uint8Array in the browser). */
export type ByteSamples = ArrayLike<number>;

/**
 * AnalyserNode.getByteFrequencyData() output -> `bandCount` values in 0..1, log-spaced between
 * about 80 Hz and 8 kHz. Bad input returns zeros.
 */
export function bandsFromSpectrum(
  byteFrequencyData: ByteSamples | null | undefined,
  sampleRate: number,
  bandCount: number,
): number[];

/** RMS of AnalyserNode.getByteTimeDomainData() output (128 = silence), linear 0..1. */
export function rmsLevel(byteTimeDomainData: ByteSamples | null | undefined): number;

/** Linear RMS -> 0..1 on a decibel scale (-50 dB = 0, -10 dB = 1). For drawing only. */
export function loudness(level: number): number;

export interface FocusGateOptions {
  /** `near` needs at least this share of the user's own speaking level. Default 0.45. */
  nearFraction?: number;
  /** "Clearly above the floor" = floor * floorRatio + floorMargin. Defaults 2 and 0.012. */
  floorRatio?: number;
  floorMargin?: number;
  /** Once open, stay open down to this share of the opening threshold. Default 0.75. */
  releaseRatio?: number;
  /** Stay open this long after the last loud-enough frame. Default 300 ms. */
  holdMs?: number;
  /** Noise-floor time constants, applied on quiet frames only. Default 1500 ms each. */
  floorRiseMs?: number;
  floorFallMs?: number;
  /** The first frame seeds the floor, capped at this level. Default 0.06. */
  seedCap?: number;
  /** A sound must last this long to teach the speaking level. Default 400 ms. */
  sustainMs?: number;
  attackMs?: number;
  /** A steady sound this long is treated as the room. Default 5000 ms. */
  latchMs?: number;
  steadyRatio?: number;
  /** Time constant with which the self-learned speaking level fades. Default 45000 ms. */
  autoForgetMs?: number;
}

export interface FocusReading {
  /** The level that was passed in, clamped to 0..1. */
  level: number;
  /** Current noise floor (the room). */
  floor: number;
  /** Level a closed gate needs to open. */
  threshold: number;
  /** True while the sound is loud enough to be the person at the microphone. */
  near: boolean;
}

/** Near-field loudness gate. It is NOT speaker identification. */
export interface FocusGate {
  update(level: number, nowMs: number): FocusReading;
  /** Set the user's speaking level from levels sampled while they talk. Returns it (0 = silence, unchanged). */
  calibrate(levels: ArrayLike<number> | Iterable<number>): number;
  reset(): void;
  readonly speechLevel: number;
  readonly calibrated: boolean;
}

export function createFocusGate(options?: FocusGateOptions): FocusGate;
