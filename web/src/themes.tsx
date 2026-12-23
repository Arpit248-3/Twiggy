import { useEffect, useRef, useState } from "react";
import { tiltEvents } from "./interactions";
import { Check, ChevronDown, Palette } from "lucide-react";
export const styles = {
  ember: {
    name: "Midnight Masala",
    asset: "bowl",
    flavour: "Paneer biryani",
    colors: ["#17101f", "#ff8046", "#ffc957"],
    first: "Find your",
    last: "perfect bite",
    kicker: "Menu explorer",
    tag: "Discover dishes that fit your taste, your budget and the time you have.",
    cue: "Scroll to spin",
  },
  candy: {
    name: "Cherry Pop",
    asset: "candy",
    flavour: "Ice cream sundae",
    colors: ["#fff0eb", "#c72255", "#fa92bd"],
    first: "A little",
    last: "sweet magic",
    kicker: "Cherry Pop",
    tag: "From the first bite to the last scoop, find something that fits your day.",
    cue: "Scroll to swirl",
  },
  garden: {
    name: "Jade Garden",
    asset: "garden",
    flavour: "Garden salad",
    colors: ["#062b22", "#cced80", "#73bc9b"],
    first: "Fresh finds",
    last: "for you",
    kicker: "Jade Garden",
    tag: "Start with your preferences. Explore the kitchens that fit your diet, budget and timing.",
    cue: "Scroll to turn",
  },
  wok: {
    name: "Wok Express",
    asset: "wok",
    flavour: "Hakka noodles",
    colors: ["#192c94", "#faff56", "#53dcff"],
    first: "Big flavour.",
    last: "On time",
    kicker: "Wok Express",
    tag: "Set your budget and delivery time. Find the fastest dish that fits both.",
    cue: "Scroll to toss",
  },
  dosa: {
    name: "Saffron Press",
    asset: "dosa",
    flavour: "Masala dosa",
    colors: ["#fff0ca", "#a52c15", "#f9ad34"],
    first: "A taste of",
    last: "home",
    kicker: "Saffron Press",
    tag: "Discover local favourites, compare prices and see how soon your meal could arrive.",
    cue: "Scroll to serve",
  },
} as const;
export type Theme = keyof typeof styles;
export const allThemes = Object.keys(styles) as Theme[];
export function initialTheme(): Theme {
  try {
    const stored = localStorage.getItem("twiggy-theme");
    if (allThemes.includes(stored as Theme)) return stored as Theme;
  } catch {}
  return "ember";
}
export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  document
    .querySelector("meta[name=theme-color]")
    ?.setAttribute("content", styles[t].colors[0]);
  try {
    localStorage.setItem("twiggy-theme", t);
  } catch {
    /* Device storage is optional. */
  }
}
export const angleURL = (theme: Theme, index: number) =>
  "/assets/" +
  (theme === "ember" ? "feast/" : "stage/") +
  styles[theme].asset +
  "-" +
  String(index).padStart(2, "0") +
  ".webp";
export function ThemeControl({
  theme,
  chooseTheme,
}: {
  theme: Theme;
  chooseTheme: (t: Theme) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  function dismiss() {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") dismiss();
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="themes" ref={wrapper}>
      <button
        className="themeToggle"
        ref={toggle}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={"Change theme · " + styles[theme].name}
        title="Change theme"
      >
        <Palette size={18} />
        <span>Theme</span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="chooser" role="group" aria-label="Choose a theme">
          <strong>Choose your theme</strong>
          {allThemes.map((t) => (
            <button
              type="button"
              key={t}
              className="themeOption"
              {...tiltEvents}
              aria-pressed={t === theme}
              onClick={() => {
                chooseTheme(t);
                dismiss();
              }}
            >
              <img
                width="46"
                height="46"
                alt=""
                src={angleURL(t, 0)}
                style={{ background: styles[t].colors[0] }}
              />
              <span>
                {styles[t].name}
                <small>{styles[t].flavour}</small>
              </span>
              <span className="swatch">
                {styles[t].colors.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
              {t === theme ? <Check size={17} /> : <span />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
