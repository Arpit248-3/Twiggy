import assert from "node:assert/strict";
import test from "node:test";
import { analyzeTranscript, applyCorrection } from "../src/voiceNormalize.ts";

test("detects algorithmic phonetic city and allergen mishearings and replaces in-place", () => {
  const cases: Array<{ input: string; raw: string; canonical: string; kind: string }> = [
    { input: "veg lunch in Mangalore under 300", raw: "Mangalore", canonical: "Bengaluru", kind: "city" },
    { input: "biryani in Hydrabad no dairy", raw: "Hydrabad", canonical: "Hyderabad", kind: "city" },
    { input: "idli in Chenai please", raw: "Chenai", canonical: "Chennai", kind: "city" },
    { input: "send dinner to Poona", raw: "Poona", canonical: "Pune", kind: "city" },
    { input: "no peenut please", raw: "peenut", canonical: "peanut", kind: "allergen" },
    { input: "avoid soya in my meal", raw: "soya", canonical: "soy", kind: "allergen" },
  ];

  for (const tc of cases) {
    const analysis = analyzeTranscript(tc.input);
    const hit = analysis.corrections.find(
      (c) => c.raw === tc.raw && c.canonical === tc.canonical && c.kind === tc.kind,
    );
    assert.ok(hit, `Expected correction ${tc.raw} -> ${tc.canonical} in "${tc.input}", got ${JSON.stringify(analysis.corrections)}`);
    const replaced = applyCorrection(tc.input, hit);
    assert.ok(replaced.includes(tc.canonical));
    assert.ok(!replaced.includes(tc.raw));
  }
});

test("zero false-positive correction chips on ordinary English, Hinglish, and food sentences", () => {
  const ordinary = [
    "mujhe spicy khana h 100 rupees k under",
    "bro lowkey broke rn 245 bucks max kuch kam teekha veg bhej",
    "I want paneer tikka in 30 mins please",
    "order 2 plates of masala dosa for lunch",
    "give me a warm meal with rice and dal today",
    "no peanuts and no dairy in my order",
    "bhai bilkul mild khana bhej do quickly",
    "show me breakfast options under 250 rupees",
    "want something light with soup and salad",
    "clear my basket and keep the current price limit",
    "only one bowl of biryani please not two",
    "check status of my last order",
  ];

  for (const sentence of ordinary) {
    const analysis = analyzeTranscript(sentence);
    assert.equal(
      analysis.corrections.length,
      0,
      `Expected 0 corrections for "${sentence}", got ${JSON.stringify(analysis.corrections)}`,
    );
  }
});
