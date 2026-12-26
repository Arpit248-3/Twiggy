// Genie's full-screen voice mode: the page behind is blurred, Genie rises out of the lamp, ribbons
// move with your voice, and the latest words, the steps Genie is taking and any card it needs you
// to look at sit in one place.
//
// Presentation only. Everything comes in as props and goes out as callbacks; this file knows
// nothing about the shop or the voice agent. It is a modal <dialog> (showModal), so it sits above
// an already-open drawer, traps focus natively, and Esc or a click on the blurred margin asks the
// owner to minimise. It renders into document.body, so it can be mounted from anywhere.
import { Children, lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AudioLines, Bike, Check, CircleAlert, CreditCard, Heart, Languages, MapPin, Minimize2, Power, ReceiptText,
  Search, SendHorizontal, ShoppingCart, Sparkles, Users, UtensilsCrossed, Volume2, VolumeX, type LucideIcon,
} from "lucide-react";
import { GenieCharacter } from "./GenieCharacter";
import { VoiceWaves, type VoiceWavesMode } from "./VoiceWaves";
import { useT } from "./i18n";
import { loudness } from "./voiceFocus";
import "./genieStage.css";

// The 3D character brings three.js with it, so it is fetched only when voice mode first opens.
// Until it has loaded, and wherever WebGL2 is missing, the SVG character stands in.
const Genie3D = lazy(() => import("./Genie3D"));

let webgl2: boolean | null = null;
function canUse3D(): boolean {
  if (webgl2 !== null) return webgl2;
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2");
    webgl2 = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // do not hold a context for the probe
  } catch {
    webgl2 = false;
  }
  return webgl2;
}

// Styles for the parts added with the 3D character: its box, the per-state tint and the thought
// cloud. Kept here (not in genieStage.css) so they travel with this file.
const STAGE_3D_CSS = `
dialog.genieStage[data-genie-stage]{--gs-state:#8c9bff}
dialog.genieStage[data-genie-stage][data-state="dormant"]{--gs-state:#9a90d6}
dialog.genieStage[data-genie-stage][data-state="awake"]{--gs-state:#3fd9cf}
dialog.genieStage[data-genie-stage][data-state="thinking"]{--gs-state:#f2b53a}
dialog.genieStage[data-genie-stage][data-state="speaking"]{--gs-state:#f76d8c}
dialog.genieStage[data-genie-stage][data-state="shield"]{--gs-state:#a2a6b0}
dialog.genieStage .gs-orbWrap{position:relative;display:grid;place-items:center}
dialog.genieStage .gs-orbWrap::before{content:"";position:absolute;inset:6% 4% 2%;border-radius:50%;pointer-events:none;
  background:radial-gradient(closest-side,color-mix(in srgb,var(--gs-state) 34%,transparent),transparent);
  transition:background .5s}
dialog.genieStage .gs-orb{position:relative}
dialog.genieStage .gs-orb .g3d.g3d{display:block;position:relative;aspect-ratio:1;width:clamp(160px,30vh,300px)}
dialog.genieStage.gs--side .gs-orb .g3d.g3d{width:clamp(140px,25vh,220px)}
dialog.genieStage .gs-orb .g3d.g3d svg{width:100%;height:100%}
@media (max-width:520px){
  dialog.genieStage .gs-orb .g3d.g3d{width:clamp(156px,29vh,230px)}
  dialog.genieStage.gs--side .gs-orb .g3d.g3d{width:clamp(108px,17vh,156px)}
}
@media (max-height:560px){
  dialog.genieStage .gs-orb .g3d.g3d,dialog.genieStage.gs--side .gs-orb .g3d.g3d{width:104px}
}
dialog.genieStage .gs-cloud{position:absolute;z-index:2;left:68%;bottom:66%;box-sizing:border-box;
  max-width:min(210px,calc(50vw - 18% - 16px));padding:9px 15px 10px;border-radius:24px;pointer-events:none;
  background:color-mix(in srgb,var(--gs-state) 16%,#fffdf8);color:#2a1b2e;text-align:left;
  font:700 .92rem/1.25 DM,system-ui,sans-serif;filter:drop-shadow(0 6px 14px #0005);
  transform-origin:0 100%;animation:gsCloudIn .32s cubic-bezier(.3,1.4,.5,1)}
dialog.genieStage .gs-cloud::before,dialog.genieStage .gs-cloud::after{content:"";position:absolute;z-index:-1;
  border-radius:50%;background:inherit}
dialog.genieStage .gs-cloud::before{left:12px;top:-9px;width:36px;height:28px}
dialog.genieStage .gs-cloud::after{left:38px;top:-15px;width:46px;height:36px}
dialog.genieStage .gs-cloudTail,dialog.genieStage .gs-cloudTail::after{position:absolute;border-radius:50%;
  background:color-mix(in srgb,var(--gs-state) 16%,#fffdf8)}
dialog.genieStage .gs-cloudTail{left:-3px;bottom:-9px;width:13px;height:13px}
dialog.genieStage .gs-cloudTail::after{content:"";left:-10px;bottom:-9px;width:7px;height:7px}
dialog.genieStage .gs-cloudLine{position:relative;display:flex;align-items:baseline;gap:5px;white-space:nowrap}
dialog.genieStage .gs-cloudDots{display:inline-flex;gap:3px}
dialog.genieStage .gs-cloudDots i{width:5px;height:5px;border-radius:50%;background:currentColor;
  animation:gsCloudDot 1.2s ease-in-out infinite}
dialog.genieStage .gs-cloudDots i:nth-child(2){animation-delay:.16s}
dialog.genieStage .gs-cloudDots i:nth-child(3){animation-delay:.32s}
dialog.genieStage .gs-cloudStep{position:relative;display:-webkit-box;margin-top:2px;overflow:hidden;
  -webkit-line-clamp:2;-webkit-box-orient:vertical;font-weight:500;font-size:.74rem;line-height:1.25;
  overflow-wrap:anywhere;opacity:.82}
@keyframes gsCloudIn{from{opacity:0;transform:scale(.6)}}
@keyframes gsCloudDot{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}
`;

export type StageState = "dormant" | "listening_wake" | "awake" | "thinking" | "speaking" | "shield";

export interface StageStep {
  id: string;
  label: string;
  status: "running" | "done" | "error";
  detail?: string;
  tool?: string;
  ms?: number;
}

export interface GenieStageProps {
  open: boolean;
  state: StageState;
  /** Latest user words (may be interim). */
  heard: string;
  /** Latest Genie words. */
  reply: string;
  /** Error or hint line. */
  note?: string;
  /** Steps of the current turn, newest last. The last five are shown. */
  steps: StageStep[];
  /** Mic meter reader for the waves and the character (linear RMS level, bands 0..1). */
  read: (() => { level: number; bands: number[] }) | null;
  muted: boolean;
  /** "Voice focus" (near-field loudness gate) toggle state. */
  focusOn: boolean;
  /** Listening language shown on its button, e.g. "EN" or "हिं". */
  langLabel: string;
  /** Tap on the character: start, interrupt or stop listening. */
  onOrb(): void;
  /** Leave voice mode but keep the assistant running in the small orb. */
  onMinimize(): void;
  /** Turn the assistant off. */
  onStop(): void;
  onMute(): void;
  onLang(): void;
  onFocus(): void;
  /** Optional typed fallback: shows a small text field with a send button. */
  onType?(text: string): void;
  /** Rich content: review card, payment choices, results. */
  children?: ReactNode;
  /**
   * Optional. Change this value to lift the stage back above a dialog that opened after it
   * (dialogs stack in the order they were opened). Pass, for example, the open panel's name.
   */
  /** Mobile Chrome tap-to-talk mode: standby waits for a tap rather than a wake word. */
  tapToTalk?: boolean;
  stackKey?: unknown;
}

const SHOWN_STEPS = 5;

const WAVES: Record<StageState, VoiceWavesMode> = {
  dormant: "idle",
  listening_wake: "listening",
  awake: "listening",
  thinking: "thinking",
  speaking: "speaking",
  shield: "idle",
};

// A small picture per kind of step, chosen from words in the tool's name. Decoration only.
const STEP_ICONS: [RegExp, LucideIcon][] = [
  [/cart|basket/, ShoppingCart],
  [/pay|upi|card|wallet/, CreditCard],
  [/track|deliver|rider|eta/, Bike],
  [/order|confirm|place|proposal|checkout/, ReceiptText],
  [/address|location|geo|map|city/, MapPin],
  [/squad|group|split|friend/, Users],
  [/taste|feedback|prefer|memory/, Heart],
  [/meal|menu|dish|kitchen|restaurant/, UtensilsCrossed],
  [/search|find|option|what_if|look/, Search],
];

function stepIcon(tool: string | undefined): LucideIcon {
  const name = (tool ?? "").toLowerCase();
  for (const [pattern, icon] of STEP_ICONS) if (pattern.test(name)) return icon;
  return Sparkles;
}

function motionOff(): boolean {
  if (document.documentElement.dataset.motion === "off") return true;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function GenieStage(props: GenieStageProps) {
  const {
    open, state, heard, reply, note, steps, read, muted, focusOn, langLabel,
    onOrb, onMinimize, onStop, onMute, onLang, onFocus, onType, children, tapToTalk = false, stackKey,
  } = props;
  const t = useT();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const orbRef = useRef<HTMLButtonElement | null>(null);
  // close() reports back later, in a "close" event. Count the ones we cause, to tell them from
  // a close the browser did on its own.
  const ownCloses = useRef(0);
  const pressedOnVeil = useRef(false);
  const latest = useRef({ open, onMinimize, read });
  latest.current = { open, onMinimize, read };
  const [typed, setTyped] = useState("");

  // Open and close with the prop. showModal() puts the dialog in the top layer, above a drawer.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      delete dialog.dataset.restack;
      dialog.showModal();
      orbRef.current?.focus({ preventScroll: true });
    } else if (!open && dialog.open) {
      ownCloses.current += 1;
      dialog.close();
    }
  }, [open]);

  // On a short screen the captions sit below the fold of the scrolling body: bring new words into view.
  const captionsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (open && (heard !== "" || reply !== "")) captionsRef.current?.scrollIntoView({ block: "nearest" });
  }, [open, heard, reply]);

  // Lift the stage above a dialog that opened after it: closing and reopening moves it to the top.
  const firstStack = useRef(true);
  useEffect(() => {
    if (firstStack.current) {
      firstStack.current = false;
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    const focused = document.activeElement;
    ownCloses.current += 1;
    dialog.dataset.restack = ""; // CSS: do not replay the entrance animation
    dialog.close();
    dialog.showModal();
    if (focused instanceof HTMLElement && dialog.contains(focused)) focused.focus({ preventScroll: true });
    else orbRef.current?.focus({ preventScroll: true });
  }, [stackKey]);

  // Leave the top layer when unmounted while open.
  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog && dialog.open) dialog.close();
    };
  }, []);

  // The aura follows the microphone: one CSS variable per frame, no React re-render.
  const follows = open && read !== null && (state === "awake" || state === "listening_wake");
  useEffect(() => {
    const orb = orbRef.current;
    if (!orb || !follows) return;
    let frame = 0;
    let shown = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const reader = latest.current.read;
      let level = 0;
      try {
        level = reader ? loudness(reader().level) : 0;
      } catch {
        level = 0;
      }
      shown += (level - shown) * (level > shown ? 0.35 : 0.12);
      orb.style.setProperty("--genie-level", shown.toFixed(3));
    };
    const sync = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (!document.hidden && !motionOff()) frame = requestAnimationFrame(tick);
      else orb.style.removeProperty("--genie-level");
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
      orb.style.removeProperty("--genie-level");
    };
  }, [follows]);

  const status: Record<StageState, string> = {
    dormant: t("stage.status.dormant", "Genie is resting"),
    listening_wake: tapToTalk ? t("stage.status.tap", "Tap Genie to speak") : t("stage.status.wake", "Say \u201cHey Genie\u201d"),
    awake: t("stage.status.awake", "Listening\u2026"),
    thinking: t("stage.status.thinking", "Thinking\u2026"),
    speaking: t("stage.status.speaking", "Speaking\u2026"),
    shield: t("stage.status.shield", "Privacy shield \u00b7 microphone paused"),
  };
  const orbAction: Record<StageState, string> = {
    dormant: t("stage.orb.start", "Tap Genie to start"),
    listening_wake: tapToTalk ? t("stage.orb.tap", "Tap Genie to speak") : t("stage.orb.stop", "Tap Genie to stop listening"),
    awake: t("stage.orb.stop", "Tap Genie to stop listening"),
    thinking: t("stage.orb.interrupt", "Tap Genie to interrupt"),
    speaking: t("stage.orb.interrupt", "Tap Genie to interrupt"),
    shield: t("stage.orb.shield", "Nothing is being heard"),
  };

  const shownSteps = steps.slice(-SHOWN_STEPS);
  const earlier = steps.length - shownSteps.length;
  const hasRich = Children.toArray(children).length > 0;
  const hasSide = hasRich || shownSteps.length > 0;

  // The 3D character reads the microphone level itself, once per frame it draws.
  const getLevel = useCallback(() => {
    const reader = latest.current.read;
    try {
      return reader ? loudness(reader().level) : 0;
    } catch {
      return 0;
    }
  }, []);
  const svgGenie = <GenieCharacter state={state} size={220} title="" />;
  let runningStep = "";
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].status === "running") {
      runningStep = steps[i].label;
      break;
    }
  }

  const submitTyped = (event: FormEvent) => {
    event.preventDefault();
    const text = typed.trim();
    if (!text || !onType) return;
    onType(text);
    setTyped("");
  };

  const seconds = (ms: number) =>
    ms < 100
      ? t("stage.steps.instant", "under 0.1 s")
      : t("stage.steps.seconds", "{n} s", { n: (ms / 1000).toFixed(1) });

  const stage = (
    <dialog
      ref={dialogRef}
      className={"genieStage" + (hasSide ? " gs--side" : "")}
      data-state={state}
      data-genie-stage=""
      aria-label={t("stage.title", "Genie voice mode")}
      onCancel={(event) => {
        event.preventDefault(); // Esc minimises; the owner decides when the dialog really closes
        onMinimize();
      }}
      onClose={() => {
        // Closed by the browser (for example Esc pressed twice): tell the owner so state matches.
        if (ownCloses.current > 0) ownCloses.current -= 1;
        else if (latest.current.open) latest.current.onMinimize();
      }}
      onPointerDown={(event) => {
        pressedOnVeil.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // The dialog fills the screen, so its own bare margin is the "backdrop".
        if (event.target === event.currentTarget && pressedOnVeil.current) onMinimize();
        pressedOnVeil.current = false;
      }}
    >
      {open && (
        <div className="gs-frame">
          <div className="gs-top">
            <p className="gs-brand">
              <span className="gs-brandName">Genie</span>
              <span className="gs-chip">{t("stage.mode", "Voice mode")}</span>
            </p>
            <button type="button" className="gs-iconBtn" onClick={onMinimize}
              aria-label={t("stage.minimize.aria", "Minimise voice mode. Genie keeps listening")}
              title={t("stage.minimize", "Minimise")}>
              <Minimize2 size={20} aria-hidden="true" />
            </button>
          </div>

          <div className="gs-body">
            <div className="gs-hero">
              <div className="gs-orbWrap">
                <style href="twiggy-genie-stage-3d" precedence="medium">{STAGE_3D_CSS}</style>
                <button ref={orbRef} type="button" className="gs-orb" onClick={onOrb}
                  aria-label={status[state].replace(/[.\u2026]+$/, "") + ". " + orbAction[state]} title={orbAction[state]}>
                  {canUse3D() ? (
                    <Suspense fallback={<span className="g3d">{svgGenie}</span>}>
                      <Genie3D state={state} size={220} title="" getLevel={follows ? getLevel : null} />
                    </Suspense>
                  ) : svgGenie}
                </button>
                {/* The status line below already announces "Thinking"; the cloud is for the eye. */}
                {state === "thinking" && (
                  <div className="gs-cloud" aria-hidden="true">
                    <span className="gs-cloudTail" />
                    <span className="gs-cloudLine">
                      {t("stage.cloud.thinking", "Thinking")}
                      <span className="gs-cloudDots"><i /><i /><i /></span>
                    </span>
                    {runningStep !== "" && <span className="gs-cloudStep">{runningStep}</span>}
                  </div>
                )}
              </div>
              <p className="gs-status" role="status">{status[state]}</p>
              <p className="gs-hint">{orbAction[state]}</p>
              <VoiceWaves className="gs-waves" read={state === "shield" ? null : read} mode={WAVES[state]} height={112} />
              <div className="gs-captions" aria-live="polite" ref={captionsRef}>
                {/* Your own words are not announced back to you; Genie's reply is. */}
                {heard !== "" && (
                  <p className="gs-heard" aria-live="off">
                    <span className="gs-who">{t("stage.you", "You")}</span>
                    {heard}
                  </p>
                )}
                {reply !== "" && (
                  <p className="gs-reply">
                    <span className="gs-who">{t("stage.genie", "Genie")}</span>
                    <span className="gs-replyText">{reply}</span>
                  </p>
                )}
              </div>
              {note !== undefined && note !== "" && <p className="gs-note" role="status">{note}</p>}
            </div>

            {hasSide && (
              <div className="gs-side">
                {shownSteps.length > 0 && (
                  <section className="gs-steps" aria-label={t("stage.steps.title", "What Genie is doing")}>
                    <h2>{t("stage.steps.title", "What Genie is doing")}</h2>
                    {earlier > 0 && (
                      <p className="gs-earlier">
                        {earlier === 1
                          ? t("stage.steps.earlier_one", "1 earlier step done")
                          : t("stage.steps.earlier", "{n} earlier steps done", { n: earlier })}
                      </p>
                    )}
                    <ol>
                      {shownSteps.map((step) => {
                        const Icon = stepIcon(step.tool);
                        return (
                          <li key={step.id} className={"gs-step gs-step--" + step.status} aria-busy={step.status === "running"}>
                            <span className="gs-stepIcon" aria-hidden="true"><Icon size={15} /></span>
                            <span className="gs-stepText">
                              <span className="gs-stepLabel">{step.label}</span>
                              {step.detail !== undefined && step.detail !== "" && <span className="gs-stepDetail">{step.detail}</span>}
                            </span>
                            <span className="gs-stepEnd">
                              {step.status === "done" && step.ms !== undefined && <span className="gs-stepMs">{seconds(step.ms)}</span>}
                              {step.status === "running" && <span className="gs-spinner" role="img" aria-label={t("stage.steps.running", "In progress")} />}
                              {step.status === "done" && <Check size={16} role="img" aria-label={t("stage.steps.done", "Done")} />}
                              {step.status === "error" && <CircleAlert size={16} role="img" aria-label={t("stage.steps.error", "Did not work")} />}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                )}
                {hasRich && <div className="gs-rich shop">{children}</div>}
              </div>
            )}
          </div>

          <div className="gs-controls">
            {onType && (
              <form className="gs-type" onSubmit={submitTyped}>
                <input type="text" value={typed} onChange={(event) => setTyped(event.target.value)}
                  placeholder={t("stage.type.placeholder", "Or type to Genie\u2026")}
                  aria-label={t("stage.type.aria", "Type a message to Genie")}
                  autoComplete="off" enterKeyHint="send" maxLength={500} />
                <button type="submit" className="gs-send" disabled={typed.trim() === ""}
                  aria-label={t("stage.type.send", "Send to Genie")}>
                  <SendHorizontal size={18} aria-hidden="true" />
                </button>
              </form>
            )}
            <div className="gs-buttons">
              <button type="button" className="gs-ctl" aria-pressed={muted} onClick={onMute}
                aria-label={t("stage.mute.aria", "Mute Genie\u2019s voice")}>
                <span className="gs-ctlIcon">{muted ? <VolumeX size={21} aria-hidden="true" /> : <Volume2 size={21} aria-hidden="true" />}</span>
                <span className="gs-ctlLabel">{muted ? t("stage.muted", "Muted") : t("stage.mute", "Mute")}</span>
              </button>
              <button type="button" className="gs-ctl" onClick={onLang}
                aria-label={t("stage.lang.aria", "Listening language: {lang}. Change language", { lang: langLabel })}>
                <span className="gs-ctlIcon gs-ctlIcon--text">
                  <Languages size={15} aria-hidden="true" />
                  <span>{langLabel}</span>
                </span>
                <span className="gs-ctlLabel">{t("stage.lang", "Language")}</span>
              </button>
              <button type="button" className="gs-ctl" aria-pressed={focusOn} onClick={onFocus}
                aria-label={t("stage.focus.aria", "Voice focus: ignore quieter, far-away voices")}
                title={t("stage.focus.hint", "Voice focus follows the loudest, closest voice and ignores quieter ones. It works on loudness; it does not recognise who is speaking.")}>
                <span className="gs-ctlIcon"><AudioLines size={21} aria-hidden="true" /></span>
                <span className="gs-ctlLabel">{t("stage.focus", "Voice focus")}</span>
              </button>
              <button type="button" className="gs-ctl" onClick={onMinimize}
                aria-label={t("stage.minimize.aria", "Minimise voice mode. Genie keeps listening")}>
                <span className="gs-ctlIcon"><Minimize2 size={21} aria-hidden="true" /></span>
                <span className="gs-ctlLabel">{t("stage.minimize", "Minimise")}</span>
              </button>
              <button type="button" className="gs-ctl gs-ctl--stop" onClick={onStop}
                aria-label={t("stage.stop.aria", "Turn the voice assistant off")}>
                <span className="gs-ctlIcon"><Power size={21} aria-hidden="true" /></span>
                <span className="gs-ctlLabel">{t("stage.stop", "Turn off")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
  return createPortal(stage, document.body);
}

export default GenieStage;
