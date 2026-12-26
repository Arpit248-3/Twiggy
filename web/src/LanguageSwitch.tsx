// Language picker: a button (globe + the current language's own name) that opens a listbox of
// every language in LANGS. Works in the header and inside a drawer, on all five themes.
// Keyboard: ArrowUp/ArrowDown/Home/End move, Enter or Space choose, Escape closes, a letter jumps
// to the next language starting with it. Clicking or focusing outside closes the list.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { LANGS, htmlLang, setLang, useLang, useT } from "./i18n";
import "./languageSwitch.css";

export function LanguageSwitch({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const lang = useLang();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState({ up: false, right: false });
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const current = LANGS.find((l) => l.code === lang) ?? LANGS[0];

  function show() {
    setActive(Math.max(0, LANGS.findIndex((l) => l.code === lang)));
    setOpen(true);
  }

  function hide(refocus: boolean) {
    setOpen(false);
    if (refocus) button.current?.focus({ preventScroll: true });
  }

  function choose(index: number) {
    const picked = LANGS[index];
    if (picked) setLang(picked.code);
    hide(true);
  }

  // Open towards whichever side has room (the header sits at the top, a drawer footer at the bottom).
  useLayoutEffect(() => {
    if (!open || !wrap.current || !list.current) return;
    const box = wrap.current.getBoundingClientRect();
    const menu = list.current.getBoundingClientRect();
    setPlace({
      up: box.bottom + menu.height + 10 > window.innerHeight && box.top - menu.height - 10 > 0,
      right: box.left + menu.width > window.innerWidth - 8,
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    // Capture phase, so Escape closes this list and not the drawer <dialog> around it.
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      hide(true);
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) (list.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const last = LANGS.length - 1;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) show();
      else setActive((i) => (e.key === "ArrowDown" ? (i >= last ? 0 : i + 1) : i <= 0 ? last : i - 1));
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End" && open) {
      e.preventDefault();
      setActive(last);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (open) choose(active);
      else show();
    } else if (e.key === "Tab" && open) {
      setOpen(false);
    } else if (open && e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const letter = e.key.toLowerCase();
      for (let step = 1; step <= LANGS.length; step++) {
        const i = (active + step) % LANGS.length;
        if (LANGS[i].label.toLowerCase().startsWith(letter)) {
          setActive(i);
          break;
        }
      }
    }
  }

  return (
    <div
      ref={wrap}
      className={"langSwitch" + (compact ? " compact" : "") + (className ? " " + className : "")}
      data-open={open ? "true" : "false"}
    >
      <button
        ref={button}
        type="button"
        className="langSwitchBtn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-label={t("lang.switch_aria", "Language: {name}. Change language", { name: current.label })}
        title={t("lang.label", "Language")}
        onClick={() => (open ? hide(false) : show())}
        onKeyDown={onKeyDown}
      >
        <Globe size={compact ? 15 : 17} className="langSwitchGlobe" aria-hidden="true" />
        <bdi className="langSwitchName" lang={htmlLang(current.code)}>
          {current.native}
        </bdi>
        <ChevronDown size={13} className="langSwitchCaret" aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label={t("lang.menu_aria", "Choose language")}
          className={"langSwitchMenu" + (place.up ? " up" : "") + (place.right ? " right" : "")}
        >
          {LANGS.map((l, i) => (
            <li
              key={l.code}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={l.code === lang}
              data-lang={l.code}
              className={"langSwitchOpt" + (l.code === lang ? " selected" : "") + (i === active ? " active" : "")}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <bdi className="langSwitchNative" lang={htmlLang(l.code)}>
                {l.native}
              </bdi>
              {l.native !== l.label && <small className="langSwitchLabel">{l.label}</small>}
              {l.code === lang && <Check size={15} className="langSwitchCheck" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
