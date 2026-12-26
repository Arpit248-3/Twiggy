// Types for voiceAgentCore.js (kept as plain JavaScript so it is unit-tested without a build).

export type VoiceState = "dormant" | "listening_wake" | "awake" | "thinking" | "speaking";

export interface WakeResult {
  matched: boolean;
  wakeOnly: boolean;
  command: string;
  index: number;
}

export function consonantSkeleton(word: string): string;
export function damerauLevenshtein(a: string, b: string): number;
export function isWakeToken(token: string): boolean;
/** Standby wake test: the assistant's name near the start, or a greeting on its own. */
export function detectWake(utterance: string): WakeResult;
/** The name only (no greeting-only wake); used while the assistant is already awake. */
export function detectName(utterance: string): WakeResult;
/** True when the whole utterance is just a greeting ("hello", "hey there", "namaste"). */
export function isGreetingOnly(utterance: string): boolean;
/** Rough Latin reading of a Devanagari word (other text is returned unchanged). */
export function latinise(word: string): string;
/** True for Hindi written in Latin letters ("Aapka cart khol raha hoon"). Used to pick a voice. */
export function looksHinglish(text: string): boolean;
/** BCP-47 voice locale for a text: its script, else hi-IN for Hinglish, else the fallback. */
export function speechLocaleFor(text: string, fallback?: string): string;
/** The installed voice for a locale (exact tag, then same language), or null. */
/** A reply cut into short pieces (sentence ends first) that a browser voice reads reliably. */
export function speechChunks(text: string, max?: number): string[];
export function pickVoice<T extends { lang: string }>(voices: ArrayLike<T> | null | undefined, lang: string): T | null;

export const VOICE_STATES: VoiceState[];

export interface VoiceUiAction {
  action: string;
  [key: string]: unknown;
}

/** Account-form fields the server may fill from speech. There is deliberately no password. */
export interface VoicePrefill {
  email?: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  serviceable?: boolean;
}

/** What Genie's chat is waiting for (shop.genieTalk.awaiting). */
export type VoiceAwaiting = "review" | "second" | "payment" | "question" | "confirm" | null;

/** One app language: its code (i18n `Lang`), English name and speech-recognition locale. */
export interface VoiceLanguage {
  code: string;
  label: string;
  speech: string;
}

/** What the agent needs from the app. Pushed in after every render. */
export interface VoiceHost {
  signedIn: boolean;
  panel: string;
  busy: boolean;
  genieSpeaking: boolean;
  genieMic: boolean;
  review: "quote" | "second" | "swap" | null;
  /** Context for short answers: what the chat is waiting for and what Genie last said. */
  awaiting: VoiceAwaiting;
  lastReply: string;
  /** The app's display language (i18n `Lang` code). */
  uiLang: string;
  /** Languages the app offers. The agent never offers or "switches to" one that is not listed. */
  languages?: VoiceLanguage[];
  /** App controls: "maximize", "set_language" + code, "payment" + mode, "clear_chat" ... (shop.uiCommand). */
  uiCommand(cmd: string, arg?: string): void;
  runTask(text: string): void;
  interrupt(): void;
  decide(kind: "approve" | "decline"): void;
  openAuth(mode: "sign_in" | "sign_up", prefill: VoicePrefill | null, pendingTask: string | null): void;
  applyActions(actions: VoiceUiAction[]): void;
  /**
   * Optional voice focus. Return false while nobody has been close to the microphone recently:
   * what is heard then is ignored. A loudness gate, not speaker identification.
   */
  near?(): boolean;
  /**
   * The app may hold a second reader of the microphone (the wave meter). When speech recognition
   * cannot hear (see `why`: "audio-capture", "mic_restarts", "no_words"), the agent asks the app
   * to close it. Return true only if a reader was open and is now closed.
   */
  releaseMic?(why: string): boolean;
}

export interface VoiceSnapshot {
  state: VoiceState;
  active: boolean;
  shield: boolean;
  muted: boolean;
  heard: string;
  reply: string;
  note: string;
  lang: string;
}

/** Everything the agent touches outside itself, so tests can fake all of it. */
export interface VoiceEnv {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Recognition: (new () => any) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  synth: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Utterance: (new (text: string) => any) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fetchJson(path: string, body: unknown): Promise<any>;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  now?: () => number;
  lang?: string;
  eotMs?: number;
  eotShortMs?: number;
  tapToTalk?: boolean;
  keepAwake?: boolean;
  playAudio?: (base64: string, codec: string) => Promise<void>;
  stopAudio?: () => void;
}

export interface VoiceAgent {
  readonly supported: boolean;
  getState(): VoiceSnapshot;
  subscribe(listener: () => void): () => void;
  setHost(host: VoiceHost): void;
  start(): void;
  stop(): void;
  toggle(): void;
  wakeNow(): void;
  interrupt(): void;
  setMuted(muted: boolean): void;
  setShield(on: boolean): void;
  setLang(lang: string): void;
  hear(text: string): void;
  /** From the app's microphone meter, a few times a second: is there a voice-level sound right now? */
  noteSound(loud: boolean): void;
  /** Close the recogniser and open a fresh one. */
  resetMic(): void;
  /** What the microphone and the server last did. Nothing here is sent anywhere. */
  diagnostics(): {
    state: string; micOpen: boolean; results: number; msSinceResult: number | null; lastError: string;
    lastServer: { path: string; ok: boolean; ms: number } | null;
  };
  destroy(): void;
}

export function createVoiceAgent(env: VoiceEnv): VoiceAgent;
