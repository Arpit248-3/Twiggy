// The voice orb: one control that shows what Genie is doing (off, waiting for its name, listening,
// thinking, speaking) and lets you start, interrupt or stop it.
//
// It floats bottom-right on the page. When a drawer is open the drawer is a modal dialog (everything
// outside it is inert), so the orb moves into the drawer's header to stay clickable.
// The header slot sits after the Close button in the DOM (so a drawer still opens with focus on
// Close) and is placed before it visually with CSS `order`.
// Colours come from the active theme's CSS variables, so all five themes are covered.
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { voiceHandlers, type Shop } from "./Shop";
import { dispatchUiActions } from "./voiceActions";
import { getVoiceActivity, subscribeVoiceActivity } from "./voiceActivity";
import { rememberVoiceLang, useVoiceAgent, type VoiceHost, type VoiceState } from "./useVoiceAgent";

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
};

const CSS = `
.vo{position:fixed;right:18px;bottom:18px;z-index:60;display:flex;flex-direction:column;align-items:flex-end;gap:8px;
  font:600 12px/1.35 system-ui,sans-serif;color:var(--ink,#fff5e6);pointer-events:none}
.vo>*{pointer-events:auto}
.vo-docked{position:static;flex-direction:row;align-items:center}
.voiceOrbSlot{display:flex;align-items:center;margin-inline:auto 8px;order:1}
.drawerHead>button[aria-label="Close panel"]{order:2}
.vo-row{display:flex;align-items:center;gap:6px}
.vo-orb{--ring:#8a8f9c;width:58px;height:58px;border-radius:50%;border:3px solid var(--ring);padding:0;cursor:pointer;
  display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,var(--surface,#231d2a),var(--bg,#100d16));
  box-shadow:0 0 0 6px color-mix(in srgb,var(--ring) 28%,transparent),0 8px 22px #0006;
  transition:box-shadow .25s,border-color .25s}
.vo-docked .vo-orb{width:36px;height:36px;border-width:2px;box-shadow:0 0 0 3px color-mix(in srgb,var(--ring) 28%,transparent)}
.vo-dot{width:36%;height:36%;border-radius:50%;background:var(--ring)}
.vo[data-state="listening_wake"] .vo-orb{--ring:var(--brand,#ff733d);animation:voPulse 2.6s ease-in-out infinite}
.vo[data-state="awake"] .vo-orb{--ring:#2fbf71;animation:voPulse 1.3s ease-in-out infinite}
.vo[data-state="thinking"] .vo-orb{--ring:#e0a030}
.vo[data-state="thinking"] .vo-dot{animation:voBlink .9s ease-in-out infinite}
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
@keyframes voPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
@keyframes voBlink{0%,100%{opacity:1}50%{opacity:.35}}
.vo-still .vo-orb,.vo-still .vo-dot,[data-motion="off"] .vo-orb,[data-motion="off"] .vo-dot{animation:none!important}
@media (prefers-reduced-motion:reduce){.vo-orb,.vo-dot{animation:none!important}}
`;

export function VoiceOrbDock({ shop, paused = false }: { shop: Shop; paused?: boolean }) {
  // Any Genie mic or voice on the page (chat, cart review, hero prompt), not just the open drawer's.
  const activity = useSyncExternalStore(subscribeVoiceActivity, getVoiceActivity);
  const host: VoiceHost = {
    signedIn: !!shop.account,
    panel: shop.panel,
    busy: shop.busy,
    genieSpeaking: shop.genieVoice.speaking || activity.speaking,
    genieMic: shop.genieVoice.mic || activity.mic,
    review: shop.genieVoice.review,
    runTask: (text) => shop.askGenie(text, "voice"),
    interrupt: () => shop.interruptGenie(),
    decide: (kind) => shop.voiceDecide(kind),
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

  // The orb's mute also silences Genie's own spoken replies.
  const setVoiceMuted = shop.setVoiceMuted;
  useEffect(() => {
    setVoiceMuted(snap.muted);
  }, [setVoiceMuted, snap.muted]);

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
  // Listening language: English (also right for Hinglish) or Hindi. Replies follow what you said.
  const hindi = snap.lang === "hi-IN";
  const switchLang = () => {
    const next = hindi ? "en-IN" : "hi-IN";
    rememberVoiceLang(next);
    agent.setLang(next);
  };
  const status = snap.shield
    ? "Privacy shield \u00b7 mic paused"
    : (snap.note ? NOTE[snap.note] : "") || LABEL[snap.state];
  const showStatus = snap.active || snap.note !== "";
  const showCaptions = !docked && snap.active && (snap.shield || snap.heard !== "" || snap.reply !== "");

  const orb = (
    <div
      className={"vo" + (docked ? " vo-docked" : "") + (paused ? " vo-still" : "")}
      data-state={snap.shield ? "shield" : snap.state}
      data-voice-orb=""
    >
      {showCaptions && (
        <div className="vo-captions" aria-live="polite">
          {snap.shield && <p>Privacy Shield Active — Mic Paused. Type your password; nothing is being heard.</p>}
          {snap.heard !== "" && <p><b>You</b>{snap.heard}</p>}
          {snap.reply !== "" && <p><b>Genie</b>{snap.reply}</p>}
        </div>
      )}
      <div className="vo-row">
        {snap.active && (
          <button type="button" className="vo-mini" aria-pressed={snap.muted}
            aria-label={snap.muted ? "Unmute assistant" : "Mute assistant"}
            onClick={() => agent.setMuted(!snap.muted)}>
            {snap.muted ? "Unmute" : "Mute"}
          </button>
        )}
        {snap.active && (
          <button type="button" className="vo-mini" lang={hindi ? "hi" : "en"} onClick={switchLang}
            title={hindi ? "Listening in Hindi. Click for English." : "Listening in English and Hinglish. Click for Hindi."}
            aria-label={hindi ? "Assistant hears Hindi. Switch to English" : "Assistant hears English. Switch to Hindi"}>
            {hindi ? "\u0939\u093f\u0902" : "EN"}
          </button>
        )}
        {snap.active && (
          <button type="button" className="vo-mini" aria-label="Turn assistant off" onClick={() => agent.stop()}>
            Off
          </button>
        )}
        <button type="button" className="vo-orb" aria-pressed={snap.active} title={status}
          aria-label={"Voice assistant: " + status} onClick={() => agent.toggle()}>
          <span className="vo-dot" aria-hidden="true" />
        </button>
      </div>
      {showStatus && <span className="vo-status" role="status">{status}</span>}
      <style>{CSS}</style>
    </div>
  );
  return createPortal(orb, slot ?? document.body);
}

export default VoiceOrbDock;
