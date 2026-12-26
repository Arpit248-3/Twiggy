// UI language for the whole app. Components call `const t = useT()` and write
// `t("cart.total", "Cart total")`: the English text is the fallback, so a missing translation
// can never blank the screen. Variables use {name} placeholders.
//
// No translation service is called at runtime: every language is a static table in ./i18n/<code>.ts.
// The framework-free parts (tables, translate, detectLang, formatINR) live in ./i18n/core.ts so the
// unit tests can load them without React; this file adds the remembered choice, <html lang> and hooks.
import { createElement, Fragment, useSyncExternalStore, type ReactNode } from "react";
import { LANGS, htmlLang, isLang, matchLang, registerTables, splitVars, translate, type Lang, type Table, type Vars } from "./i18n/core";
import { en } from "./i18n/en";
import { hi } from "./i18n/hi";
import { hinglish } from "./i18n/hinglish";
import { bn } from "./i18n/bn";
import { ta } from "./i18n/ta";
import { te } from "./i18n/te";
import { kn } from "./i18n/kn";
import { mr } from "./i18n/mr";
import { gu } from "./i18n/gu";
import { ml } from "./i18n/ml";
import { pa } from "./i18n/pa";

export { LANGS, translate, detectLang, speechCode, formatINR, htmlLang, isLang, matchLang, hasTranslation } from "./i18n/core";
export type { Lang, LangInfo, Vars } from "./i18n/core";

// Typed as a full Record so the compiler refuses a language without a table.
const ALL_TABLES: Record<Lang, Table> = { en, hi, hinglish, bn, ta, te, kn, mr, gu, ml, pa };
registerTables(ALL_TABLES);

const KEY = "twiggy.lang";
const listeners = new Set<() => void>();

// First visit: the browser's preferred languages mapped to one we ship, else English.
// A language the user picked by hand is remembered and always wins.
function initialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* storage blocked: fall through to the browser's languages */
  }
  try {
    return matchLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
  } catch {
    return "en";
  }
}

let current: Lang = initialLang();

function apply(lang: Lang) {
  current = lang;
  // None of the supported languages is right-to-left, so `dir` is left alone.
  if (typeof document !== "undefined") document.documentElement.lang = htmlLang(lang);
  listeners.forEach((fn) => fn());
}

if (typeof document !== "undefined") document.documentElement.lang = htmlLang(current);

// Another tab changed the language: follow it.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && isLang(e.newValue) && e.newValue !== current) apply(e.newValue);
  });
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (!isLang(lang) || lang === current) return;
  try {
    window.localStorage.setItem(KEY, lang);
  } catch {
    /* not remembered */
  }
  apply(lang);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Re-renders the component when the language changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang);
}

export function useT(): (key: string, fallback: string, vars?: Vars) => string {
  const lang = useLang();
  return (key, fallback, vars) => translate(lang, key, fallback, vars);
}

/**
 * translate() in the current language for code that is not a component (promise callbacks,
 * error setters). It does not re-render anything: use it for one-shot messages only.
 */
export function tr(key: string, fallback: string, vars?: Vars): string {
  return translate(current, key, fallback, vars);
}

/**
 * Like useT, for text with inline markup: placeholders are filled with React nodes.
 *   const tn = useTNode();
 *   tn("correction.did_you_mean", "Did you mean {canonical} instead of “{raw}”?", { canonical: <b>{c.canonical}</b>, raw: c.raw })
 */
export function useTNode(): (key: string, fallback: string, nodes: Record<string, ReactNode>) => ReactNode {
  const lang = useLang();
  return (key, fallback, nodes) =>
    splitVars(translate(lang, key, fallback)).map((part, i) =>
      createElement(Fragment, { key: i }, typeof part === "string" ? part : part.name in nodes ? nodes[part.name] : "{" + part.name + "}"),
    );
}
