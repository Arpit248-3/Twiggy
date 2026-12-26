import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./Shop";
import { reportVoiceActivity } from "./voiceActivity";
import { pickVoice, speechChunks, speechLocaleFor } from "./voiceAgentCore.js";

export const SPEECH_LOCALES: Record<string, string> = {
  auto: "en-IN",
  en: "en-IN",
  hi: "hi-IN",
  kn: "kn-IN",
  ta: "ta-IN",
  te: "te-IN",
  bn: "bn-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  ml: "ml-IN",
  pa: "pa-IN",
  or: "or-IN",
  as: "as-IN",
  ur: "ur-IN",
};

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  readonly error?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function reviewTranscriptSafety(text: string): string | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  const flags: string[] = [];
  if (
    /\b(yes|haan|ha|haa|han|confirm|approve|place\s+order|order\s+now|checkout)\b/i.test(
      cleaned,
    )
  ) {
    flags.push("approval words");
  }
  if (/\b(\d+|one|two|three|four|five|six|double|triple|do|teen|char|paanch|plate|plates)\b/i.test(cleaned)) {
    flags.push("quantities");
  }
  if (
    /\b(allerg\w*|peanut|moongfali|dairy|milk|doodh|gluten|wheat|soy|sesame|egg|anda|nut|cashew|almond|jain|veg|non[- ]?veg)\b/i.test(
      cleaned,
    )
  ) {
    flags.push("diet/allergens");
  }
  if (!flags.length) return null;
  return `Voice transcript includes ${flags.join(", ")} — review and edit below before sending.`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const b64 = result.includes(",") ? result.split(",")[1] : result;
      if (!b64) reject(new Error("Empty audio capture."));
      else resolve(b64);
    };
    reader.onerror = () => reject(new Error("Failed to read recorded audio."));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceGenie({
  lang,
  bhashiniConfigured = false,
  onTranscript,
}: {
  lang: string;
  bhashiniConfigured?: boolean;
  onTranscript: (text: string) => void;
}) {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const [safetyWarning, setSafetyWarning] = useState<string | null>(null);
  const [fromVoice, setFromVoice] = useState(false);

  const fromVoiceRef = useRef(false);
  const lastTranscriptRef = useRef("");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(false);
  // True while an utterance queued by THIS hook is pending or playing. The browser has one global
  // speech queue, shared with the voice orb, so this hook may only cancel speech it started.
  const ownSpeechRef = useRef(false);
  const activityId = useRef(Symbol("genie-voice"));

  const sttSupported =
    getSpeechRecognitionCtor() !== null ||
    (bhashiniConfigured &&
      typeof navigator !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== "undefined");

  const ttsSupported =
    (typeof window !== "undefined" && "speechSynthesis" in window) || bhashiniConfigured;

  const syncTranscriptCheck = useCallback((nextText: string) => {
    const trimmed = nextText.trim();
    if (!trimmed) {
      fromVoiceRef.current = false;
      lastTranscriptRef.current = "";
      setFromVoice(false);
      setSafetyWarning(null);
      return;
    }
    if (fromVoiceRef.current) {
      if (lastTranscriptRef.current) {
        const origToks = new Set(lastTranscriptRef.current.toLowerCase().split(/\s+/).filter((w) => w.length >= 3));
        const nextToks = trimmed.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
        const overlap = nextToks.some((w) => origToks.has(w));
        if (origToks.size >= 2 && nextToks.length >= 3 && !overlap) {
          fromVoiceRef.current = false;
          lastTranscriptRef.current = "";
          setFromVoice(false);
          setSafetyWarning(null);
          return;
        }
      }
      setSafetyWarning(reviewTranscriptSafety(nextText));
    }
  }, []);

  // The reply being read aloud: its token (a newer reply or a stop replaces it), the current
  // piece's time limit, and the utterance itself.
  const speakToken = useRef<object | null>(null);
  const speakLimit = useRef<number | null>(null);
  const liveUtterance = useRef<SpeechSynthesisUtterance | null>(null);

  const clearVoiceState = useCallback(() => {
    fromVoiceRef.current = false;
    lastTranscriptRef.current = "";
    setFromVoice(false);
    setSafetyWarning(null);
    setVoiceNote("");
  }, []);

  const stopSpeaking = useCallback(() => {
    speakToken.current = null;
    if (speakLimit.current !== null) window.clearTimeout(speakLimit.current);
    speakLimit.current = null;
    liveUtterance.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    ownSpeechRef.current = false;
    setSpeaking(false);
  }, []);

  const setMuted = useCallback(
    (next: boolean) => {
      mutedRef.current = next;
      setMutedState(next);
      if (next) stopSpeaking();
    },
    [stopSpeaking],
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        /* ignore stop race */
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        /* ignore stop race */
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setListening(false);
  }, []);

  const startBhashiniFallbackCapture = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceNote("Voice input is unavailable in this browser. Type your message below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setListening(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) return;
        setVoiceNote("Transcribing with Bhashini…");
        void blobToBase64(blob)
          .then((audio_base64) =>
            api<{ text: string }>("voice/transcribe", {
              audio_base64,
              source_lang: lang === "auto" ? "hi" : lang,
              audio_format: blob.type.includes("wav") ? "wav" : "webm",
            }),
          )
          .then((res) => {
            fromVoiceRef.current = true;
            lastTranscriptRef.current = res.text.trim();
            setFromVoice(true);
            onTranscript(res.text);
            setSafetyWarning(reviewTranscriptSafety(res.text));
            setVoiceNote("Review the transcribed prompt below before sending.");
          })
          .catch(() => {
            setVoiceNote("Voice transcription unavailable right now. Type your request below.");
          });
      };
      setListening(true);
      setVoiceNote("Recording for Bhashini ASR… click mic to finish.");
      recorder.start();
    } catch {
      setListening(false);
      setVoiceNote("Microphone permission denied or unavailable. Type your message below.");
    }
  }, [lang, onTranscript]);

  const startListening = useCallback(() => {
    if (listening) {
      stopListening();
      return;
    }
    setVoiceNote("");
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      if (bhashiniConfigured) {
        void startBhashiniFallbackCapture();
      } else {
        setVoiceNote("Voice input is unavailable in this browser. Type your message below.");
      }
      return;
    }
    try {
      const recognition = new Ctor();
      recognitionRef.current = recognition;
      const locale = SPEECH_LOCALES[lang] || "en-IN";
      recognition.lang = locale;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => {
        setListening(true);
        setVoiceNote(`Listening (${locale})…`);
      };
      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          const t = event.results[i]?.[0]?.transcript;
          if (t) parts.push(t);
        }
        const transcript = parts.join(" ").trim();
        if (!transcript) return;
        fromVoiceRef.current = true;
        lastTranscriptRef.current = transcript;
        setFromVoice(true);
        onTranscript(transcript);
        setSafetyWarning(reviewTranscriptSafety(transcript));
      };
      recognition.onerror = (event) => {
        const code = event?.error || "";
        if (code === "not-allowed" || code === "service-not-allowed") {
          setVoiceNote("Microphone permission denied. Type your message below.");
        } else if (code === "audio-capture") {
          setVoiceNote("No microphone found. Type your message below.");
        } else if (code === "no-speech") {
          setVoiceNote("No speech heard. Try again or type below.");
        } else {
          setVoiceNote("Voice recognition unavailable right now. Type your message below.");
        }
        setListening(false);
        recognitionRef.current = null;
      };
      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
        if (fromVoiceRef.current) {
          setVoiceNote("Transcript added — review or edit before sending.");
        }
      };
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      setVoiceNote("Voice input could not start. Type your message below.");
    }
  }, [bhashiniConfigured, lang, listening, onTranscript, startBhashiniFallbackCapture, stopListening]);

  const speak = useCallback(
    (text: string) => {
      const cleaned = text.replace(/[*_`#]+/g, " ").replace(/\s+/g, " ").trim();
      if (mutedRef.current || !cleaned) return;
      stopSpeaking();
      // On "Auto" or English the text decides: a reply written in an Indian script is read by that
      // language's voice (an English voice cannot read Devanagari), and Hinglish (Hindi in Latin
      // letters) by the Hindi voice. Any other chosen language uses its own voice.
      const locale =
        lang === "auto" || lang === "en" ? speechLocaleFor(cleaned, "en-IN") : SPEECH_LOCALES[lang] || "en-IN";
      if (
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        typeof SpeechSynthesisUtterance !== "undefined"
      ) {
        try {
          // Read in short pieces. Chrome stops a long utterance after about fifteen seconds and then
          // never says it ended, which would leave "speaking" on and the orb's microphone closed.
          // Every piece also has a time limit of its own, so one silent failure cannot strand it.
          const parts = speechChunks(cleaned, 170);
          const voices = window.speechSynthesis.getVoices();
          // `lang` alone is only a hint and many browsers ignore it: pick the installed voice.
          const matching = pickVoice(voices, locale);
          const token = {};
          speakToken.current = token;
          const finish = () => {
            if (speakToken.current !== token) return;
            speakToken.current = null;
            liveUtterance.current = null;
            ownSpeechRef.current = false;
            setSpeaking(false);
          };
          let at = 0;
          const next = () => {
            if (speakToken.current !== token) return;      // stopped, or a newer reply took over
            if (at >= parts.length || mutedRef.current) { finish(); return; }
            const part = parts[at++];
            const utter = new SpeechSynthesisUtterance(part);
            utter.lang = locale;
            if (matching) utter.voice = matching;
            let settled = false;
            const step = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(limit);
              next();
            };
            utter.onend = step;
            utter.onerror = step;
            const limit = window.setTimeout(() => {
              if (settled || speakToken.current !== token) return;
              try { window.speechSynthesis.cancel(); } catch { /* nothing was playing */ }
              step();
            }, 4000 + part.length * 110);
            speakLimit.current = limit;
            liveUtterance.current = utter;   // held on purpose: a collected utterance may never report its end
            window.speechSynthesis.speak(utter);
          };
          ownSpeechRef.current = true;
          setSpeaking(true);                 // at once, so the orb closes its microphone before the first word
          next();
          return;
        } catch {
          speakToken.current = null;
          ownSpeechRef.current = false;
          setSpeaking(false);
        }
      }
      if (bhashiniConfigured) {
        const srcLang = lang === "auto" ? "en" : lang;
        void api<{ audio_base64: string; audio_format: string }>("voice/speak", {
          text: cleaned.slice(0, 1000),
          source_lang: srcLang,
        })
          .then((res) => {
            if (mutedRef.current) return;
            const audio = new Audio(`data:audio/${res.audio_format};base64,${res.audio_base64}`);
            audioRef.current = audio;
            audio.onended = () => setSpeaking(false);
            audio.onerror = () => setSpeaking(false);
            setSpeaking(true);
            void audio.play().catch(() => setSpeaking(false));
          })
          .catch(() => {
            setSpeaking(false);
          });
      }
    },
    [bhashiniConfigured, lang, stopSpeaking],
  );

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      // Only our own speech: another speaker (the voice orb) may be talking through the same queue.
      if (ownSpeechRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      audioRef.current?.pause();
    };
  }, []);

  // Let the voice orb know when this mic or voice is in use (see voiceActivity.ts).
  useEffect(() => {
    reportVoiceActivity(activityId.current, { mic: listening, speaking });
  }, [listening, speaking]);
  useEffect(() => {
    const id = activityId.current;
    return () => reportVoiceActivity(id, null);
  }, []);

  return {
    sttSupported,
    ttsSupported,
    listening,
    speaking,
    muted,
    fromVoice,
    setMuted,
    voiceNote,
    safetyWarning,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    syncTranscriptCheck,
    clearVoiceState,
  };
}
