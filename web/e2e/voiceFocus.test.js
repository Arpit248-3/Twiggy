// Unit tests for the voice-mode signal maths (web/src/voiceFocus.js): spectrum bands, RMS level,
// display loudness and the near-field loudness gate ("voice focus").
//
//   node --test e2e/voiceFocus.test.js        (from the web/ folder)
import assert from "node:assert/strict";
import test from "node:test";
import { bandsFromSpectrum, rmsLevel, loudness, createFocusGate } from "../src/voiceFocus.js";

const RATE = 48000;
const BINS = 512; // AnalyserNode.frequencyBinCount for fftSize 1024
const binOf = (hz) => Math.round((hz * BINS * 2) / RATE);

function spectrumWith(tonesHz, value = 255) {
  const data = new Uint8Array(BINS);
  for (const hz of tonesHz) data[binOf(hz)] = value;
  return data;
}

/** Feed the gate a constant level (with optional jitter) for `ms`, one frame every `step` ms. */
function feed(gate, clock, level, ms, { step = 20, jitter = 0 } = {}) {
  let last = null;
  const frames = [];
  for (let t = 0; t < ms; t += step) {
    clock.now += step;
    const wobble = jitter ? jitter * Math.sin(clock.now / 37) : 0;
    last = gate.update(Math.max(0, level + wobble), clock.now);
    frames.push(last);
  }
  return { last, frames };
}

// ───────── rmsLevel ─────────
test("rmsLevel: silence (all samples at the 128 midpoint) is 0", () => {
  assert.equal(rmsLevel(new Uint8Array(1024).fill(128)), 0);
});

test("rmsLevel: a full-scale square wave is about 1 and a sine is amplitude / sqrt(2)", () => {
  const square = new Uint8Array(1024);
  for (let i = 0; i < square.length; i += 1) square[i] = i % 2 ? 255 : 0;
  assert.ok(rmsLevel(square) > 0.98 && rmsLevel(square) <= 1);

  const sine = new Uint8Array(1024);
  for (let i = 0; i < sine.length; i += 1) sine[i] = Math.round(128 + 64 * Math.sin((2 * Math.PI * i) / 32));
  assert.ok(Math.abs(rmsLevel(sine) - 0.5 / Math.SQRT2) < 0.01);
});

test("rmsLevel: empty or missing input is 0, never NaN", () => {
  assert.equal(rmsLevel(new Uint8Array(0)), 0);
  assert.equal(rmsLevel(null), 0);
  assert.equal(rmsLevel(undefined), 0);
});

// ───────── loudness ─────────
test("loudness: maps linear RMS onto a 0..1 decibel scale, monotonic and clamped", () => {
  assert.equal(loudness(0), 0);
  assert.equal(loudness(0.001), 0); // -60 dB is below the -50 dB display floor
  assert.equal(loudness(1), 1);
  assert.ok(Math.abs(loudness(0.1) - 0.75) < 0.001); // -20 dB
  assert.ok(loudness(0.02) < loudness(0.05) && loudness(0.05) < loudness(0.2));
  assert.equal(loudness(Number.NaN), 0);
});

// ───────── bandsFromSpectrum ─────────
test("bands: silence gives bandCount zeros", () => {
  const bands = bandsFromSpectrum(new Uint8Array(BINS), RATE, 8);
  assert.equal(bands.length, 8);
  assert.ok(bands.every((v) => v === 0));
});

test("bands: a full-scale spectrum gives every band 1", () => {
  const bands = bandsFromSpectrum(new Uint8Array(BINS).fill(255), RATE, 12);
  assert.equal(bands.length, 12);
  for (const v of bands) assert.ok(Math.abs(v - 1) < 1e-9, "band " + v);
});

test("bands: a tone lands in the log-spaced band that contains it", () => {
  // 8 bands between 80 Hz and 8 kHz: edges 80, 142, 253, 450, 800, 1423, 2530, 4499, 8000.
  const low = bandsFromSpectrum(spectrumWith([190]), RATE, 8);
  const mid = bandsFromSpectrum(spectrumWith([1000]), RATE, 8);
  const high = bandsFromSpectrum(spectrumWith([6000]), RATE, 8);
  const loudest = (bands) => bands.indexOf(Math.max(...bands));
  assert.equal(loudest(low), 1);
  assert.equal(loudest(mid), 4);
  assert.equal(loudest(high), 7);
  assert.ok(mid[4] > 0);
  assert.equal(mid[0], 0);
  assert.equal(mid[7], 0);
});

test("band edges: energy below ~80 Hz (hum, rumble) and above ~8 kHz (hiss) is ignored", () => {
  const rumble = new Uint8Array(BINS);
  rumble[0] = 255; // DC .. 23 Hz
  const hiss = new Uint8Array(BINS);
  for (let i = binOf(9000); i < BINS; i += 1) hiss[i] = 255;
  assert.ok(bandsFromSpectrum(rumble, RATE, 8).every((v) => v === 0));
  assert.ok(bandsFromSpectrum(hiss, RATE, 8).every((v) => v === 0));
});

test("band edges: the first band starts near 80 Hz and the last ends near 8 kHz", () => {
  const first = bandsFromSpectrum(spectrumWith([100]), RATE, 6);
  const last = bandsFromSpectrum(spectrumWith([7500]), RATE, 6);
  assert.ok(first[0] > 0);
  assert.ok(last[5] > 0);
});

test("bands: a low sample rate (Nyquist under 8 kHz) still returns finite values in 0..1", () => {
  const bands = bandsFromSpectrum(new Uint8Array(256).fill(200), 8000, 10);
  assert.equal(bands.length, 10);
  for (const v of bands) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
});

test("bands: bad input returns zeros instead of throwing", () => {
  assert.deepEqual(bandsFromSpectrum(null, RATE, 4), [0, 0, 0, 0]);
  assert.deepEqual(bandsFromSpectrum(new Uint8Array(0), RATE, 3), [0, 0, 0]);
  assert.deepEqual(bandsFromSpectrum(new Uint8Array(BINS).fill(255), 0, 2), [0, 0]);
  assert.deepEqual(bandsFromSpectrum(new Uint8Array(BINS).fill(255), RATE, 0), []);
});

// ───────── createFocusGate ─────────
test("gate: silence is never near and the floor settles close to zero", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  const { frames, last } = feed(gate, clock, 0, 4000);
  assert.ok(frames.every((f) => f.near === false));
  assert.ok(last.floor < 0.01);
  assert.ok(last.threshold > last.floor);
  assert.equal(last.level, 0);
});

test("gate: steady background noise becomes the floor and does not open the gate", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.004, 1000); // a quiet moment first
  feed(gate, clock, 0.05, 15000, { jitter: 0.004 }); // then a fan switches on and stays on
  const { frames, last } = feed(gate, clock, 0.05, 3000, { jitter: 0.004 });
  assert.ok(Math.abs(last.floor - 0.05) < 0.012, "floor " + last.floor);
  assert.ok(frames.every((f) => f.near === false));
});

test("gate: near speech over noise opens the gate and the floor does not chase the speech", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  const quiet = feed(gate, clock, 0.03, 3000, { jitter: 0.003 }).last;
  assert.equal(quiet.near, false);
  const { frames, last } = feed(gate, clock, 0.3, 1500, { jitter: 0.04 });
  assert.equal(frames[0].near, true);
  assert.ok(frames.every((f) => f.near === true));
  assert.ok(Math.abs(last.floor - quiet.floor) < 0.005, "floor moved to " + last.floor);
  assert.ok(Math.abs(gate.speechLevel - 0.3) < 0.06, "learned " + gate.speechLevel);
});

test("gate: after calibration, far speech above the floor but under the near threshold stays out", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.02, 3000);
  const learned = gate.calibrate(Array.from({ length: 60 }, (_, i) => 0.3 + 0.03 * Math.sin(i)));
  assert.ok(Math.abs(learned - 0.3) < 0.05);
  assert.equal(gate.calibrated, true);

  const far = feed(gate, clock, 0.1, 1500, { jitter: 0.01 });
  assert.ok(far.last.level > far.last.floor * 3, "the far voice is clearly above the floor");
  assert.ok(far.last.threshold >= 0.45 * learned - 1e-9);
  assert.ok(far.frames.every((f) => f.near === false));

  const near = feed(gate, clock, 0.28, 600);
  assert.ok(near.frames.every((f) => f.near === true));
});

test("gate: without a known speaking level the same far voice passes (it is only a loudness gate)", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.02, 3000);
  assert.equal(gate.speechLevel, 0);
  assert.equal(feed(gate, clock, 0.1, 200).frames[0].near, true);
});

test("gate: the speaking level is learned from sustained speech only, not from a click", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.01, 2000);
  feed(gate, clock, 0.9, 60); // a door slam / key click
  feed(gate, clock, 0.01, 1000);
  assert.equal(gate.speechLevel, 0);
  feed(gate, clock, 0.25, 1200);
  assert.ok(Math.abs(gate.speechLevel - 0.25) < 0.05);
  assert.equal(gate.calibrated, false);
});

test("gate: a fan switching on is treated as the room and does not teach the speaking level", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.004, 1000);
  const early = feed(gate, clock, 0.05, 2000, { jitter: 0.004 });
  assert.equal(early.last.near, true); // for the first seconds a new steady sound still passes
  assert.ok(gate.speechLevel > 0.03);
  feed(gate, clock, 0.05, 10000, { jitter: 0.004 });
  assert.equal(gate.speechLevel, 0); // ...then it is recognised as the room and unlearned
});

test("gate: a self-learned level fades, so one shout cannot lock a normal voice out for long", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.01, 2000);
  feed(gate, clock, 0.9, 800); // a shout
  feed(gate, clock, 0.01, 1000);
  assert.equal(feed(gate, clock, 0.25, 300).last.near, false); // right after: normal voice is "far"
  feed(gate, clock, 0.01, 60000, { step: 50 });
  assert.equal(feed(gate, clock, 0.25, 300).last.near, true); // a minute later it passes again

  const calibrated = createFocusGate();
  const clock2 = { now: 0 };
  feed(calibrated, clock2, 0.01, 2000);
  const level = calibrated.calibrate([0.3, 0.3, 0.3]);
  feed(calibrated, clock2, 0.01, 120000, { step: 50 });
  assert.equal(calibrated.speechLevel, level); // a calibrated level does not fade
});

test("gate: nearFraction is configurable", () => {
  const strict = createFocusGate({ nearFraction: 0.8 });
  const clock = { now: 0 };
  feed(strict, clock, 0.01, 2000);
  strict.calibrate([0.3, 0.3, 0.3, 0.3]);
  assert.ok(feed(strict, clock, 0.2, 400).frames.every((f) => f.near === false));
  assert.equal(feed(strict, clock, 0.27, 100).last.near, true);
});

test("hysteresis: near holds for about 300 ms after speech stops, then closes", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.01, 2000);
  feed(gate, clock, 0.3, 500);
  const tail = feed(gate, clock, 0.01, 600, { step: 20 }).frames;
  assert.equal(tail[0].near, true); // 20 ms after the last loud frame
  assert.equal(tail[9].near, true); // 200 ms
  assert.equal(tail[13].near, true); // 280 ms
  assert.equal(tail[17].near, false); // 360 ms
  assert.equal(tail[tail.length - 1].near, false);
});

test("hysteresis: short dips between syllables do not make the gate flicker", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.01, 2000);
  const seen = [];
  for (let i = 0; i < 8; i += 1) {
    seen.push(...feed(gate, clock, 0.3, 180).frames);
    seen.push(...feed(gate, clock, 0.012, 120).frames); // a 120 ms gap
  }
  assert.ok(seen.every((f) => f.near === true));
});

test("hysteresis: once open, a level a little under the opening threshold keeps it open", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.01, 2000);
  gate.calibrate([0.3, 0.3, 0.3]);
  const opening = feed(gate, clock, 0.2, 200).last;
  assert.equal(opening.near, true);
  const softer = opening.threshold * 0.85; // under the opening threshold, over the release one
  assert.ok(feed(gate, clock, softer, 1500).frames.every((f) => f.near === true));
  // ...but the same soft level cannot open a closed gate.
  feed(gate, clock, 0.01, 1000);
  assert.ok(feed(gate, clock, softer, 300).frames.every((f) => f.near === false));
});

test("gate: reset forgets the floor, the learned level and the open state", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.05, 3000);
  gate.calibrate([0.4, 0.4]);
  feed(gate, clock, 0.4, 200);
  gate.reset();
  assert.equal(gate.speechLevel, 0);
  assert.equal(gate.calibrated, false);
  const first = gate.update(0, clock.now + 20);
  assert.equal(first.near, false);
  assert.ok(first.floor < 0.02);
});

test("gate: calibrate ignores silence and junk, and an all-quiet sample leaves the gate uncalibrated", () => {
  const gate = createFocusGate();
  const clock = { now: 0 };
  feed(gate, clock, 0.01, 2000);
  assert.equal(gate.calibrate([0, 0.005, Number.NaN, 0.01]), 0);
  assert.equal(gate.calibrated, false);
  const level = gate.calibrate([0.01, 0.01, 0.2, 0.22, 0.24, 0.2, 0.01]);
  assert.ok(level > 0.18 && level < 0.25, "level " + level);
  assert.equal(gate.calibrated, true);
});

test("gate: bad levels and a clock that goes backwards do not produce NaN", () => {
  const gate = createFocusGate();
  const a = gate.update(Number.NaN, 100);
  const b = gate.update(0.2, 50);
  const c = gate.update(-1, 60);
  for (const r of [a, b, c]) {
    assert.ok(Number.isFinite(r.level) && Number.isFinite(r.floor) && Number.isFinite(r.threshold));
    assert.equal(typeof r.near, "boolean");
  }
});
