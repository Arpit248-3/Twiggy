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
export function detectWake(utterance: string): WakeResult;
/** Rough Latin reading of a Devanagari word (other text is returned unchanged). */
export function latinise(word: string): string;
/** BCP-47 voice locale for a text, chosen by the script it is written in. */
export function speechLocaleFor(text: string, fallback?: string): string;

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

/** What the agent needs from the app. Pushed in after every render. */
export interface VoiceHost {
  signedIn: boolean;
  panel: string;
  busy: boolean;
  genieSpeaking: boolean;
  genieMic: boolean;
  review: "quote" | "second" | "swap" | null;
  runTask(text: string): void;
  interrupt(): void;
  decide(kind: "approve" | "decline"): void;
  openAuth(mode: "sign_in" | "sign_up", prefill: VoicePrefill | null, pendingTask: string | null): void;
  applyActions(actions: VoiceUiAction[]): void;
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
  destroy(): void;
}

export function createVoiceAgent(env: VoiceEnv): VoiceAgent;
