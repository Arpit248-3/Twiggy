// Genie, drawn: a friendly turbaned djinn whose smoke tail rises out of a small oil lamp.
// An original SVG for this app. Each state has its own body colour (the same family as the 3D
// character in Genie3D.tsx); gold, ink and the face tint come from the active theme's CSS
// variables. All movement is CSS (no canvas, no timers), so it follows the page's motion switch.
//
// Props in, picture out: it knows nothing about the shop or the voice agent.
//   state  what Genie is doing (see the looks below)
//   level  0..1, drives the aura ring (awake) and the mouth (speaking). Left out, the mouth uses a
//          built-in talking loop, and the ring follows an inherited `--genie-level` CSS variable
//          if a parent sets one (GenieStage does, once per frame, without re-rendering React).
//   size   width and height in px. Under 80 px it switches to a close-up (the head, or the lamp
//          when dormant) so it still reads as the 36 to 58 px orb icon.
//   title  accessible name. Pass "" when a parent button already names it (it is then hidden
//          from assistive tech).
//
// Looks: dormant = asleep inside the lamp, grey-violet; listening_wake = peeking over the rim,
// indigo; awake = fully out, teal, ring reacting to the voice; thinking = amber, eyes up, orbiting
// dots and sparkles; speaking = coral, mouth moving, gentle bob; shield = grey, eyes shut, padlock,
// red aura (microphone paused).
import { useId, type CSSProperties } from "react";
import { useT } from "./i18n";

export type GenieCharacterState = "dormant" | "listening_wake" | "awake" | "thinking" | "speaking" | "shield";

export interface GenieCharacterProps {
  state: GenieCharacterState;
  level?: number;
  size?: number;
  title?: string;
}

const DEFAULT_TITLE: Record<GenieCharacterState, string> = {
  dormant: "Genie, asleep in the lamp",
  listening_wake: "Genie, waiting to hear its name",
  awake: "Genie, listening",
  thinking: "Genie, thinking",
  speaking: "Genie, speaking",
  shield: "Genie, microphone paused",
};

const COMPACT_BELOW = 80;
const STAR = "M0-6 1.6-1.6 6 0 1.6 1.6 0 6-1.6 1.6-6 0-1.6-1.6Z";
// Everything above the lamp's front lip: Genie is clipped to it, so he rises out of the lamp.
const ABOVE_LAMP = "M-40-40H240V197H147C132 205 68 205 53 197H-40Z";

const CSS = `
.gc{--gc-body:var(--brand,#ff733d);--gc-gold:var(--gold,#ffbd60);--gc-hot:var(--hot,var(--gold,#ffbd60));
  --gc-ink:var(--ink,#fff5e6);--gc-aura:var(--gc-body);
  --gc-face:color-mix(in srgb,var(--gc-body) 18%,#fff1e2);--gc-dark:color-mix(in srgb,var(--gc-body) 24%,#1d1020);
  --gc-level:var(--lv,var(--genie-level,0));
  display:block;flex:none;overflow:hidden;transition:filter .5s,opacity .5s}
.gc *{transform-box:fill-box;transform-origin:center}
.gc-rise{transform-box:view-box;transform-origin:100px 200px;transition:transform .75s cubic-bezier(.3,1.35,.5,1),opacity .35s}
.gc-orbit{transform-box:view-box;transform-origin:100px 72px}
.gc-body{fill:var(--gc-body)}
.gc-face{fill:var(--gc-face)}
.gc-dark{fill:var(--gc-dark)}
.gc-line{fill:none;stroke:var(--gc-dark);stroke-linecap:round;stroke-linejoin:round}
.gc-goldline{fill:none;stroke:var(--gc-gold);stroke-linecap:round}
.gc-hotfill{fill:var(--gc-hot)}
.gc-inkfill{fill:var(--gc-ink)}
.gc-inkline{fill:none;stroke:var(--gc-ink);stroke-linecap:round;stroke-linejoin:round}
.gc-wisp{fill:none;stroke:var(--gc-body);stroke-linecap:round;opacity:.5}
.gc-arm{fill:none;stroke:color-mix(in srgb,var(--gc-body) 82%,#fff);stroke-linecap:round}
.gc-armEdge{fill:none;stroke:color-mix(in srgb,var(--gc-body) 70%,#1d1020);stroke-linecap:round}
.gc-ring{fill:none;stroke:var(--gc-aura)}
.gc-lock rect,.gc-lock circle.gc-lockBody{fill:#d9534f}
.gc-lock path{fill:none;stroke:#d9534f;stroke-linecap:round}

/* which parts each state shows */
.gc-eyesShut,.gc-mouthOpen,.gc-mouthFlat,.gc-orbit,.gc-lock,.gc-lid,.gc-sleepFace,.gc-zz,.gc-sparkles{opacity:0;transition:opacity .3s}
.gc-eyesOpen,.gc-smile,.gc-lamp{transition:opacity .3s}
.gc-aura{transition:opacity .3s,transform .75s cubic-bezier(.3,1.35,.5,1)}
.gc--dormant .gc-rise{transform:scale(.12);opacity:0}
.gc--dormant .gc-aura{opacity:0}
.gc--dormant :is(.gc-lid,.gc-sleepFace,.gc-zz){opacity:1}
.gc--dormant{filter:saturate(.6) brightness(.92);opacity:.86}
.gc--listening_wake:not(.gc--compact) .gc-rise{transform:translateY(84px)}
.gc--listening_wake .gc-aura{opacity:.6}
.gc--listening_wake:not(.gc--compact) .gc-aura{transform:translateY(64px) scale(.74)}
.gc--thinking :is(.gc-orbit,.gc-sparkles){opacity:1}
.gc--thinking .gc-look{transform:translate(1.4px,-2.6px)}
.gc--thinking .gc-brows{transform:translateY(-2px)}
.gc--thinking{--gc-aura:var(--gc-gold)}
/* one colour theme per state, the same family as the 3D character (Genie3D.tsx) */
.gc--dormant{--gc-body:#6f6a92;--gc-aura:#9a90d6}
.gc--listening_wake{--gc-body:#4253dc;--gc-aura:#8c9bff}
.gc--awake{--gc-body:#06a59f;--gc-aura:#66f2e6}
.gc--thinking{--gc-body:#f0a202;--gc-aura:#ffd76a}
.gc--speaking{--gc-body:#ee3f70;--gc-aura:#ff9d7c}
.gc--shield{--gc-body:#82848e}
.gc-body,.gc-face,.gc-dark,.gc-arm,.gc-armEdge{transition:fill .4s,stroke .4s}
.gc--dormant .gc-eyesOpen{opacity:0}
.gc--dormant .gc-eyesShut{opacity:1}
.gc--awake .gc-sparkles{opacity:.7}
.gc--speaking .gc-smile{opacity:0}
.gc--speaking .gc-mouthOpen{opacity:1;transform:scaleY(calc(.22 + var(--gc-level) * .9))}
.gc--shield{--gc-aura:#d9534f}
.gc--shield :is(.gc-eyesOpen,.gc-smile){opacity:0}
.gc--shield :is(.gc-eyesShut,.gc-mouthFlat,.gc-lock){opacity:1}
.gc-look,.gc-brows{transition:transform .35s}
.gc-ring1{opacity:.55;transform:scale(calc(1 + var(--gc-level) * .16))}
.gc-ring2{opacity:calc(.12 + var(--gc-level) * .4);transform:scale(calc(1 + var(--gc-level) * .3))}
.gc-glow{opacity:calc(.55 + var(--gc-level) * .45)}

/* close-up for the orb icon */
.gc--compact :is(.gc-aura,.gc-lamp,.gc-wisp){display:none}
.gc--compact.gc--dormant .gc-lamp{display:inline}
.gc--compact .gc-rise{transition:opacity .3s}

/* movement */
.gc-eyesOpen{animation:gcBlink 5.2s infinite}
.gc--awake .gc-bob{animation:gcFloat 4.2s ease-in-out infinite}
.gc--thinking .gc-bob{animation:gcFloat 5.6s ease-in-out infinite}
.gc--speaking .gc-bob{animation:gcFloat 1.7s ease-in-out infinite}
.gc--listening_wake .gc-bob{animation:gcPeek 3.4s ease-in-out infinite}
.gc--listening_wake .gc-look{animation:gcGlance 6.8s ease-in-out infinite}
.gc--listening_wake .gc-ring1{animation:gcPulse 2.8s ease-in-out infinite}
.gc--speaking .gc-ring2,.gc--thinking .gc-ring2{animation:gcPulse 1.9s ease-in-out infinite}
.gc--thinking .gc-orbit{animation:gcSpin 2.6s linear infinite}
.gc--auto.gc--speaking .gc-mouthOpen{animation:gcTalk 1.9s ease-in-out infinite}
.gc--compact.gc--speaking .gc-mouthOpen{transform:scale(1.5,calc(.3 + var(--gc-level) * 1.1))}
.gc--compact.gc--auto.gc--speaking .gc-mouthOpen{animation-name:gcTalkBig}
.gc-spark{animation:gcTwinkle 2.2s ease-in-out infinite}
.gc-spark2{animation-delay:-.7s}
.gc-spark3{animation-delay:-1.4s}
.gc--dormant .gc-lampBody{animation:gcBreathe 4.6s ease-in-out infinite}
.gc--dormant .gc-zz{animation:gcZz 4.6s ease-in-out infinite}
.gc--dormant .gc-zz2{animation-delay:-2.3s}
.gc-wisp{animation:gcWisp 3.6s ease-in-out infinite}
@keyframes gcBlink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.08)}}
@keyframes gcFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-4.5px)}}
@keyframes gcPeek{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes gcGlance{0%,40%,100%{transform:translateX(0)}50%,62%{transform:translateX(-2.2px)}74%,88%{transform:translateX(2.2px)}}
@keyframes gcPulse{0%,100%{opacity:.35;transform:scale(1)}50%{opacity:.75;transform:scale(1.07)}}
@keyframes gcSpin{to{transform:rotate(360deg)}}
@keyframes gcTalk{0%,100%{transform:scaleY(.15)}7%{transform:scaleY(1.05)}14%{transform:scaleY(.35)}21%{transform:scaleY(.9)}
  29%{transform:scaleY(.12)}37%{transform:scaleY(.12)}45%{transform:scaleY(.95)}52%{transform:scaleY(.4)}60%{transform:scaleY(1.1)}
  68%{transform:scaleY(.3)}75%{transform:scaleY(.75)}83%{transform:scaleY(.12)}91%{transform:scaleY(.9)}}
@keyframes gcTalkBig{0%,100%{transform:scale(1.5,.2)}7%{transform:scale(1.5,1.4)}14%{transform:scale(1.5,.5)}21%{transform:scale(1.5,1.2)}
  29%{transform:scale(1.5,.18)}37%{transform:scale(1.5,.18)}45%{transform:scale(1.5,1.3)}52%{transform:scale(1.5,.55)}60%{transform:scale(1.5,1.45)}
  68%{transform:scale(1.5,.4)}75%{transform:scale(1.5,1)}83%{transform:scale(1.5,.18)}91%{transform:scale(1.5,1.2)}}
@keyframes gcTwinkle{0%,100%{opacity:.15;transform:scale(.55)}50%{opacity:1;transform:scale(1)}}
@keyframes gcBreathe{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}
@keyframes gcZz{0%{opacity:0;transform:translate(-4px,6px) scale(.7)}35%{opacity:.9}100%{opacity:0;transform:translate(6px,-12px) scale(1.05)}}
@keyframes gcWisp{0%,100%{transform:translateX(0)}50%{transform:translateX(2.5px)}}
html[data-motion="off"] .gc,html[data-motion="off"] .gc *{animation:none!important;transition:none!important}
html[data-motion="off"] .gc--auto.gc--speaking .gc-mouthOpen{transform:scaleY(.65)}
html[data-motion="off"] .gc--dormant .gc-zz{opacity:.8}
@media (prefers-reduced-motion:reduce){
  .gc,.gc *{animation:none!important;transition:none!important}
  .gc--auto.gc--speaking .gc-mouthOpen{transform:scaleY(.65)}
  .gc--dormant .gc-zz{opacity:.8}
}
`;

function viewBoxFor(compact: boolean, state: GenieCharacterState): string {
  if (!compact) return "-20 0 240 240";
  return state === "dormant" ? "18 116 154 154" : "44 6 112 112";
}

export function GenieCharacter({ state, level, size = 160, title }: GenieCharacterProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const compact = size < COMPACT_BELOW;
  const auto = level === undefined;
  const style = auto
    ? undefined
    : ({ "--lv": Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0)) } as CSSProperties);
  const t = useT();
  const label = title ?? t("stage.char." + state, DEFAULT_TITLE[state]);
  const named = label !== "" ? ({ role: "img", "aria-label": label } as const) : ({ "aria-hidden": true } as const);
  const body = `url(#${uid}b)`;
  const gold = `url(#${uid}g)`;

  return (
    <>
      <style href="twiggy-genie-character" precedence="medium">{CSS}</style>
      <svg
        {...named}
        className={"gc gc--" + state + (compact ? " gc--compact" : "") + (auto ? " gc--auto" : "")}
        data-genie-state={state}
        viewBox={viewBoxFor(compact, state)}
        width={size}
        height={size}
        style={style}
        focusable="false"
      >
        <defs>
          <linearGradient id={uid + "b"} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "color-mix(in srgb,var(--gc-body) 78%,#fff)" }} />
            <stop offset=".45" style={{ stopColor: "var(--gc-body)" }} />
            <stop offset="1" style={{ stopColor: "var(--gc-body)", stopOpacity: 0.5 }} />
          </linearGradient>
          <linearGradient id={uid + "g"} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "color-mix(in srgb,var(--gc-gold) 72%,#fff)" }} />
            <stop offset="1" style={{ stopColor: "color-mix(in srgb,var(--gc-gold) 86%,#1d1020)" }} />
          </linearGradient>
          <radialGradient id={uid + "a"}>
            <stop offset="0" style={{ stopColor: "var(--gc-aura)", stopOpacity: 0.42 }} />
            <stop offset=".6" style={{ stopColor: "var(--gc-aura)", stopOpacity: 0.14 }} />
            <stop offset="1" style={{ stopColor: "var(--gc-aura)", stopOpacity: 0 }} />
          </radialGradient>
          <clipPath id={uid + "c"}>
            <path d={ABOVE_LAMP} />
          </clipPath>
        </defs>

        {/* aura: glow plus two rings that swell with the voice */}
        <g className="gc-aura">
          <circle className="gc-glow" cx="100" cy="84" r="82" fill={`url(#${uid}a)`} />
          <circle className="gc-ring gc-ring1" cx="100" cy="84" r="62" strokeWidth="2.5" />
          <circle className="gc-ring gc-ring2" cx="100" cy="84" r="70" strokeWidth="1.5" />
        </g>

        {/* lamp, back: the dark inside of the bowl */}
        <g className="gc-lamp">
          <ellipse className="gc-dark" cx="100" cy="197" rx="47" ry="7" />
        </g>

        <g clipPath={compact ? undefined : `url(#${uid}c)`}>
          <g className="gc-rise">
            <g className="gc-bob">
              {/* smoke tail and torso, one shape */}
              <path
                fill={body}
                d="M68 122C66 106 82 100 100 100C118 100 134 106 132 122C131 140 120 150 111 160C102 170 113 178 108 187C106 194 102 200 100 210C97 200 90 191 91 180C92 168 80 156 73 144C69 137 68 130 68 122Z"
              />
              <path className="gc-wisp" strokeWidth="3" d="M84 168C76 170 74 179 80 184" />
              <path className="gc-wisp" strokeWidth="2.6" d="M119 172C127 174 127 183 121 187" />
              {/* crossed arms */}
              <path className="gc-armEdge" strokeWidth="13.5" d="M72 114C74 128 96 132 113 126" />
              <path className="gc-arm" strokeWidth="11" d="M72 114C74 128 96 132 113 126" />
              <circle className="gc-face" cx="114" cy="126" r="6" />
              <path className="gc-armEdge" strokeWidth="13.5" d="M128 114C126 128 104 132 87 126" />
              <path className="gc-arm" strokeWidth="11" d="M128 114C126 128 104 132 87 126" />
              <circle className="gc-face" cx="86" cy="126" r="6" />
              {/* necklace */}
              <path className="gc-goldline" strokeWidth="4.5" d="M80 103C88 112 112 112 120 103" />
              <circle className="gc-hotfill" cx="100" cy="111" r="3.6" />

              {/* head */}
              <path className="gc-face" d="M76 64C67 59 62 57 60 55C60 68 64 78 75 83Z" />
              <path className="gc-face" d="M124 64C133 59 138 57 140 55C140 68 136 78 125 83Z" />
              <circle className="gc-goldline" cx="66" cy="85" r="3.3" strokeWidth="2" />
              <circle className="gc-goldline" cx="134" cy="85" r="3.3" strokeWidth="2" />
              <ellipse className="gc-face" cx="100" cy="72" rx="27" ry="28" />
              <path className="gc-dark" d="M93 96C95 102 99 108 100 114C101 108 105 102 107 96C103 99 97 99 93 96Z" />
              <ellipse className="gc-hotfill" cx="80" cy="84" rx="5" ry="3.4" opacity=".3" />
              <ellipse className="gc-hotfill" cx="120" cy="84" rx="5" ry="3.4" opacity=".3" />

              {/* turban, plume and jewel */}
              <path className="gc-body" d="M100 40C94 28 98 12 110 6C112 18 110 30 104 40Z" />
              <path fill={gold} d="M71 60C66 34 84 22 100 22C116 22 134 34 129 60C118 50 82 50 71 60Z" />
              <path className="gc-line" strokeWidth="1.8" opacity=".38" d="M74 50C88 38 112 36 127 48M80 36C94 30 112 30 122 38" />
              <circle className="gc-hotfill" cx="100" cy="47" r="6.5" stroke="var(--gc-face)" strokeWidth="1.8" />
              <circle cx="98" cy="45" r="2" fill="#fff" opacity=".85" />

              {/* face */}
              <g className="gc-brows">
                <path className="gc-line" strokeWidth="2.2" d="M83 64q5.5-3.5 11-1M106 63q5.500-2.500 11 1" />
              </g>
              <g className="gc-look">
                <g className="gc-eyesOpen">
                  <ellipse className="gc-dark" cx="89" cy="74" rx="4.4" ry="5.6" />
                  <ellipse className="gc-dark" cx="111" cy="74" rx="4.4" ry="5.6" />
                  <circle cx="90.5" cy="72" r="1.6" fill="#fff" />
                  <circle cx="112.5" cy="72" r="1.6" fill="#fff" />
                </g>
              </g>
              <path className="gc-line gc-eyesShut" strokeWidth="2.4" d="M84 75q5 4.500 10 0M106 75q5 4.500 10 0" />
              <path className="gc-line" strokeWidth="1.6" opacity=".5" d="M98 80q2 2.500 4 0" />
              <path className="gc-line gc-smile" strokeWidth="2.4" d="M91 87Q100 95 109 87" />
              <ellipse className="gc-dark gc-mouthOpen" cx="100" cy="89.500" rx="6.5" ry="5.5" />
              <path className="gc-line gc-mouthFlat" strokeWidth="2.4" d="M93 89.500h14" />
            </g>
          </g>
        </g>

        {/* thinking: three dots orbit the head, sparkles twinkle */}
        <g className="gc-orbit">
          <circle cx="150" cy="72" r="4.2" fill="var(--gc-gold)" />
          <circle className="gc-hotfill" cx="75" cy="115.300" r="3.2" />
          <circle className="gc-inkfill" cx="75" cy="28.700" r="2.8" opacity=".8" />
        </g>
        <g className="gc-sparkles" fill="var(--gc-gold)">
          <g transform="translate(58 30)"><path className="gc-spark" d={STAR} /></g>
          <g transform="translate(146 40) scale(.7)"><path className="gc-spark gc-spark2" d={STAR} /></g>
          <g transform="translate(142 104) scale(.55)"><path className="gc-spark gc-spark3" d={STAR} /></g>
        </g>

        {/* privacy shield: padlock */}
        <g className="gc-lock">
          <path strokeWidth="3.4" d="M127 93v-5a6 6 0 0 1 12 0v5" />
          <rect x="122" y="92" width="22" height="17" rx="4.5" stroke="var(--gc-face)" strokeWidth="1.6" />
          <circle cx="133" cy="100.500" r="2.3" fill="#fff" />
        </g>

        {/* lamp, front */}
        <g className="gc-lamp">
          <g className="gc-lampBody">
            <path fill={gold} d="M56 202C40 200 28 192 19 178C21 175 26 175 28 178C36 188 48 192 62 194Z" />
            <path className="gc-goldline" strokeWidth="5" d="M144 201C162 201 171 190 166 180C163 173 153 174 151 182" />
            <path fill={gold} d="M90 224 85 235H115L110 224Z" />
            <ellipse fill={gold} cx="100" cy="235.500" rx="23" ry="4" />
            <path fill={gold} d="M53 197C53 217 78 227 100 227C122 227 147 217 147 197C132 205 68 205 53 197Z" />
            <path d="M63 207C70 216 84 221 97 222" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".32" />
            <g className="gc-lid">
              <path fill={gold} d="M55 198C62 175 138 175 145 198C130 206 70 206 55 198Z" />
              <circle fill={gold} cx="100" cy="177" r="5" />
              <path className="gc-line" strokeWidth="1.6" opacity=".3" d="M58 199C72 206 128 206 142 199" />
            </g>
            <g className="gc-sleepFace">
              <path className="gc-line" strokeWidth="2.2" d="M81 211q5 4 10 0M109 211q5 4 10 0M96 218q4 2.500 8 0" />
            </g>
          </g>
          <path className="gc-inkline gc-zz" strokeWidth="2.6" d="M146 158h9l-9 10h9" />
          <path className="gc-inkline gc-zz gc-zz2" strokeWidth="2.2" d="M160 138h7l-7 8h7" />
        </g>
      </svg>
    </>
  );
}

export default GenieCharacter;
