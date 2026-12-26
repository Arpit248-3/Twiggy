// React adapter for the framework-free voice agent (voiceAgentCore.js).
//
// The agent owns the wake word, the 5-state machine, the microphone lifecycle, anti-echo, barge-in
// and the privacy shield. This hook only gives it the browser (microphone, speaker, fetch, timers)
// and the app (the `host`), and re-renders when its state changes.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { getLang, LANGS, useLang, type Lang } from "./i18n";
import { createVoiceAgent } from "./voiceAgentCore.js";
import type { VoiceAgent, VoiceEnv, VoiceHost, VoiceLanguage, VoiceSnapshot, VoiceState } from "./voiceAgentCore.js";

export type { VoiceAgent, VoiceHost, VoiceLanguage, VoiceSnapshot, VoiceState };

type SpeechWindow = Window & {
  SpeechRecognition?: new () => unknown;
  webkitSpeechRecognition?: new () => unknown;
  __genieVoice?: VoiceAgent;
};

let serverAudio: HTMLAudioElement | null = null;

// The listening language follows the app language (i18n): one setting, not two. Each app language
// names the speech-recognition locale to listen in. A browser that cannot recognise that locale
// makes the agent fall back to en-IN and say so (note "stt_lang_fallback").
export function voiceLangFor(lang: Lang): string {
  return LANGS.find((l) => l.code === lang)?.speech || "en-IN";
}

/** The app's languages in the shape the agent's host wants (see VoiceHost.languages). */
export const VOICE_LANGUAGES: VoiceLanguage[] = LANGS.map((l) => ({ code: l.code, label: l.label, speech: l.speech }));
export const IS_MOBILE_BROWSER = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");

// A request to the voice endpoints is cancelled after this long, so a hung connection cannot hold
// the agent in "thinking" (the agent keeps its own timer as well; this one frees the socket).
const FETCH_TIMEOUT_MS = 12000;

function browserEnv(): VoiceEnv {
  const w = window as SpeechWindow;
  const canSpeak = "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  return {
    Recognition: w.SpeechRecognition || w.webkitSpeechRecognition || null,
    synth: canSpeak ? window.speechSynthesis : null,
    Utterance: canSpeak ? SpeechSynthesisUtterance : null,
    fetchJson: async (path: string, body: unknown) => {
      const abort = new AbortController();
      const timer = window.setTimeout(() => abort.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch("/api/" + path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: abort.signal,
        });
        if (!res.ok) throw new Error("http_" + res.status);
        return await res.json();
      } finally {
        window.clearTimeout(timer);
      }
    },
    lang: voiceLangFor(getLang()),
    eotMs: 1800,
    eotShortMs: 900,
    tapToTalk: IS_MOBILE_BROWSER,
    keepAwake: true,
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

  // Listen in the app's language; switching the app language restarts the microphone in it.
  const uiLang = useLang();
  useEffect(() => {
    agent.setLang(voiceLangFor(uiLang));
  }, [agent, uiLang]);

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
