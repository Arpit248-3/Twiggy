// Unit tests for the UI language layer (web/src/i18n/core.ts and the string tables).
// Nothing here needs React or a browser: the tables and core.ts have no imports.
//
//   node --test e2e/i18n.test.js        (from the web/ folder)
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LANGS, registerTables, translate, hasTranslation, detectLang, speechCode, htmlLang, matchLang,
  formatINR, placeholders, splitVars, isLang,
} from "../src/i18n/core.ts";
import { en } from "../src/i18n/en.ts";
import { hi } from "../src/i18n/hi.ts";
import { hinglish } from "../src/i18n/hinglish.ts";
import { bn } from "../src/i18n/bn.ts";
import { ta } from "../src/i18n/ta.ts";
import { te } from "../src/i18n/te.ts";
import { kn } from "../src/i18n/kn.ts";
import { mr } from "../src/i18n/mr.ts";
import { gu } from "../src/i18n/gu.ts";
import { ml } from "../src/i18n/ml.ts";
import { pa } from "../src/i18n/pa.ts";

const TABLES = { en, hi, hinglish, bn, ta, te, kn, mr, gu, ml, pa };
const OTHERS = Object.entries(TABLES).filter(([code]) => code !== "en");
const FULL = ["hi", "hinglish"]; // must cover every English key
const MIN_REGIONAL_KEYS = 150; // the most visible strings; the rest falls back to English
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

registerTables(TABLES);

test("LANGS lists every language once, with a table and a speech code", () => {
  const codes = LANGS.map((l) => l.code);
  assert.deepEqual([...codes].sort(), Object.keys(TABLES).sort());
  assert.equal(new Set(codes).size, codes.length);
  for (const l of LANGS) {
    assert.ok(l.label && l.native, `${l.code} needs a label and a native name`);
    assert.match(l.speech, /^[a-z]{2}-IN$/, `${l.code} speech code`);
  }
  assert.equal(speechCode("hinglish"), "hi-IN");
  assert.equal(speechCode("ta"), "ta-IN");
  assert.equal(speechCode("en"), "en-IN");
  assert.equal(htmlLang("hinglish"), "hi-Latn");
  assert.equal(htmlLang("bn"), "bn");
  assert.ok(isLang("pa"));
  assert.ok(!isLang("fr"));
});

test("English table: dotted lower-case keys, no empty strings", () => {
  assert.ok(Object.keys(en).length > 500, "the English table should hold the whole UI");
  for (const [key, text] of Object.entries(en)) {
    assert.match(key, /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/, `key ${key}`);
    assert.equal(typeof text, "string");
    assert.ok(text.trim().length > 0, `en ${key} is empty`);
  }
});

for (const [code, table] of OTHERS) {
  test(`${code}: only keys that exist in English, same placeholders, no empty strings`, () => {
    const problems = [];
    for (const [key, text] of Object.entries(table)) {
      if (!(key in en)) {
        problems.push(`${key}: not an English key`);
        continue;
      }
      if (typeof text !== "string" || !text.trim()) {
        problems.push(`${key}: empty`);
        continue;
      }
      const want = placeholders(en[key]).join(",");
      const got = placeholders(text).join(",");
      if (want !== got) problems.push(`${key}: placeholders {${got}} should be {${want}}`);
    }
    assert.deepEqual(problems, []);
  });

  test(`${code}: prices keep the rupee sign and Latin digits`, () => {
    const problems = [];
    for (const [key, text] of Object.entries(table)) {
      // Native numerals (Devanagari, Bengali, Gurmukhi, Gujarati, Tamil, Telugu, Kannada, Malayalam digits).
      if (/[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/.test(text)) problems.push(`${key}: native numerals`);
      const rupees = (s) => (s.match(/₹/g) ?? []).length;
      if (rupees(en[key] ?? "") !== rupees(text)) problems.push(`${key}: ₹ count differs from English`);
    }
    assert.deepEqual(problems, []);
  });
}

for (const code of FULL) {
  test(`${code} covers 100% of the English keys`, () => {
    const missing = Object.keys(en).filter((key) => !(key in TABLES[code]));
    assert.deepEqual(missing, []);
  });
}

test("regional tables carry at least the most visible strings", () => {
  for (const [code, table] of OTHERS) {
    if (FULL.includes(code)) continue;
    assert.ok(Object.keys(table).length >= MIN_REGIONAL_KEYS, `${code} has ${Object.keys(table).length} keys`);
    for (const key of ["nav.home", "cart.add", "panel.cart", "review.approve", "orders.simulated", "genie.placeholder", "voice.status.awake"]) {
      assert.ok(key in table, `${code} is missing ${key}`);
    }
  }
});

test("simulated orders stay labelled in every language that translates them", () => {
  // Either the loanword for "simulat…" or "demo", in Latin or in the language's own script.
  const marker = /simulat|demo|सिम्यु|सिमु|डेमो|সিমু|ডেমো|சிமு|டெமோ|సిము|సిమ్యు|డెమో|ಸಿಮ್ಯು|ಸಿಮು|ಡೆಮೊ|ಡೆಮೋ|સિમ્યુ|ડેમો|സിമു|ഡെമോ|ਸਿਮੂ|ਡੈਮੋ/i;
  for (const [code, table] of OTHERS) {
    for (const key of ["orders.simulated", "orders.cancel", "review.preview", "review.expires", "pay.legend", "orders.payment", "genie.speak.payment"]) {
      if (key in table) assert.match(table[key], marker, `${code} ${key} lost the "simulated" label: ${table[key]}`);
    }
  }
});

test("translate: own language, then English, then the inline fallback; fills {placeholders}", () => {
  assert.equal(translate("hi", "nav.home", "Home"), hi["nav.home"]);
  assert.notEqual(translate("hi", "nav.home", "Home"), "Home");
  assert.equal(translate("en", "nav.home", "inline"), en["nav.home"]);

  // A key only English has: every other language shows the English table text, not the inline one.
  registerTables({ en: { ...en, "test.only_english": "From the English table {n}" } });
  assert.equal(translate("ta", "test.only_english", "inline {n}", { n: 3 }), "From the English table 3");
  assert.equal(hasTranslation("ta", "test.only_english"), false);
  registerTables({ en });

  // A key nobody has: the inline fallback, with variables.
  assert.equal(translate("hi", "test.missing_everywhere", "Hello {name}", { name: "Asha" }), "Hello Asha");
  assert.equal(translate("en", "test.missing_everywhere", "Plain"), "Plain");

  assert.equal(translate("hi", "cart.button", "Cart · ₹{total}", { total: 420 }), hi["cart.button"].replace("{total}", "420"));
  assert.equal(translate("en", "unit.min", "{n} min", { n: 25 }), "25 min");
  // Unknown variables are ignored, missing ones are left visible rather than throwing.
  assert.equal(translate("en", "unit.min", "{n} min", { other: 1 }), "{n} min");
});

test("splitVars and placeholders", () => {
  assert.deepEqual(splitVars("Hi {name}, {n} left!"), ["Hi ", { name: "name" }, ", ", { name: "n" }, " left!"]);
  assert.deepEqual(splitVars("plain"), ["plain"]);
  assert.deepEqual(placeholders("{b} then {a}"), ["a", "b"]);
});

test("detectLang goes by script; Latin text is null", () => {
  const cases = [
    ["मुझे पनीर बिरयानी चाहिए", "hi"],
    ["আমাকে বিরিয়ানি দাও", "bn"],
    ["எனக்கு தோசை வேண்டும்", "ta"],
    ["నాకు బిర్యానీ కావాలి", "te"],
    ["ನನಗೆ ದೋಸೆ ಬೇಕು", "kn"],
    ["મને ઢોકળા જોઈએ છે", "gu"],
    ["എനിക്ക് ദോശ വേണം", "ml"],
    ["ਮੈਨੂੰ ਪਰਾਂਠਾ ਚਾਹੀਦਾ ਹੈ", "pa"],
    ["मला पनीर बिर्याणी पाहिजे", "mr"], // Devanagari with a Marathi-only word
    ["मला डोसा हवा आहे", "mr"],
    ["mujhe biryani chahiye", null], // Hinglish and English share Latin letters
    ["I want a dosa under 200", null],
    ["biryani चाहिए under 300", "hi"], // mixed: the Indic script wins
    ["", null],
    ["₹300 · 25 min ★ 4.5", null],
    ["।॥", null], // danda marks alone say nothing
  ];
  for (const [text, want] of cases) assert.equal(detectLang(text), want, JSON.stringify(text));
});

test("matchLang maps browser languages to a supported one, never Hinglish", () => {
  assert.equal(matchLang(["hi-IN", "en-US"]), "hi");
  assert.equal(matchLang(["en-GB", "hi"]), "en");
  assert.equal(matchLang(["fr-FR", "ta-IN"]), "ta");
  assert.equal(matchLang(["pa_IN"]), "pa");
  assert.equal(matchLang(["de", "ja"]), "en");
  assert.equal(matchLang(["hinglish"]), "en");
  assert.equal(matchLang([]), "en");
  assert.equal(matchLang(undefined), "en");
});

test("formatINR: rupee sign, Indian grouping, Latin digits in every language", () => {
  for (const { code } of LANGS) {
    assert.equal(formatINR(123456, code), "₹1,23,456");
    assert.equal(formatINR(499, code), "₹499");
    assert.equal(formatINR(99.5, code), "₹99.50");
  }
  assert.equal(formatINR(0), "₹0");
  assert.equal(formatINR(Number.NaN), "₹0");
});

// Components pass the English text inline: t("key", "English"). The English table wins over that
// inline text, so the two must match or the English UI would silently show stale wording.
test("inline fallbacks in the components match the English table", (t) => {
  const call = /\b(?:t|tr|tn)\(\s*("(?:[^"\\\n]|\\.)*")\s*,\s*("(?:[^"\\\n]|\\.)*")/g;
  const drift = [];
  const unknown = new Set();
  let scanned = 0;
  // i18n.ts is skipped: its header comment shows a made-up example call.
  for (const file of fs.readdirSync(SRC).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts") && f !== "i18n.ts")) {
    const source = fs.readFileSync(path.join(SRC, file), "utf8");
    for (const m of source.matchAll(call)) {
      let key, text;
      try {
        key = JSON.parse(m[1]);
        text = JSON.parse(m[2]);
      } catch {
        continue; // an escape JSON does not know: skip rather than guess
      }
      if (!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(key)) continue;
      scanned++;
      if (!(key in en)) unknown.add(`${file}: ${key}`);
      else if (en[key] !== text) drift.push(`${file}: ${key}\n    inline: ${text}\n    en.ts:  ${en[key]}`);
    }
  }
  if (unknown.size) t.diagnostic(`${unknown.size} key(s) used in components are not in en.ts yet (they show their inline English in every language):\n  ${[...unknown].join("\n  ")}`);
  t.diagnostic(`${scanned} t() calls checked`);
  assert.deepEqual(drift, [], "update web/src/i18n/en.ts (and the translations) to the new wording");
});
