// Types for voicePrint.js (kept as plain JavaScript so it is unit-tested without a build).
// Experimental pitch-only heuristic. It is NOT speaker identification and NOT a security feature.

export const PITCH_MIN_HZ: number;
export const PITCH_MAX_HZ: number;
export const MIN_RMS: number;
export const MIN_PEAK: number;
/** compare() answers "unknown" until this many utterances are stored (5). */
export const ENROLL_MIN: number;
/** "different" = more than this many octaves from the usual pitch (0.32, about 25 %). */
export const DIFF_OCTAVES: number;
/** How many utterance pitches are kept (40). */
export const MAX_SAMPLES: number;
export const DEFAULT_KEY: string;

/**
 * Fundamental frequency in Hz of a frame of time-domain audio in -1..1, or null when there is no
 * clear pitch between 70 and 400 Hz (silence, noise, bad input).
 */
export function estimatePitch(samples: ArrayLike<number> | null | undefined, sampleRate: number): number | null;

/** Median of the finite numbers given, or null if there are none. */
export function median(numbers: Iterable<number> | null | undefined): number | null;

/** A localStorage-like object. It may be missing, and its methods may throw. */
export interface PrintStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export type VoiceVerdict = "unknown" | "match" | "different";

export interface VoicePrint {
  /** Remember one utterance's pitch in Hz. Only the number is stored, never audio. */
  add(pitchHz: number | null | undefined): void;
  count(): number;
  /** Median stored pitch in Hz, or null when nothing is stored. */
  usual(): number | null;
  /** "unknown" with fewer than ENROLL_MIN utterances or no pitch. Never a proof of identity. */
  compare(pitchHz: number | null | undefined): VoiceVerdict;
  reset(): void;
}

export function createVoicePrint(storage: PrintStorage | null | undefined, key?: string): VoicePrint;
