// Unit tests for the experimental "voice check" maths (web/src/voicePrint.js): a pitch estimate
// and a per-browser list of usual pitches. It is a pitch-only heuristic, NOT speaker identification
// and NOT security. Synthetic signals only: no microphone is involved in these tests.
//
//   node --test e2e/voicePrint.test.js        (from the web/ folder)
import assert from "node:assert/strict";
import test from "node:test";
import {
  estimatePitch, median, createVoicePrint, ENROLL_MIN, DIFF_OCTAVES, MAX_SAMPLES,
} from "../src/voicePrint.js";

const SIZE = 1024; // AnalyserNode.fftSize used by the mic meter

function sine(hz, sampleRate, { size = SIZE, amp = 0.3, phase = 0.4 } = {}) {
  const out = new Float32Array(size);
  for (let i = 0; i < size; i++) out[i] = amp * Math.sin((2 * Math.PI * hz * i) / sampleRate + phase);
  return out;
}

/** A voice-like wave: a fundamental with weaker harmonics. */
function voiced(hz, sampleRate, size = SIZE) {
  const out = new Float32Array(size);
  const parts = [[1, 0.25], [2, 0.18], [3, 0.1], [4, 0.05]];
  for (let i = 0; i < size; i++) {
    let v = 0;
    for (const [k, a] of parts) v += a * Math.sin((2 * Math.PI * hz * k * i) / sampleRate + k);
    out[i] = v;
  }
  return out;
}

/** Deterministic white noise (mulberry32), so the test never flakes. */
function noise(seed, size = SIZE, amp = 0.3) {
  let a = seed >>> 0;
  const out = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out[i] = amp * ((((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1);
  }
  return out;
}

function memoryStorage() {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
  };
}

test("estimatePitch finds the pitch of a sine wave within 4 Hz", () => {
  for (const rate of [48000, 44100]) {
    for (const hz of [110, 180, 240]) {
      const got = estimatePitch(sine(hz, rate), rate);
      assert.notEqual(got, null, `${hz} Hz at ${rate}`);
      assert.ok(Math.abs(got - hz) <= 4, `${hz} Hz at ${rate} was read as ${got}`);
    }
  }
});

test("estimatePitch reads the fundamental of a voice-like wave, not a harmonic or half of it", () => {
  for (const hz of [100, 125, 210, 300]) {
    const got = estimatePitch(voiced(hz, 48000), 48000);
    assert.notEqual(got, null, `${hz} Hz`);
    assert.ok(Math.abs(got - hz) <= 4, `${hz} Hz was read as ${got}`);
  }
});

test("estimatePitch is null for silence, a whisper-level signal and white noise", () => {
  assert.equal(estimatePitch(new Float32Array(SIZE), 48000), null);
  assert.equal(estimatePitch(sine(150, 48000, { amp: 0.001 }), 48000), null);
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    assert.equal(estimatePitch(noise(seed), 48000), null, `noise seed ${seed}`);
  }
});

test("estimatePitch is null for bad input and for tones outside 70 to 400 Hz", () => {
  assert.equal(estimatePitch(null, 48000), null);
  assert.equal(estimatePitch(undefined, 48000), null);
  assert.equal(estimatePitch(new Float32Array(8), 48000), null);
  assert.equal(estimatePitch(sine(150, 48000), 0), null);
  assert.equal(estimatePitch(sine(150, 48000), Number.NaN), null);
  assert.equal(estimatePitch(sine(1500, 48000), 48000), null);
  const withNaN = sine(150, 48000);
  withNaN[10] = Number.NaN;
  assert.equal(estimatePitch(withNaN, 48000), null);
});

test("median", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([7]), 7);
  assert.equal(median([]), null);
  assert.equal(median(null), null);
  assert.equal(median([5, Number.NaN, 1, "x", 3]), 3);
  const input = [9, 1, 5];
  median(input);
  assert.deepEqual(input, [9, 1, 5], "the input is not reordered");
});

test("compare is unknown until enough utterances are stored", () => {
  assert.equal(ENROLL_MIN, 5);
  const print = createVoicePrint(memoryStorage());
  assert.equal(print.count(), 0);
  assert.equal(print.usual(), null);
  for (let i = 0; i < ENROLL_MIN - 1; i++) {
    assert.equal(print.compare(220), "unknown");
    print.add(120);
  }
  assert.equal(print.count(), ENROLL_MIN - 1);
  assert.equal(print.compare(220), "unknown");
  print.add(120);
  assert.equal(print.compare(220), "different");
});

test("compare: match near the usual voice, different far from it, unknown without a pitch", () => {
  const print = createVoicePrint(memoryStorage());
  for (const hz of [118, 122, 120, 119, 121]) print.add(hz);
  assert.equal(print.usual(), 120);
  assert.equal(print.compare(120), "match");
  assert.equal(print.compare(131), "match");
  assert.equal(print.compare(108), "match");
  assert.equal(print.compare(220), "different");
  assert.equal(print.compare(80), "different");
  assert.equal(print.compare(null), "unknown");
  assert.equal(print.compare(undefined), "unknown");
  assert.equal(print.compare(Number.NaN), "unknown");
  assert.equal(print.compare(0), "unknown");
  // The limit is DIFF_OCTAVES either side of the usual pitch.
  assert.equal(DIFF_OCTAVES, 0.32);
  assert.equal(print.compare(120 * 2 ** (DIFF_OCTAVES - 0.01)), "match");
  assert.equal(print.compare(120 * 2 ** (DIFF_OCTAVES + 0.01)), "different");
  assert.equal(print.compare(120 * 2 ** -(DIFF_OCTAVES - 0.01)), "match");
  assert.equal(print.compare(120 * 2 ** -(DIFF_OCTAVES + 0.01)), "different");
});

test("add keeps the last 40 utterances and ignores values that are not a voice pitch", () => {
  assert.equal(MAX_SAMPLES, 40);
  const print = createVoicePrint(memoryStorage());
  for (const bad of [null, undefined, Number.NaN, Infinity, -5, 0, 20, 5000, "150"]) print.add(bad);
  assert.equal(print.count(), 0);
  for (let i = 0; i < 40; i++) print.add(120);
  for (let i = 0; i < 40; i++) print.add(200);
  assert.equal(print.count(), 40);
  assert.equal(print.usual(), 200, "the older voice has been pushed out");
});

test("the print is remembered in storage, as numbers only", () => {
  const storage = memoryStorage();
  const print = createVoicePrint(storage);
  for (const hz of [118.26, 122, 120, 119, 121]) print.add(hz);
  assert.deepEqual([...storage.data.keys()], ["twiggy.voicePrint"]);
  const stored = JSON.parse(storage.data.get("twiggy.voicePrint"));
  assert.ok(Array.isArray(stored));
  assert.equal(stored.length, 5);
  for (const v of stored) assert.equal(typeof v, "number");
  assert.match(storage.data.get("twiggy.voicePrint"), /^\[[0-9.,]*\]$/, "digits, dots and commas only");

  const again = createVoicePrint(storage);
  assert.equal(again.count(), 5);
  assert.equal(again.compare(220), "different");

  const other = createVoicePrint(storage, "other.key");
  assert.equal(other.count(), 0);
  other.add(150);
  assert.ok(storage.data.has("other.key"));
});

test("reset forgets everything, in memory and in storage", () => {
  const storage = memoryStorage();
  const print = createVoicePrint(storage);
  for (let i = 0; i < 6; i++) print.add(120);
  print.reset();
  assert.equal(print.count(), 0);
  assert.equal(print.usual(), null);
  assert.equal(print.compare(220), "unknown");
  assert.equal(createVoicePrint(storage).count(), 0);
});

test("storage that throws, is missing, or holds rubbish does not break it", () => {
  const throwing = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("full"); },
    removeItem() { throw new Error("blocked"); },
  };
  for (const storage of [throwing, null, undefined, {}]) {
    const print = createVoicePrint(storage);
    for (let i = 0; i < 5; i++) print.add(120);
    assert.equal(print.count(), 5);
    assert.equal(print.compare(121), "match");
    assert.equal(print.compare(220), "different");
    print.reset();
    assert.equal(print.count(), 0);
  }
  for (const rubbish of ["not json", "{\"a\":1}", "null", "[\"x\",null,{},1e999,-3,99999]", "42"]) {
    const storage = memoryStorage();
    storage.setItem("twiggy.voicePrint", rubbish);
    const print = createVoicePrint(storage);
    assert.equal(print.count(), 0, rubbish);
    assert.equal(print.compare(150), "unknown", rubbish);
  }
  const mixed = memoryStorage();
  mixed.setItem("twiggy.voicePrint", "[120,\"x\",121,null,119]");
  assert.equal(createVoicePrint(mixed).count(), 3);
});
