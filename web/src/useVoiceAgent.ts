// React adapter for the framework-free voice agent (voiceAgentCore.js).
//
// The agent owns the wake word, the 5-state machine, the microphone lifecycle, anti-echo, barge-in
// and the privacy shield. This hook only gives it the browser (microphone, speaker, fetch, timers)
// and the app (the `host`), and re-renders when its state changes.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createVoiceAgent } from "./voiceAgentCore.js";
import type { VoiceAgent, VoiceEnv, VoiceHost, VoiceSnapshot, VoiceState } from "./voiceAgentCore.js";

export type { VoiceAgent, VoiceHost, VoiceSnapshot, VoiceState };

type SpeechWindow = Window & {
  SpeechRecognition?: new () => unknown;
  webkitSpeechRecognition?: new () => unknown;
  __genieVoice?: VoiceAgent;
};

let serverAudio: HTMLAudioElement | null = null;

// The listening language is a per-browser convenience, so it lives in localStorage. Storage can be
// unavailable (private windows, blocked site data): every access is guarded and English is the default.
const LANG_KEY = "twiggy.voiceLang";

function storedVoiceLang(): string {
  try {
    return window.localStorage.getItem(LANG_KEY) === "hi-IN" ? "hi-IN" : "en-IN";
  } catch {
    return "en-IN";
  }
}

export function rememberVoiceLang(lang: string): void {
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* not remembered; the switch still works for this visit */
  }
}

function browserEnv(): VoiceEnv {
  const w = window as SpeechWindow;
  const canSpeak = "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  return {
    Recognition: w.SpeechRecognition || w.webkitSpeechRecognition || null,
    synth: canSpeak ? window.speechSynthesis : null,
    Utterance: canSpeak ? SpeechSynthesisUtterance : null,
    fetchJson: async (path: string, body: unknown) => {
      const res = await fetch("/api/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("http_" + res.status);
      return res.json();
    },
    lang: storedVoiceLang(),
    setTimeout: (fn: () => void, ms: number) => window.setTimeout(fn, ms),
    clearTimeout: (id: unknown) => window.clearTimeout(id as number),
    playAudio: (base64: string, codec: string) =>
      new Promise<void>((resolve, reject) => {
        const el = new Audio("data:audio/" + (codec === "mp3" ? "mpeg" : "wav") + ";base64," + base64);
        serverAudio = el;
        el.onended = () => resolve();
        el.onerror = () => reject(new Error("audio_failed"));
        el.play().catch(reject);
      }),
    stopAudio: () => {
      if (serverAudio) {
        serverAudio.pause();
        serverAudio = null;
      }
    },
  };
}

function passwordFocused(el: EventTarget | null): boolean {
  return el instanceof HTMLInputElement && el.type === "password";
}

export function useVoiceAgent(host: VoiceHost): { snap: VoiceSnapshot; agent: VoiceAgent } {
  const ref = useRef<VoiceAgent | null>(null);
  if (ref.current === null) ref.current = createVoiceAgent(browserEnv());
  const agent = ref.current;
  const snap = useSyncExternalStore(agent.subscribe, agent.getState);

  // Hand the agent the app's latest state and callbacks after every render.
  useEffect(() => {
    agent.setHost(host);
  });

  // Privacy shield: the microphone is off whenever a password field has focus.
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      if (passwordFocused(e.target)) agent.setShield(true);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (passwordFocused(e.target)) window.setTimeout(() => agent.setShield(passwordFocused(document.activeElement)), 0);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [agent]);

  // A focused password field can vanish with its drawer (no focusout fires): re-check on panel change.
  useEffect(() => {
    agent.setShield(passwordFocused(document.activeElement));
  }, [agent, host.panel]);

  useEffect(() => {
    // Console aid for testing without a microphone:  __genieVoice.start(); __genieVoice.hear("hey genie open my cart")
    (window as SpeechWindow).__genieVoice = agent;
    // On unmount (or a dev hot-reload) just switch it off; the agent stays reusable.
    return () => agent.stop();
  }, [agent]);

  return { snap, agent };
}
