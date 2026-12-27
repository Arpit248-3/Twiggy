// Microphone meter for Genie's voice mode: opens the mic, and on each animation frame reports how
// loud it is, a few speech bands for the wave ribbons, and whether the sound is "near" (the
// voice-focus loudness gate in voiceFocus.js). It only measures. Nothing is recorded, nothing is
// sent anywhere, and the analyser is never connected to the speakers (no feedback).
//
// Speech recognition (useVoiceAgent) opens the microphone on its own; this meter is a second,
// independent reader of the same device. Desktop Chrome and Edge allow both at once. Some Android
// browsers give the mic to one reader only, so if start() resolves false, or recognition goes
// quiet while the meter runs, stop() the meter: the waves then fall back to their own motion.
import { bandsFromSpectrum, createFocusGate, rmsLevel, type FocusGateOptions } from "./voiceFocus";
import { estimatePitch } from "./voicePrint";

export interface MicReading {
  /** Linear RMS loudness 0..1 (speech near the mic is roughly 0.05 to 0.3). */
  level: number;
  /** Log-spaced speech bands, low to high, each 0..1. */
  bands: number[];
  /**
   * Voice focus: true while the sound is loud enough to be the person at the microphone.
   * Always true when focus is off, and also when the meter is not running: a gate that cannot
   * hear must not block anyone.
   */
  near: boolean;
}

export interface MicMeter {
  /** Open the mic and start measuring. Resolves false (never throws) if denied or unsupported. */
  start(): Promise<boolean>;
  /** Stop the tracks and close the audio context. Safe to call twice, or before start resolves. */
  stop(): void;
  readonly running: boolean;
  /** Cheap; call once per animation frame. Zeros when not running. */
  read(): MicReading;
  /** Turn the near-field loudness gate on or off. When off, `near` is always true. */
  setFocus(on: boolean): void;
  readonly focus: boolean;
  /**
   * Sample the user's speaking level for about `ms` (default 1500) while they talk, and give it
   * to the gate. Resolves the level, or 0 if the meter is not running or only silence was heard.
   */
  calibrate(ms?: number): Promise<number>;
  /** The speaking level voice focus is using right now (0 = not learned yet). */
  readonly speechLevel: number;
  /**
   * Pitch of the sound at the microphone right now in Hz, or null (not running, silence, noise).
   * For the experimental voice check (voicePrint.js): a pitch estimate only, not who is speaking.
   */
  pitch(): number | null;
}

export interface MicMeterOptions {
  /** How many bands read() returns. Default 16. */
  bands?: number;
  /** Tuning for the loudness gate (see voiceFocus.js). */
  gate?: FocusGateOptions;
}

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};
const FFT_SIZE = 1024;
const SMOOTHING = 0.75;
const CALIBRATE_EVERY_MS = 30;

type AudioContextCtor = typeof AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function createMicMeter(options: MicMeterOptions = {}): MicMeter {
  const bandCount = Math.max(1, Math.floor(options.bands ?? 16));
  const gate = createFocusGate(options.gate);
  const silent = (): MicReading => ({ level: 0, bands: new Array<number>(bandCount).fill(0), near: true });

  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let wave = new Uint8Array(0);
  let spectrum = new Uint8Array(0);
  let floatWave = new Float32Array(0); // for pitch(); made on first use
  let focus = true;
  let starting: Promise<boolean> | null = null;
  let generation = 0; // bumped by stop(), so a start() still waiting for permission gives up
  let lastReadAt = -1;
  let lastReading = silent();
  let calibrateTimer: number | null = null;
  let endCalibration: ((level: number) => void) | null = null;

  function release() {
    if (calibrateTimer !== null) window.clearInterval(calibrateTimer);
    calibrateTimer = null;
    if (endCalibration) endCalibration(0);
    endCalibration = null;
    try {
      source?.disconnect();
    } catch {
      /* already disconnected */
    }
    stream?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
    stream = null;
    context = null;
    source = null;
    analyser = null;
    lastReadAt = -1;
    lastReading = silent();
  }

  function stop() {
    generation += 1;
    starting = null;
    release();
  }

  async function open(mine: number): Promise<boolean> {
    const Ctor = audioContextCtor();
    const devices = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!Ctor || !devices || typeof devices.getUserMedia !== "function") return false;

    let granted: MediaStream;
    try {
      granted = await devices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
    } catch {
      return false; // denied, no microphone, or an insecure page
    }
    if (mine !== generation) {
      granted.getTracks().forEach((track) => track.stop()); // stop() was called while we waited
      return false;
    }

    try {
      stream = granted;
      context = new Ctor();
      analyser = context.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = SMOOTHING;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -25;
      source = context.createMediaStreamSource(granted);
      source.connect(analyser); // deliberately NOT connected to context.destination
      wave = new Uint8Array(analyser.fftSize);
      spectrum = new Uint8Array(analyser.frequencyBinCount);
      granted.getTracks().forEach((track) => {
        track.onended = () => stop(); // unplugged, or permission revoked
      });
      if (context.state === "suspended") await context.resume().catch(() => undefined);
    } catch {
      granted.getTracks().forEach((track) => track.stop());
      if (mine === generation) release();
      return false;
    }
    if (mine !== generation) return false; // stop() ran during resume(); it already released everything
    gate.reset();
    return true;
  }

  function start(): Promise<boolean> {
    if (analyser) {
      // Already open. A context suspended by the browser (tab was in the background) is woken up.
      if (context && context.state === "suspended") void context.resume().catch(() => undefined);
      return Promise.resolve(true);
    }
    if (starting) return starting;
    const mine = generation;
    const attempt = open(mine).then((ok) => {
      if (starting === attempt) starting = null;
      return ok;
    });
    starting = attempt;
    return attempt;
  }

  function sampleLevel(): number {
    if (!analyser) return 0;
    analyser.getByteTimeDomainData(wave);
    return rmsLevel(wave);
  }

  function read(): MicReading {
    if (!analyser || !context) return lastReading;
    const at = nowMs();
    if (lastReadAt >= 0 && at - lastReadAt < 8) return lastReading; // several readers, one frame
    lastReadAt = at;
    const level = sampleLevel();
    analyser.getByteFrequencyData(spectrum);
    const heard = gate.update(level, at); // always fed, so the floor is right when focus turns on
    lastReading = {
      level,
      bands: bandsFromSpectrum(spectrum, context.sampleRate, bandCount),
      near: focus ? heard.near : true,
    };
    return lastReading;
  }

  function pitch(): number | null {
    if (!analyser || !context) return null;
    try {
      if (floatWave.length !== analyser.fftSize) floatWave = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(floatWave);
      return estimatePitch(floatWave, context.sampleRate);
    } catch {
      return null; // a browser without float time-domain data: no pitch, nothing else changes
    }
  }

  function calibrate(ms = 1500): Promise<number> {
    if (!analyser) return Promise.resolve(0);
    if (endCalibration) endCalibration(0); // a newer calibration replaces one still running
    if (calibrateTimer !== null) window.clearInterval(calibrateTimer);
    const levels: number[] = [];
    const until = nowMs() + Math.max(200, ms);
    return new Promise<number>((resolve) => {
      endCalibration = resolve;
      calibrateTimer = window.setInterval(() => {
        levels.push(sampleLevel());
        if (nowMs() < until) return;
        if (calibrateTimer !== null) window.clearInterval(calibrateTimer);
        calibrateTimer = null;
        endCalibration = null;
        resolve(gate.calibrate(levels));
      }, CALIBRATE_EVERY_MS);
    });
  }

  return {
    start,
    stop,
    read,
    calibrate,
    pitch,
    setFocus(on: boolean) {
      focus = on;
      lastReadAt = -1;
    },
    get focus() {
      return focus;
    },
    get running() {
      return analyser !== null;
    },
    get speechLevel() {
      return gate.speechLevel;
    },
  };
}
