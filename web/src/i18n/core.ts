// Framework-free half of the UI language layer: the language list, the string tables registry,
// translate(), script detection and number formatting. No imports on purpose, so that
// `node --test e2e/i18n.test.js` can load this file and every table directly (Node strips the types).
// React hooks, persistence and <html lang> live in ../i18n.ts, which re-exports everything here.

export type Lang = "en" | "hi" | "hinglish" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "ml" | "pa";

export type LangInfo = { code: Lang; label: string; native: string; speech: string };

// `speech` is the BCP-47 tag for speech recognition and synthesis.
// Hinglish is Hindi written in Latin letters: it is heard and spoken with the Hindi voice.
export const LANGS: LangInfo[] = [
  { code: "en", label: "English", native: "English", speech: "en-IN" },
  { code: "hi", label: "Hindi", native: "हिन्दी", speech: "hi-IN" },
  { code: "hinglish", label: "Hinglish", native: "Hinglish", speech: "hi-IN" },
  { code: "bn", label: "Bengali", native: "বাংলা", speech: "bn-IN" },
  { code: "ta", label: "Tamil", native: "தமிழ்", speech: "ta-IN" },
  { code: "te", label: "Telugu", native: "తెలుగు", speech: "te-IN" },
  { code: "kn", label: "Kannada", native: "ಕನ್ನಡ", speech: "kn-IN" },
  { code: "mr", label: "Marathi", native: "मराठी", speech: "mr-IN" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી", speech: "gu-IN" },
  { code: "ml", label: "Malayalam", native: "മലയാളം", speech: "ml-IN" },
  { code: "pa", label: "Punjabi", native: "ਪੰਜਾਬੀ", speech: "pa-IN" },
];

export type Table = Record<string, string>;
export type Vars = Record<string, string | number>;

const TABLES: Partial<Record<Lang, Table>> = {};

/** Adds string tables. Called once by ../i18n.ts with every language, and by the unit tests. */
export function registerTables(tables: Partial<Record<Lang, Table>>): void {
  for (const [lang, table] of Object.entries(tables)) if (table) TABLES[lang as Lang] = table;
}

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && LANGS.some((l) => l.code === value);
}

/** Fills {name} placeholders. Unknown placeholders are left as written. */
export function fillVars(text: string, vars?: Vars): string {
  if (!vars) return text;
  for (const [k, v] of Object.entries(vars)) text = text.split("{" + k + "}").join(String(v));
  return text;
}

/**
 * The text for `key` in `lang`. Falls back to the English table, then to the inline `fallback`
 * the component passed, so a missing translation can never blank the screen.
 */
export function translate(lang: Lang, key: string, fallback: string, vars?: Vars): string {
  return fillVars(TABLES[lang]?.[key] ?? TABLES.en?.[key] ?? fallback, vars);
}

/** True when `lang` has its own text for `key` (not an English fallback). */
export function hasTranslation(lang: Lang, key: string): boolean {
  return TABLES[lang]?.[key] !== undefined;
}

/** Splits "Hi {name}!" into ["Hi ", {name:"name"}, "!"], for text with inline markup. */
export function splitVars(text: string): (string | { name: string })[] {
  const parts: (string | { name: string })[] = [];
  const re = /\{([a-z_0-9]+)\}/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ name: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** The placeholder names in a string, sorted. Used by the tests to compare a translation with English. */
export function placeholders(text: string): string[] {
  return splitVars(text)
    .filter((p): p is { name: string } => typeof p !== "string")
    .map((p) => p.name)
    .sort();
}

// Unicode blocks of the scripts we support. The danda marks (U+0964, U+0965) sit in the
// Devanagari block but are used by every Indic script, so they are not counted.
const SCRIPTS: [Lang, number, number][] = [
  ["hi", 0x0900, 0x097f], // Devanagari
  ["bn", 0x0980, 0x09ff], // Bengali
  ["pa", 0x0a00, 0x0a7f], // Gurmukhi
  ["gu", 0x0a80, 0x0aff], // Gujarati
  ["ta", 0x0b80, 0x0bff], // Tamil
  ["te", 0x0c00, 0x0c7f], // Telugu
  ["kn", 0x0c80, 0x0cff], // Kannada
  ["ml", 0x0d00, 0x0d7f], // Malayalam
];

// Marathi shares Devanagari with Hindi. These are everyday Marathi words and one letter (ळ)
// that standard Hindi does not use; without one of them Devanagari text is treated as Hindi.
const MARATHI_MARKERS = /ळ|(^|[^\u0900-\u097f])(आहे|आहेत|आणि|मला|पाहिजे|हवे|हवी|करा|द्या|साठी)(?![\u0900-\u097f])/;

/**
 * The language a piece of text is written in, judged by its script only.
 * Devanagari -> hi (mr when it carries Marathi-only words), Bengali -> bn, Tamil -> ta, Telugu -> te,
 * Kannada -> kn, Gujarati -> gu, Malayalam -> ml, Gurmukhi -> pa.
 * Latin text returns null: English and Hinglish use the same letters, so script cannot tell them apart.
 * When scripts are mixed ("biryani चाहिए") the Indic script with the most letters wins.
 */
export function detectLang(text: string): Lang | null {
  const counts = new Map<Lang, number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x0900 || cp > 0x0d7f || cp === 0x0964 || cp === 0x0965) continue;
    for (const [lang, lo, hi] of SCRIPTS) {
      if (cp >= lo && cp <= hi) {
        counts.set(lang, (counts.get(lang) ?? 0) + 1);
        break;
      }
    }
  }
  let best: Lang | null = null;
  let most = 0;
  for (const [lang, n] of counts) {
    if (n > most) {
      best = lang;
      most = n;
    }
  }
  if (best === "hi" && MARATHI_MARKERS.test(text)) return "mr";
  return best;
}

/** BCP-47 tag for speech recognition / synthesis in `lang` (Hinglish -> hi-IN). */
export function speechCode(lang: Lang): string {
  return LANGS.find((l) => l.code === lang)?.speech ?? "en-IN";
}

/** Value for <html lang>. Hinglish is Hindi in Latin script. */
export function htmlLang(lang: Lang): string {
  return lang === "hinglish" ? "hi-Latn" : lang;
}

/**
 * The first supported language in a browser's preference list (navigator.languages), else English.
 * Hinglish is never picked automatically: no browser reports it, the user chooses it by hand.
 */
export function matchLang(preferred: readonly string[] | null | undefined): Lang {
  for (const tag of preferred ?? []) {
    const base = String(tag).toLowerCase().split(/[-_]/)[0];
    if (base !== "hinglish" && isLang(base)) return base;
  }
  return "en";
}

/**
 * Rupee amount: formatINR(123456) -> "₹1,23,456", formatINR(99.5) -> "₹99.50". Always the ₹ sign in front, Indian digit
 * grouping and Latin digits, whatever the UI language, so a price reads the same on every screen.
 * `lang` is accepted for call-site symmetry and deliberately does not change the output.
 */
export function formatINR(amount: number, _lang?: Lang): string {
  const n = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    numberingSystem: "latn",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
  }).format(n);
}
