import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import {
  ArrowDownRight,
  MapPin,
  Mic,
  Mouse,
  Pause,
  Play,
  Sparkles,
} from "lucide-react";
import { ThemeControl, angleURL, styles, type Theme } from "./themes";
import { ThemedSelect } from "./ThemedSelect";
import { LanguageSwitch } from "./LanguageSwitch";
import { useT } from "./i18n";
import { ThemeAmbience, VoiceEqualizer } from "./ThemeAccents";
import { useVoiceGenie } from "./useVoiceGenie";
export const art = (asset: string) => "/assets/feast/" + asset + ".webp";
const limit = (n: number) => Math.max(0, Math.min(1, n));

function Logo() {
  return (
    <svg
      className="logo"
      width="44"
      height="44"
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <g fill="currentColor">
        <path d="M2 26q0-2 2-2h36q2 0 1.5 2C39 37 32 42 22 42S5 37 2 26Z" />
        <path d="M22 1q2 12 12 13-10 2-12 11-2-9-12-11Q20 13 22 1M38 1q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7M5 11q1 4 5 5-4 1-5 5-1-4-5-5 4-1 5-5" />
      </g>
      <path
        d="M15 30q6.5 8.5 14 0"
        fill="none"
        stroke="#211021"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function Header({
  city,
  cities,
  choose,
  about,
  paused,
  toggle,
  theme,
  chooseTheme,
}: {
  theme: Theme;
  chooseTheme: (t: Theme) => void;
  city: string;
  cities: string[];
  choose: (s: string) => void;
  about: () => void;
  paused: boolean;
  toggle: () => void;
}) {
  const t = useT();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const update = () =>
      setMenu(
        (document.getElementById("explore")?.getBoundingClientRect().top ??
          Infinity) <
          innerHeight * 0.43,
      );
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <header>
      <div className="shell bar">
        <a href="#top" className="brand" aria-label={t("nav.home_aria", "Twiggy Genie home")}>
          <Logo />
          <span>
            Twiggy <i>Genie</i>
          </span>
        </a>
        <nav aria-label={t("nav.main_aria", "Main")}>
          <a href="#top" aria-current={!menu ? "location" : undefined}>
            {t("nav.home", "Home")}
          </a>
          <a href="#explore" aria-current={menu ? "location" : undefined}>
            {t("nav.explore", "Explore")}
          </a>
          <button onClick={about}>{t("nav.how", "How it works")}</button>
        </nav>
        <div className="tools">
          <LanguageSwitch compact />
          <ThemeControl theme={theme} chooseTheme={chooseTheme} />
          <div className="city">
            <ThemedSelect
              label={t("nav.city", "City")}
              value={city}
              options={cities.map((c) => ({ value: c, label: c, icon: <MapPin size={14} /> }))}
              onChange={choose}
              icon={<MapPin size={16} strokeWidth={2.3} />}
              align="right"
            />
          </div>
          <button
            className="round"
            onClick={toggle}
            aria-label={paused ? t("motion.enable", "Enable motion") : t("motion.pause", "Pause motion")}
            title={paused ? t("motion.enable", "Enable motion") : t("motion.pause", "Pause motion")}
          >
            {paused ? (
              <Play fill="currentColor" size={16} />
            ) : (
              <Pause size={16} fill="currentColor" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
export function Starburst({ styleName = "" }: { styleName?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 40"
      className={"glint " + styleName}
    >
      <path
        d="M20 0C22 14 26 18 40 20C26 22 22 26 20 40C18 26 14 22 0 20C14 18 18 14 20 0Z"
        fill="currentColor"
      />
    </svg>
  );
}
export function Hero({
  theme,
  paused,
  about,
  onAskGenie,
}: {
  theme: Theme;
  paused: boolean;
  about: () => void;
  onAskGenie: (prompt: string) => void;
}) {
  const t = useT();
  const identity = styles[theme];
  const [heroDraft, setHeroDraft] = useState("");
  const heroVoice = useVoiceGenie({
    lang: "auto",
    onTranscript: (text) => setHeroDraft(text),
  });
  function submitHero(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (heroVoice.listening) heroVoice.stopListening();
    const prompt = heroDraft.trim();
    heroVoice.clearVoiceState();
    onAskGenie(prompt);
  }
  const scene = useRef<HTMLElement>(null);
  const poster = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const route = useRef<SVGPathElement>(null);
  const courier = useRef<SVGGElement>(null);
  useEffect(() => {
    const lastFrame = theme === "ember" ? 48 : 24;
    const wrap = scene.current!,
      view = canvas.current!,
      road = route.current!,
      scooter = courier.current!;
    const ctx = view.getContext("2d");
    const total = road.getTotalLength();
    const small = matchMedia("(max-width: 720px)").matches;
    const lite = (
      navigator as Navigator & { connection?: { saveData: boolean } }
    ).connection?.saveData;
    const gap = lite ? 8 : small ? 2 : 1;
    let active = true,
      started = false,
      raf = 0,
      latest = 0,
      target = 0,
      shown = -1;
    const loaded = new Map<number, HTMLImageElement>();
    // The permanent first frame doubles as an offline or reduced-motion poster.
    function paint() {
      raf = 0;
      if (!active) return;
      latest += (target - latest) * 0.22;
      if (Math.abs(target - latest) < 0.001) latest = target;
      wrap.style.setProperty("--travel", String(latest));
      const pos = road.getPointAtLength(total * (0.13 + latest * 0.76));
      const next = road.getPointAtLength(total * (0.13 + latest * 0.76) + 1);
      scooter.setAttribute(
        "transform",
        `translate(${pos.x} ${pos.y}) rotate(${(Math.atan2(next.y - pos.y, next.x - pos.x) * 180) / Math.PI})`,
      );
      const want = latest * lastFrame;
      let index = 0;
      loaded.forEach((_, ix) => {
        if (Math.abs(ix - want) < Math.abs(index - want)) index = ix;
      });
      if (ctx && shown !== index) {
        shown = index;
        view.dataset.frame = String(index);
        ctx.clearRect(0, 0, view.width, view.height);
        if (index)
          ctx.drawImage(loaded.get(index)!, 0, 0, view.width, view.height);
        view.style.opacity = index ? "1" : "0";
        if (poster.current) poster.current.style.opacity = index ? "0" : "1";
      }
      if (latest !== target) queue();
    }
    function queue() {
      if (!raf && active) raf = requestAnimationFrame(paint);
    }
    // Three concurrent fetches. Widely spaced angles arrive first on slow connections.
    async function load() {
      if (started || paused || !ctx) return;
      started = true;
      const todo: number[] = [];
      for (let step = 8; step >= gap; step /= 2) {
        for (let i = step; i <= lastFrame; i += step)
          if (!todo.includes(i)) todo.push(i);
      }
      async function worker() {
        while (active && todo.length) {
          const ix = todo.shift()!;
          const im = new Image();
          im.decoding = "async";
          im.src = angleURL(theme, ix);
          try {
            await im.decode();
          } catch {
            continue;
          }
          if (!active) return;
          loaded.set(ix, im);
          queue();
        }
      }
      await Promise.all([worker(), worker(), worker()]);
    }
    function measure() {
      const r = wrap.getBoundingClientRect();
      const position = paused
        ? 0
        : limit(
            (document.querySelector("header")!.offsetHeight - r.top) /
              (r.height * 0.51),
          );
      if (position === target && shown !== -1) return;
      target = position;
      if (target > 0 && target < 1) void load();
      queue();
    }
    measure();
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !lite) void load();
    });
    if (!paused) observer.observe(wrap);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      loaded.clear();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [paused, theme]);
  function parallax(e: MouseEvent<HTMLDivElement>) {
    if (paused || !matchMedia("(hover: hover)").matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty(
      "--mx",
      ((e.clientX - r.left) / r.width - 0.5) * 20 + "px",
    );
    e.currentTarget.style.setProperty(
      "--my",
      ((e.clientY - r.top) / r.height - 0.5) * 18 + "px",
    );
  }
  return (
    <section className="scene" aria-label={t("hero.scene_aria", "Discover Twiggy Genie")} ref={scene}>
      <div
        className="stage"
        onMouseMove={parallax}
        onMouseLeave={(e) => {
          e.currentTarget.style.removeProperty("--mx");
          e.currentTarget.style.removeProperty("--my");
        }}
      >
        <ThemeAmbience theme={theme} />
        <div className="shell hero">
          <div className="intro">
            <div className="eyebrow">
              <Starburst /> {t("theme." + theme + ".kicker", identity.kicker)}
            </div>
            <h1>
              {t("theme." + theme + ".first", identity.first)}
              <br />
              <em>
                {t("theme." + theme + ".last", identity.last)}
                <span>.</span>
              </em>
              <svg
                aria-hidden="true"
                className="underline"
                viewBox="0 0 300 28"
                fill="none"
              >
                <path
                  d="M3 24Q115 -4 293 11Q151 3 54 23"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </svg>
            </h1>
            <p>{t("theme." + theme + ".tag", identity.tag)}</p>
            <form className="heroAsk" onSubmit={submitHero}>
              <div className="heroAskBar">
                <input
                  type="text"
                  maxLength={300}
                  value={heroDraft}
                  onChange={(e) => {
                    setHeroDraft(e.target.value);
                    heroVoice.syncTranscriptCheck(e.target.value);
                  }}
                  placeholder={t("hero.ask_placeholder", "Ask Genie for meals, budget, diet or deadline…")}
                  aria-label={t("hero.ask_aria", "Hero Ask Genie prompt")}
                />
                <button
                  type="button"
                  className={heroVoice.listening ? "heroMic listening" : "heroMic"}
                  aria-label={heroVoice.listening ? t("hero.mic_stop_aria", "Stop voice prompt") : t("hero.mic_aria", "Voice prompt")}
                  aria-pressed={heroVoice.listening}
                  onClick={heroVoice.listening ? heroVoice.stopListening : heroVoice.startListening}
                  title={heroVoice.listening ? t("hero.mic_stop_title", "Stop recording") : t("hero.mic_title", "Speak to Genie")}
                >
                  {heroVoice.listening ? <VoiceEqualizer active /> : <Mic size={18} />}
                </button>
                <button type="submit" className="heroSubmit">
                  <Sparkles size={17} /> {t("genie.ask", "Ask Genie")}
                </button>
              </div>
              {heroVoice.listening && (
                <small className="heroAskNote" role="status">
                  {t("hero.listening", "Listening… speak your meal request")}
                </small>
              )}
              {!heroVoice.listening && (heroVoice.safetyWarning || heroVoice.voiceNote) && (
                <small className="heroAskNote" role="status">
                  {heroVoice.safetyWarning || heroVoice.voiceNote}
                </small>
              )}
            </form>
            <div className="heroActions">
              <a href="#explore" className="cta secondary">
                {t("hero.explore_menus", "Explore menus")} <ArrowDownRight size={21} strokeWidth={2.5} />
              </a>
              <button className="how" onClick={about}>
                {t("nav.how", "How it works")}
              </button>
            </div>
          </div>
          <div className="diorama" aria-hidden="true">
            <div className="aura" />
            {theme === "candy" && (
              <div className="sprinkles">
                {Array.from({ length: 26 }, (_, i) => (
                  <b
                    key={i}
                    style={{
                      top:
                        50 +
                        Math.sin(i * 0.242 * 1.005) * (i % 2 ? 40 : 45) +
                        "%",
                      left:
                        50 +
                        Math.cos(i * 0.242 * 1.005) * (i % 2 ? 43 : 39) +
                        "%",
                      rotate: i * 41 + "deg",
                      animationDelay: i * -0.28 + "s",
                    }}
                  />
                ))}
              </div>
            )}
            {theme === "garden" && (
              <svg
                className="ivy"
                viewBox="0 0 500 500"
                fill="none"
                stroke="currentColor"
              >
                {[0, 120, 240].map((turn) => (
                  <g key={turn} transform={"rotate(" + turn + " 250 250)"}>
                    <path d="M41 342 Q-11 157 145 62" strokeWidth="1.5" />
                    {Array.from({ length: 9 }, (_, i) => (
                      <path
                        key={i}
                        transform={
                          "rotate(" +
                          (-22 + i * 7.9) +
                          " 250 250) translate(25 245) scale(.7)"
                        }
                        d="M0 0Q-42 -6 -27 -51Q-5 -39 0 0ZM0 0Q34 -25 40 -8Q12 7 0 0Z"
                        fill="currentColor"
                      />
                    ))}
                  </g>
                ))}
              </svg>
            )}
            {theme === "wok" && (
              <div className="speedlines">
                {Array.from({ length: 7 }, (_, i) => (
                  <i key={i} />
                ))}
              </div>
            )}
            {theme === "dosa" && (
              <svg
                className="mandala"
                viewBox="0 0 500 500"
                fill="none"
                stroke="currentColor"
              >
                {Array.from({ length: 32 }, (_, i) => (
                  <g key={i} transform={"rotate(" + i * 11.25 + " 250 250)"}>
                    <path d="M250 105Q209 50 250 12Q291 50 250 105Z M250 81Q226 51 250 25Q274 51 250 81Z" />
                    <circle cx="250" cy="38" r="4" />
                    <circle cx="250" cy="6" r="1.8" fill="currentColor" />
                  </g>
                ))}
              </svg>
            )}
            <div className="orbit ring1" />
            <div className="orbit ring2" />
            <div className="sparks">
              {Array.from({ length: 32 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    left: ((i * 37) % 101) + "%",
                    top: ((i * 17) % 97) + "%",
                    animationDelay: -(i * 0.58) + "s",
                  }}
                />
              ))}
            </div>
            <div className="bowl">
              <img
                ref={poster}
                width="1120"
                height="1120"
                src={angleURL(theme, 0)}
                alt=""
                fetchPriority="high"
              />
              <canvas width="740" height="740" ref={canvas} />
            </div>
            <div className="prop pepper">
              <img src={art(theme === "garden" ? "mint" : "chilli")} alt="" />
            </div>
            <div className="prop herb">
              <img src={art("mint")} alt="" />
            </div>
            <div className="prop herb2">
              <img src={art("mint")} alt="" />
            </div>
            <div className="prop citrus">
              <img src={art(theme === "wok" ? "onion" : "lime")} alt="" />
            </div>
            <Starburst styleName="s1" />
            <Starburst styleName="s2" />
            <Starburst styleName="s3" />
          </div>
          <svg
            className="delivery"
            aria-hidden="true"
            viewBox="0 0 650 166"
            overflow="visible"
          >
            <path
              ref={route}
              d="M8 92 C147 180 160 23 275 93 S447 149 522 100 Q574 69 631 87"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="4 9"
              strokeLinecap="round"
            />
            <circle cx="8" cy="92" r="5" fill="currentColor" />
            <g transform="translate(632 76)">
              <circle
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                cx="0"
                cy="11"
                r="8"
              />
              <path
                d="M0 5Q-17 -10 -17 -18A17 17 0 1 1 17 -18Q17 -9 0 5"
                fill="var(--brand)"
              />
              <circle cy="-18" r="6" fill="#2a1223" />
            </g>
            <g ref={courier}>
              <path
                className="heroScooterBeam"
                d="M28 -47 L66 -58 L66 -28 Z"
                fill="var(--gold)"
                fillOpacity=".16"
              />
              <circle
                className="heroScooterExhaust"
                cx="-45"
                cy="-16"
                r="3.5"
                fill="var(--gold)"
                fillOpacity=".28"
              />
              <image
                className="heroScooterAnim"
                href={art("scooter")}
                width="110"
                height="110"
                x="-55"
                y="-87"
              />
            </g>
          </svg>
          <a className="scrollHint" href="#explore">
            <Mouse size={18} />{" "}
            <span>{paused ? t("hero.see_menu", "See the menu") : t("theme." + theme + ".cue", identity.cue)}</span>
            <i />
          </a>
        </div>
      </div>
    </section>
  );
}
