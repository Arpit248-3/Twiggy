// The voice orb: one control that shows what Genie is doing (off, waiting for its name, listening,
// thinking, speaking) and lets you start, interrupt or stop it.
//
// It floats bottom-right on the page. When a drawer is open the drawer is a modal dialog (everything
// outside it is inert), so the orb moves into the drawer's header to stay clickable.
// The header slot sits after the Close button in the DOM (so a drawer still opens with focus on
// Close) and is placed before it visually with CSS `order`.
// Colours come from the active theme's CSS variables, so all five themes are covered.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { GenieCharacter } from "./GenieCharacter";
import { GenieStage } from "./GenieStage";
import { LANGS, useLang, useT } from "./i18n";
import { createMicMeter, type MicMeter } from "./voiceAudio";
import { createVoicePrint, median, type VoicePrint } from "./voicePrint";
import { voiceHandlers, type Shop } from "./Shop";
import { dispatchUiActions } from "./voiceActions";
import { getVoiceActivity, subscribeVoiceActivity } from "./voiceActivity";
import { IS_MOBILE_BROWSER, useVoiceAgent, VOICE_LANGUAGES, type VoiceHost, type VoiceState } from "./useVoiceAgent";

const LABEL: Record<VoiceState, string> = {
  dormant: "off, tap to start",
  listening_wake: "Say \u201cHey Genie\u201d",
  awake: "Listening\u2026",
  thinking: "Thinking\u2026",
  speaking: "Speaking \u00b7 tap to interrupt",
};

const NOTE: Record<string, string> = {
  mic_denied: "Microphone is blocked. Allow it in the address bar, then tap again.",
  no_mic: "No microphone found.",
  stt_network: "Speech recognition needs internet. Retrying\u2026",
  stt_unavailable: "Voice input is unavailable in this browser.",
  unsupported: "Voice needs Chrome or Edge on a computer.",
  stt_lang_fallback: "This browser cannot listen in that language. Listening in English instead.",
  heard_trimmed: "That was long, so I kept the first part.",
  thinking_timeout: "That took too long. Please say it again.",
  intent_unreachable: "I could not check that. Use the Approve or Decline button.",
  mic_shared_off: "Live voice waves are off on this device so I can hear you. Please say that again.",
};
// A voice-level sound at the microphone (speech close to it is roughly 0.05 to 0.3).
const VOICE_LEVEL = 0.06;
// After this long in "thinking" the status line starts counting, so a slow answer never looks dead.
const SLOW_AFTER_S = 3;

// Voice focus: how long after the last close-to-the-mic sound a recognised sentence still counts.
// Speech recognition delivers words a moment after they were spoken, so this must cover that delay.
const NEAR_WINDOW_MS = 2500;
const SILENT = { level: 0, bands: [] as number[] };
function storedFocus(): boolean {
  try { return window.localStorage.getItem("twiggy.voiceFocus") === "1"; } catch { return false; }
}
// The wave meter is a second reader of the microphone. If it ever stopped speech recognition from
// hearing on this device, it stays off until the tab is closed (or voice focus is turned on by hand).
function storedMeterOff(): boolean {
  try { return window.sessionStorage.getItem("twiggy.micMeterOff") === "1"; } catch { return false; }
}
function rememberMeterOff(off: boolean) {
  try { if (off) window.sessionStorage.setItem("twiggy.micMeterOff", "1"); else window.sessionStorage.removeItem("twiggy.micMeterOff"); } catch { /* not remembered */ }
}

// ── Experimental voice check (voicePrint.js) ──
// A pitch-only heuristic for this browser. It is NOT speaker identification and NOT security: it
// can only make Genie ask one question before a SPOKEN "yes" approves an order. It never refuses
// anything, never touches a tapped approval, and does nothing when it has no data or anything fails.
const MIN_PITCH_READINGS = 4;     // an utterance needs this many pitch readings (120 ms apart) to count
const MAX_PITCH_READINGS = 200;
let voiceCheckAnswered = false;   // answered once: not asked again until the page is reloaded
function voiceCheckOff(): boolean {
  try { return window.localStorage.getItem("twiggy.voiceCheck") === "off"; } catch { return true; }
}

const CSS = `
.vo{position:fixed;right:18px;bottom:18px;z-index:60;display:flex;flex-direction:column;align-items:flex-end;gap:8px;
  font:600 12px/1.35 system-ui,sans-serif;color:var(--ink,#fff5e6);pointer-events:none}
.vo>*{pointer-events:auto}
.vo-docked{position:static;flex-direction:row;align-items:center}
.voiceOrbSlot{display:flex;align-items:center;margin-inline:auto 8px;order:1}
.drawerHead>button:not(.drawerSizeBtn){order:2}
.vo-row{display:flex;align-items:center;gap:6px}
.vo-orb{--ring:#8a8f9c;width:58px;height:58px;border-radius:50%;border:3px solid var(--ring);padding:0;cursor:pointer;
  display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,var(--surface,#231d2a),var(--bg,#100d16));
  box-shadow:0 0 0 6px color-mix(in srgb,var(--ring) 28%,transparent),0 8px 22px #0006;
  transition:box-shadow .25s,border-color .25s}
.vo-docked .vo-orb{width:36px;height:36px;border-width:2px;box-shadow:0 0 0 3px color-mix(in srgb,var(--ring) 28%,transparent)}
.vo-orb svg{pointer-events:none}
.vo[data-state="listening_wake"] .vo-orb{--ring:var(--brand,#ff733d);animation:voPulse 2.6s ease-in-out infinite}
.vo[data-state="awake"] .vo-orb{--ring:#2fbf71;animation:voPulse 1.3s ease-in-out infinite}
.vo[data-state="thinking"] .vo-orb{--ring:#e0a030}
.vo[data-state="speaking"] .vo-orb{--ring:#8f6bff;animation:voPulse 1.3s ease-in-out infinite}
.vo[data-state="shield"] .vo-orb{--ring:#d9534f}
.vo-mini{font:inherit;color:inherit;cursor:pointer;padding:4px 9px;border-radius:999px;border:1px solid var(--line,#ffffff33);
  background:color-mix(in srgb,var(--surface,#231d2a) 92%,transparent)}
.vo-status{max-width:230px;text-align:right;padding:3px 9px;border-radius:999px;border:1px solid var(--line,#ffffff33);
  background:color-mix(in srgb,var(--surface,#231d2a) 92%,transparent)}
.vo-docked .vo-status{display:none}
@media (max-width:520px){.vo-docked .vo-mini{display:none}}
.vo-captions{max-width:min(330px,calc(100vw - 36px));padding:10px 12px;border-radius:14px;font-weight:500;font-size:13px;
  border:1px solid var(--line,#ffffff33);background:color-mix(in srgb,var(--surface,#231d2a) 96%,transparent);box-shadow:0 10px 30px #0005}
.vo-captions p{margin:0 0 4px;overflow-wrap:anywhere}
.vo-captions p:last-child{margin-bottom:0}
.vo-captions b{color:var(--brand,#ff733d);margin-right:6px}
.vo-check{pointer-events:auto}
.vo-checkRow{flex-wrap:wrap;margin-top:6px}
.vo-hud{position:fixed;right:18px;bottom:18px;z-index:80;max-width:min(360px,calc(100vw - 36px));display:flex;flex-direction:column;gap:6px;pointer-events:none;font:500 13px/1.4 system-ui,sans-serif;color:var(--ink,#fff5e6)}
dialog>.vo-hud{position:sticky;right:auto;bottom:12px;margin:12px 0 0 auto}
.vo-hudCard{max-height:38vh;overflow:auto;pointer-events:auto;padding:10px 12px;border-radius:14px;border:1px solid var(--line,#ffffff33);background:color-mix(in srgb,var(--surface,#231d2a) 96%,transparent);box-shadow:0 12px 32px #0007}
.vo-hudHead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;font-size:12px;font-weight:700}
.vo-hudBadge{display:inline-flex;align-items:center;gap:6px}
.vo-hudDot{width:8px;height:8px;border-radius:50%;background:var(--brand,#ff733d);display:inline-block}
.vo-hudCard[data-state="awake"] .vo-hudDot{background:#2fbf71}
.vo-hudCard[data-state="thinking"] .vo-hudDot{background:#e0a030}
.vo-hudCard[data-state="speaking"] .vo-hudDot{background:#8f6bff}
.vo-hudCard p{margin:0 0 4px;overflow-wrap:anywhere}
.vo-hudCard p:last-child{margin-bottom:0}
.vo-hudCard b{color:var(--brand,#ff733d);margin-right:6px}
.vo-hudSteps{list-style:none;margin:6px 0 0;padding:6px 0 0;border-top:1px solid var(--line,#ffffff22);display:flex;flex-direction:column;gap:3px;font-size:12px;opacity:.92}
.vo-hudSteps li{display:flex;align-items:center;justify-content:space-between;gap:8px}
@keyframes voPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
.vo-still .vo-orb,[data-motion="off"] .vo-orb{animation:none!important}
@media (prefers-reduced-motion:reduce){.vo-orb{animation:none!important}}
`;

export function VoiceOrbDock({ shop, paused = false }: { shop: Shop; paused?: boolean }) {
  // Any Genie mic or voice on the page (chat, cart review, hero prompt), not just the open drawer's.
  const activity = useSyncExternalStore(subscribeVoiceActivity, getVoiceActivity);
  const uiLang = useLang();
  const t = useT();
  // ── full-screen voice mode, the mic meter behind its waves, and voice focus ──
  const [stage, setStage] = useState(false);
  const [focusOn, setFocusOn] = useState(storedFocus);
  const meter = useRef<MicMeter | null>(null);
  const [meterOn, setMeterOn] = useState(false);   // false: no mic reading, the waves move on their own
  const [meterOff, setMeterOff] = useState(storedMeterOff);
  const lastNear = useRef(0);
  const focusRef = useRef(focusOn);
  focusRef.current = focusOn;
  function chooseFocus(on: boolean) {
    setFocusOn(on);
    if (on) { setMeterOff(false); rememberMeterOff(false); }   // asked for by hand: try the meter again
    try { window.localStorage.setItem("twiggy.voiceFocus", on ? "1" : "0"); } catch { /* not remembered */ }
  }
  // ── experimental voice check: pitch readings of the current utterance, and what they suggested ──
  const print = useRef<VoicePrint | null>(null);
  const utterPitches = useRef<number[]>([]);
  const hearingUser = useRef(false);            // set below: the agent is listening and Genie is silent
  const voiceDoubt = useRef(false);             // the last utterance with a verdict sounded "different"
  const doubtPitch = useRef<number | null>(null);
  const checkOff = useRef<boolean | null>(null);
  if (checkOff.current === null) checkOff.current = voiceCheckOff();
  const [checkOpen, setCheckOpen] = useState(false);
  // True only when a spoken "yes" should first be met with the question. Any doubt or error: false.
  function voiceCheckDue(): boolean {
    try {
      return voiceDoubt.current && !voiceCheckAnswered && !IS_MOBILE_BROWSER && !meterOff && !stage
        && !!shop.genieVoice.review && !voiceCheckOff();
    } catch { return false; }
  }
  function answerVoiceCheck(how: "me" | "other" | "off") {
    voiceCheckAnswered = true;
    setCheckOpen(false);
    try {
      if (how === "me") { voiceDoubt.current = false; print.current?.add(doubtPitch.current); }
      if (how === "off") { checkOff.current = true; window.localStorage.setItem("twiggy.voiceCheck", "off"); }
    } catch { /* not remembered */ }
  }
  // ── voice host: everything the agent knows about, and may do in, the app ──
  const host: VoiceHost = {
    signedIn: !!shop.account,
    panel: shop.panel,
    busy: shop.busy,
    genieSpeaking: shop.genieVoice.speaking || activity.speaking,
    genieMic: shop.genieVoice.mic || activity.mic,
    review: shop.genieVoice.review,
    // Context for short answers ("the second one", "UPI", "yes"), set by the Genie chat.
    awaiting: shop.genieTalk.awaiting,
    lastReply: shop.genieTalk.lastReply,
    uiLang,
    languages: VOICE_LANGUAGES,
    uiCommand: (cmd, arg) => {
      if (cmd === "minimize" && stage) { setStage(false); return; }   // "minimise" first leaves voice mode
      shop.uiCommand(cmd, arg);
    },
    // Voice focus: with the gate on, speech counts only if someone was close to the mic in the last moments.
    near: () => {
      const m = meter.current;
      return !focusRef.current || !m || !m.running || performance.now() - lastNear.current < NEAR_WINDOW_MS;
    },
    // The recogniser cannot hear while the meter also reads the microphone: close the meter for good.
    releaseMic: () => {
      const m = meter.current;
      if (!m || !m.running) return false;
      m.stop();
      meter.current = null;
      setMeterOn(false);
      setMeterOff(true);
      rememberMeterOff(true);
      return true;
    },
    runTask: (text) => shop.askGenie(text, "voice"),
    interrupt: () => shop.interruptGenie(),
    decide: (kind) => {
      // Voice check: a spoken "yes" in a voice that sounded different is first met with one
      // question (the card below). Nothing is approved here; the user answers, then says yes again.
      // A tapped Approve never comes through this function, and "no" is never held back.
      if (kind === "approve" && voiceCheckDue()) { setCheckOpen(true); return; }
      shop.voiceDecide(kind);
    },
    openAuth: (mode, prefill, pendingTask) => {
      if (pendingTask) shop.askGenie(pendingTask, "voice"); // kept, and sent once the user has signed in
      shop.open(mode === "sign_up" ? "Create account" : "Sign in");
      if (prefill) shop.prefillAuth(prefill);
    },
    applyActions: (actions) => {
      dispatchUiActions(actions, voiceHandlers(shop));
    },
  };
  const { snap, agent } = useVoiceAgent(host);

  // Voice check, part 1: when an utterance has just been sent (awake -> thinking), compare the
  // median pitch of its readings with the usual pitch on this device. Only that number is kept.
  hearingUser.current = snap.state === "awake" && !host.genieSpeaking;
  const pitchState = useRef(snap.state);
  useEffect(() => {
    const was = pitchState.current;
    pitchState.current = snap.state;
    if (was === snap.state) return;
    const readings = utterPitches.current;
    utterPitches.current = [];                    // every change of state starts a clean utterance
    if (was !== "awake" || snap.state !== "thinking" || checkOff.current) return;
    try {
      const hz = readings.length >= MIN_PITCH_READINGS ? median(readings) : null;
      if (!print.current) print.current = createVoicePrint(window.localStorage);
      const verdict = print.current.compare(hz);
      if (verdict === "different") { voiceDoubt.current = true; doubtPitch.current = hz; }
      else {
        if (hz !== null) print.current.add(hz);
        if (verdict === "match") voiceDoubt.current = false;   // "unknown" (too short to tell) changes nothing
      }
    } catch { voiceDoubt.current = false; }
  }, [snap.state]);
  // The question goes away with the review it was about, or when voice is turned off.
  const reviewOpen = !!shop.genieVoice.review;
  useEffect(() => {
    if (!snap.active || !reviewOpen) setCheckOpen(false);
  }, [snap.active, reviewOpen]);

  // The orb's mute also silences Genie's own spoken replies.
  const setVoiceMuted = shop.setVoiceMuted;
  useEffect(() => {
    setVoiceMuted(snap.muted);
  }, [setVoiceMuted, snap.muted]);

  // Voice mode opens when Genie is woken ("Hey Genie", "hello", or a tap) and nothing needs to be
  // looked at; it steps aside when a page (cart, orders, profile, sign-in) opens, so that page is visible.
  const page = shop.panel !== "";
  const before = useRef(snap.state);
  useEffect(() => {
    const was = before.current;
    before.current = snap.state;
    if (!snap.active) setStage(false);
    else if ((was === "listening_wake" || was === "dormant") && snap.state !== "listening_wake" && snap.state !== "dormant" && !page) setStage(true);
  }, [snap.state, snap.active, page]);
  useEffect(() => {
    if (page) setStage(false);
  }, [page, shop.busy, shop.pendingPrompt]);

  // The meter runs only while it is needed: for the waves in voice mode, or for voice focus.
  const wantMeter = !IS_MOBILE_BROWSER && snap.active && !snap.shield && !meterOff && (stage || focusOn);
  useEffect(() => {
    if (!wantMeter) return;
    const m = createMicMeter();
    meter.current = m;
    lastNear.current = performance.now();
    void m.start().then((ok) => { if (meter.current === m) setMeterOn(ok); });
    const tick = window.setInterval(() => {
      if (!m.running) return;
      const heard = m.read();
      if (heard.near) lastNear.current = performance.now();
      agent.noteSound(heard.level >= VOICE_LEVEL);   // lets the agent notice "sound but no words"
      // Voice check: note the pitch of what the user is saying right now (a number, never audio).
      if (hearingUser.current && heard.level >= VOICE_LEVEL && !checkOff.current && utterPitches.current.length < MAX_PITCH_READINGS) {
        const hz = m.pitch();
        if (hz !== null) utterPitches.current.push(hz);
      }
    }, 120);
    return () => {
      window.clearInterval(tick);
      m.stop();
      if (meter.current === m) { meter.current = null; setMeterOn(false); }
    };
  }, [agent, wantMeter]);
  useEffect(() => {
    meter.current?.setFocus(focusOn);
  }, [focusOn, wantMeter]);

  // "Turn on voice focus" / "voice focus off", spoken or from a button elsewhere.
  const seenCommand = useRef(shop.genieCommand.seq);
  useEffect(() => {
    if (shop.genieCommand.seq === seenCommand.current) return;
    seenCommand.current = shop.genieCommand.seq;
    if (shop.genieCommand.cmd === "voice_focus_on") chooseFocus(true);
    else if (shop.genieCommand.cmd === "voice_focus_off") chooseFocus(false);
    else if (shop.genieCommand.cmd === "stop_listening") agent.stop();
    else if (shop.genieCommand.cmd === "start_listening") agent.start();
  }, [agent, shop.genieCommand.seq]);

  // Unified live state: guarantees 'Listening...' immediately flips to 'Thinking...' or 'Speaking...'
  const liveVoiceState: VoiceState = (snap.state === "thinking" || shop.busy)
    ? "thinking"
    : (snap.state === "speaking" || shop.genieVoice.speaking || activity.speaking)
      ? "speaking"
      : snap.state;
  const effectiveState: VoiceState | "shield" = snap.shield ? "shield" : liveVoiceState;

  // Seconds spent in "thinking": a slow server must look busy, not dead.
  const [thinkingFor, setThinkingFor] = useState(0);
  useEffect(() => {
    setThinkingFor(0);
    if (effectiveState !== "thinking") return;
    const began = performance.now();
    const tick = window.setInterval(() => setThinkingFor(Math.round((performance.now() - began) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, [effectiveState]);

  // What Genie last said: its own short lines (greetings, "opening your cart") or the chat's reply.
  const [said, setSaid] = useState("");
  const [langPrompt, setLangPrompt] = useState<{ code: string; label: string } | null>(null);
  useEffect(() => {
    const onLangOffer = (ev: Event) => setLangPrompt((ev as CustomEvent<{ code: string; label: string } | null>).detail || null);
    window.addEventListener("twiggy:lang-prompt", onLangOffer);
    return () => window.removeEventListener("twiggy:lang-prompt", onLangOffer);
  }, []);
  useEffect(() => { if (!snap.active) setLangPrompt(null); }, [snap.active]);
  useEffect(() => { if (snap.reply) setSaid(snap.reply); }, [snap.reply]);
  useEffect(() => { if (shop.genieTalk.lastReply) setSaid(shop.genieTalk.lastReply); }, [shop.genieTalk.lastReply]);
  useEffect(() => { if (snap.heard) setSaid(""); }, [snap.heard]);

  // Follow the open drawer: it renders a slot in its header for the orb. Checked after every
  // render, because the drawer can appear later than the panel name (it waits for the options).
  const [slot, setSlot] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const found = shop.panel ? document.querySelector("dialog.drawer .voiceOrbSlot") : null;
    setSlot((prev) => (prev === found ? prev : found));
  });

  // Esc turns voice off when no dialog is open (an open dialog uses Esc to close itself).
  useEffect(() => {
    if (!snap.active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) agent.stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [agent, snap.active]);

  if (!agent.supported) return null;

  const docked = slot !== null;
  // ── language button: the agent listens in the app's language; the button cycles the app's languages ──
  const langAt = Math.max(0, LANGS.findIndex((l) => l.code === uiLang));
  const langNow = LANGS[langAt];
  const langNext = LANGS[(langAt + 1) % LANGS.length];
  const switchLang = () => shop.uiCommand("set_language", langNext.code);
  // LABEL and NOTE hold the English text; they are translated here, at render, by state / note code.
  const noteText = snap.note && NOTE[snap.note]
    ? t("voice.error." + snap.note, NOTE[snap.note])
    : effectiveState === "thinking" && thinkingFor >= SLOW_AFTER_S
      ? t("voice.note.working", "Still working on it \u00b7 {n} s", { n: thinkingFor })
      : "";
  const status = snap.shield
    ? t("voice.shield_status", "Privacy shield \u00b7 mic paused")
    : noteText || (IS_MOBILE_BROWSER && liveVoiceState === "listening_wake"
      ? t("voice.status.tap_to_speak", "Tap to speak")
      : t("voice.status." + liveVoiceState, LABEL[liveVoiceState]));
  const showStatus = snap.active || snap.note !== "";
  const liveReply = snap.reply || shop.genieTalk.lastReply || said;
  const showCaptions = !docked && snap.active && (snap.shield || snap.heard !== "" || liveReply !== "" || shop.genieSteps.length > 0);
  // On the Genie chat page the chat itself shows the same words and steps, so the card would only cover it.
  const showDockedHud = docked && snap.active && !stage && shop.panel !== "Genie" && (effectiveState === "thinking" || effectiveState === "speaking" || snap.heard !== "" || liveReply !== "" || shop.genieSteps.length > 0);
  const hudTarget = (slot && slot.closest("dialog")) || document.body;
  // Voice check, part 2: the question. Any answer closes it; the user then says or taps yes again.
  const checkCard = checkOpen && snap.active ? (
    <div className="vo-captions vo-check" role="alert">
      <p><b>Genie</b>{t("voice.check.ask", "This voice sounds different from the one usually heard on this device. Is the account holder ordering, or someone on their behalf? (Experimental pitch check, not a security feature.)")}</p>
      <div className="vo-row vo-checkRow">
        <button type="button" className="vo-mini" onClick={() => answerVoiceCheck("me")}>{t("voice.check.me", "It is me")}</button>
        <button type="button" className="vo-mini" onClick={() => answerVoiceCheck("other")}>{t("voice.check.other", "Someone else, with my permission")}</button>
        <button type="button" className="vo-mini" onClick={() => answerVoiceCheck("off")}>{t("voice.check.off", "Do not ask on this device")}</button>
      </div>
    </div>
  ) : null;

  const orb = (
    <div
      className={"vo" + (docked ? " vo-docked" : "") + (paused ? " vo-still" : "")}
      data-state={effectiveState}
      data-voice-orb=""
    >
      {langPrompt && snap.active && (
        <div className="vo-captions" role="region" aria-label="Language switch confirmation">
          <p><b>Genie</b>{t("voice.lang_confirm", "Switch app UI & voice to {lang}?", { lang: langPrompt.label })}</p>
          <div className="vo-row" style={{ marginTop: 6 }}>
            <button type="button" className="vo-mini" onClick={() => { const code = langPrompt.code; setLangPrompt(null); shop.uiCommand("set_language", code); }}>
              {t("voice.lang_yes", "Yes, switch")}
            </button>
            <button type="button" className="vo-mini" onClick={() => setLangPrompt(null)}>
              {t("voice.lang_no", "Keep current")}
            </button>
          </div>
        </div>
      )}
      {!docked && checkCard}
      {showCaptions && (
        <div className="vo-captions" aria-live="polite">
          {snap.shield && <p>{t("voice.shield_caption", "Privacy Shield Active — Mic Paused. Type your password; nothing is being heard.")}</p>}
          {snap.heard !== "" && <p><b>{t("genie.you", "You")}</b>{snap.heard}</p>}
          {liveReply !== "" && <p><b>Genie</b>{liveReply}</p>}
          {shop.genieSteps.length > 0 && (
            <ul className="vo-hudSteps">
              {shop.genieSteps.slice(-4).map((st) => (
                <li key={st.id}><span>{st.label}</span><span>{st.status === "running" ? "..." : st.status === "done" ? "✓" : "!"}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="vo-row">
        {snap.active && (
          <button type="button" className="vo-mini" aria-pressed={snap.muted}
            aria-label={snap.muted ? t("voice.unmute_aria", "Unmute assistant") : t("voice.mute_aria", "Mute assistant")}
            onClick={() => agent.setMuted(!snap.muted)}>
            {snap.muted ? t("voice.unmute", "Unmute") : t("voice.mute", "Mute")}
          </button>
        )}
        {snap.active && (
          <button type="button" className="vo-mini" onClick={switchLang}
            title={t("voice.lang_title", "App and listening language: {now}. Click for {next}.", { now: langNow.label, next: langNext.label })}
            aria-label={t("voice.lang_aria", "Assistant listens in {now}. Switch the app to {next}", { now: langNow.label, next: langNext.label })}>
            {langNow.native}
          </button>
        )}
        {snap.active && !stage && (
          <button type="button" className="vo-mini" onClick={() => setStage(true)}
            aria-label={t("voice.open_stage_label", "Open full-screen voice mode")}>
            {t("voice.open_stage", "Voice mode")}
          </button>
        )}
        {snap.active && (
          <button type="button" className="vo-mini" aria-label={t("voice.off_aria", "Turn assistant off")} onClick={() => agent.stop()}>
            {t("voice.off", "Off")}
          </button>
        )}
        <button type="button" className="vo-orb" aria-pressed={snap.active} title={status}
          aria-label={t("voice.orb_aria", "Voice assistant: {status}", { status })} onClick={() => agent.toggle()}>
          <GenieCharacter state={effectiveState} size={docked ? 30 : 50} title="" />
        </button>
      </div>
      {showStatus && <span className="vo-status" role="status">{status}</span>}
      <style>{CSS}</style>
    </div>
  );
  return <>
    {createPortal(orb, slot ?? document.body)}
    {(showDockedHud || (docked && checkCard !== null)) && createPortal(
      <div className="vo-hud" aria-live="polite">
        {checkCard}
        {showDockedHud && <div className="vo-hudCard" data-state={effectiveState}>
          <div className="vo-hudHead">
            <span className="vo-hudBadge"><i className="vo-hudDot" />{status}</span>
          </div>
          {snap.heard !== "" && <p><b>{t("genie.you", "You")}</b>{snap.heard}</p>}
          {liveReply !== "" && <p><b>Genie</b>{liveReply}</p>}
          {shop.genieSteps.length > 0 && (
            <ul className="vo-hudSteps">
              {shop.genieSteps.slice(-4).map((st) => (
                <li key={st.id}><span>{st.label}</span><span>{st.status === "running" ? "..." : st.status === "done" ? "✓" : "!"}</span></li>
              ))}
            </ul>
          )}
        </div>}
      </div>,
      hudTarget,
    )}
    <GenieStage
      open={stage && snap.active}
      state={effectiveState}
      heard={snap.heard}
      reply={liveReply}
      note={noteText}
      steps={shop.genieSteps}
      read={meterOn ? () => meter.current?.read() ?? SILENT : null}
      muted={snap.muted}
      focusOn={focusOn}
      langLabel={langNow.native}
      onOrb={() => agent.toggle()}
      onMinimize={() => setStage(false)}
      onStop={() => agent.stop()}
      onMute={() => agent.setMuted(!snap.muted)}
      onLang={switchLang}
      onFocus={() => chooseFocus(!focusOn)}
      onType={(text) => shop.askGenie(text, "text")}
      tapToTalk={IS_MOBILE_BROWSER}
      stackKey={shop.panel}
    />
  </>;
}

export default VoiceOrbDock;
