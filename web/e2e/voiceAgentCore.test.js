// Unit tests for the voice agent controller (web/src/voiceAgentCore.js).
// Everything outside the controller is faked: microphone, speaker, clock, server and host app.
//
//   node --test e2e/voiceAgentCore.test.js        (from the web/ folder)
import assert from "node:assert/strict";
import test from "node:test";
import {
  createVoiceAgent, speechChunks, detectWake, isGreetingOnly, isWakeToken, consonantSkeleton, latinise, speechLocaleFor,
  looksHinglish, pickVoice,
} from "../src/voiceAgentCore.js";

// The agent waits for this much silence before it treats what it heard as a finished turn
// (1200 ms; 700 ms for a bare wake word or a short answer). Tests wait a little longer.
const TURN = 1300;

// ───────── fakes ─────────
function makeEnv(routes = {}, extra = {}) {
  const timers = [];
  let now = 0, nextId = 0;
  const recognizers = [];
  class FakeRecognition {
    constructor() {
      if (env.constructThrows) throw new Error("no speech service");
      this.started = false; this.dead = false; this.results = []; recognizers.push(this);
    }
    start() { if (env.startThrows) throw new Error("busy"); this.started = true; }
    abort() { this.dead = true; }
    stop() { this.dead = true; }
    // Like the browser: results accumulate for the session, and a result that is still being
    // recognised (interim) is replaced in place until it becomes final.
    push(text, isFinal) {
      const entry = Object.assign([{ transcript: text }], { isFinal });
      const last = this.results.at(-1);
      const at = last && !last.isFinal ? this.results.length - 1 : this.results.length;
      this.results[at] = entry;
      if (this.onresult) this.onresult({ resultIndex: at, results: this.results.slice() });
    }
    say(text) { this.push(text, true); }          // a finished chunk of speech
    hearing(text) { this.push(text, false); }     // words so far, still changing
    fail(code) { if (this.onerror) this.onerror({ error: code }); this.end(); }
    end() { this.dead = true; if (this.onend) this.onend(); }
  }
  const spoken = [];
  class FakeUtterance { constructor(text) { this.text = text; } }
  const synth = {
    current: null, cancels: 0, voices: [], last: null,
    cancel() { this.cancels += 1; this.current = null; },
    speak(u) { this.current = u; this.last = u; spoken.push({ text: u.text, lang: u.lang }); },
    getVoices() { return this.voices; },
    finish() { const u = this.current; this.current = null; if (u && u.onend) u.onend(); },
  };
  const calls = [];
  const env = Object.assign({
    Recognition: FakeRecognition, synth, Utterance: FakeUtterance,
    fetchJson(path, body) {
      calls.push({ path, body });
      const route = routes[path];
      if (route === undefined) return Promise.reject(new Error("no route " + path));
      try { return Promise.resolve(typeof route === "function" ? route(body) : route); } catch (e) { return Promise.reject(e); }
    },
    setTimeout(fn, ms) { nextId += 1; timers.push({ id: nextId, at: now + ms, fn }); return nextId; },
    clearTimeout(id) { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    now: () => now,
  }, extra);
  async function flush() { for (let i = 0; i < 10; i++) await Promise.resolve(); }
  async function advance(ms) {
    const end = now + ms;
    await flush();
    for (;;) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift();
      now = next.at;
      next.fn();
      await flush();
    }
    now = end;
    await flush();
  }
  const mic = () => recognizers.filter((r) => r.started && !r.dead).at(-1) || null;
  return { env, advance, flush, mic, recognizers, spoken, synth, calls, routes };
}

function makeHost(over = {}) {
  const log = [];
  const host = Object.assign({
    signedIn: true, panel: "", busy: false, genieSpeaking: false, genieMic: false, review: null,
    awaiting: null, lastReply: "", uiLang: "en",
    languages: [{ code: "en", label: "English", speech: "en-IN" }, { code: "hi", label: "Hindi", speech: "hi-IN" },
      { code: "hinglish", label: "Hinglish", speech: "hi-IN" }],
    uiCommand: (cmd, arg) => log.push(["command", cmd, arg]),
    runTask: (text) => log.push(["task", text]),
    interrupt: () => log.push(["interrupt"]),
    decide: (kind) => log.push(["decide", kind]),
    openAuth: (mode, prefill, pending) => log.push(["auth", mode, prefill, pending]),
    applyActions: (actions) => log.push(["actions", actions]),
  }, over);
  return { host, log };
}

// Server responses, in the exact shape app/voice_intent.py produces (see tests/test_voice_intent.py).
const meta = (reply, extra = {}) => Object.assign({
  detected_language: "en-IN", tts_lang: "en-IN", detected_tone: "friendly", spoken_reply: reply,
  awaiting_confirmation: null, privacy_shield_active: false, ui_actions: [],
}, extra);
const reply = (route, kind, voiceMeta, extra = {}) => Object.assign({
  ok: true, route, kind, engine: "offline", signed_in: true, task_text: null, auth_mode: null,
  prefill: null, command: null, payment_mode: null, server_tts: false, voice_meta: voiceMeta,
}, extra);
const WAKE = { ok: true, server_tts: false, voice_meta: meta("Hey! What are we craving today?") };
const NAV_ORDERS = reply("ui", "navigate", meta("Opening your orders.", { ui_actions: [{ action: "OPEN_PANEL", panel: "orders" }] }));
const TASK = (text) => reply("task", "task", meta("", { ui_actions: [{ action: "OPEN_PANEL", panel: "genie" }] }), { task_text: text });

// The request the agent sends for one utterance (context fields default to "nothing pending").
const intentBody = (text, over = {}) => Object.assign(
  { text, panel: "", review: null, awaiting: null, last_reply: "", ui_lang: "en" }, over);

async function awakeAgent(routes, hostOver, envExtra) {
  const t = makeEnv(Object.assign({ "voice/wake": WAKE }, routes), envExtra);
  const h = makeHost(hostOver);
  const agent = createVoiceAgent(t.env);
  agent.setHost(h.host);
  agent.start();
  await t.advance(200);
  agent.wakeNow();
  await t.advance(200);
  assert.equal(agent.getState().state, "awake");
  return Object.assign(t, h, { agent });
}

// ───────── wake word ─────────
test("wake: any greeting followed by Genie, across languages and spellings", () => {
  for (const p of ["Namaste Genie", "Yo Genie", "Hey Genie", "Arre Genie", "Suno Genie", "Oye Genie",
    "Namaskara Genie", "Vanakkam Genie", "Good morning Genie", "Salam Genie", "Genie!", "Good evening Jeanie",
    "\u091c\u0940\u0928\u0940", "Namaste Jini", "hey gini", "yo jeeny", "oye jeannie", "hello genie"]) {
    assert.ok(detectWake(p).matched, `expected wake for "${p}"`);
  }
});

test("wake: command is split from the greeting; greeting-only is flagged", () => {
  assert.deepEqual(detectWake("Arre Genie, 200 mein dosa"), { matched: true, wakeOnly: false, command: "200 mein dosa", index: 1 });
  assert.equal(detectWake("hello genie go to the order section").command, "go to the order section");
  assert.equal(detectWake("Namaste Genie").wakeOnly, true);
  assert.equal(detectWake("Namaste Genie").command, "");
});

test("wake: room chatter and near-miss words do not wake it", () => {
  for (const p of ["can you pass the water please", "I want some green tea", "the gun is gone", "order again please",
    "genuine leather bag", "go now please", "gain some weight",
    "I watched a great movie about a genie last night"]) {
    assert.equal(detectWake(p).matched, false, `unexpected wake for "${p}"`);
  }
  for (const v of ["genie", "jeanie", "geenie", "gini", "jini", "jeeny", "jeannie", "ginnie"]) assert.ok(isWakeToken(v), v);
  for (const v of ["genuine", "gone", "gun", "gain", "green", "giant", "ginger"]) assert.equal(isWakeToken(v), false, v);
  assert.equal(consonantSkeleton("genuine"), "gnn");
  assert.equal(consonantSkeleton("genie"), "gn");
});

test("wake: Hindi-script spellings of Genie are matched by sound, ordinary Hindi words are not", () => {
  assert.equal(latinise("जीनी"), "jini");
  assert.equal(latinise("जिन्नी"), "jinni");
  assert.equal(latinise("कार्ट"), "kart");
  assert.equal(latinise("ज़रा"), "zara");
  assert.equal(latinise("Genie"), "Genie");
  for (const v of ["जीनी", "जिनी", "जीनि", "जेनी", "जिन्नी", "गिनी", "जीनी,", "जीनी।"]) assert.ok(isWakeToken(v), v);
  // जी (respectful "ji"), जीन (gene / jeans), जिन, जिन्न, जनता, जाना, गाना, जीनियस, गिनती
  for (const v of ["जी", "जीन", "जिन", "जिन्न", "जनता", "जाना", "गाना", "जीनियस", "गिनती", "नमस्ते"]) {
    assert.equal(isWakeToken(v), false, v);
  }
  assert.deepEqual(detectWake("नमस्ते जीनी, मेरा कार्ट खोलो"), { matched: true, wakeOnly: false, command: "मेरा कार्ट खोलो", index: 1 });
  assert.equal(detectWake("हे जेनी").wakeOnly, true);
  assert.equal(detectWake("आज मैंने एक फ़िल्म देखी जिसमें जीनी था").matched, false);   // name too late in the sentence
});

test("a reply is read by the voice of the script it is written in", () => {
  assert.equal(speechLocaleFor("Opening your orders."), "en-IN");
  assert.equal(speechLocaleFor("Aapka cart khol raha hoon."), "hi-IN");   // Hinglish: read by the Hindi voice
  assert.equal(speechLocaleFor("आपका कार्ट खोल रहा हूँ।"), "hi-IN");
  assert.equal(speechLocaleFor("Total ₹240, உங்கள் ஆர்டர்"), "ta-IN");
  assert.equal(speechLocaleFor("", "hi-IN"), "hi-IN");
});

// ───────── voice focus (loudness gate supplied by the host) ─────────
test("voice focus: words heard while nobody is close to the microphone are ignored", async () => {
  let close = false;
  const t = await awakeAgent({ "voice/intent": NAV_ORDERS }, { near: () => close });
  t.mic().say("show my orders");
  await t.advance(3000);
  assert.equal(t.calls.filter((c) => c.path === "voice/intent").length, 0);
  assert.equal(t.agent.getState().heard, "");
  close = true;
  t.mic().say("show my orders");
  await t.advance(3000);
  assert.equal(t.calls.filter((c) => c.path === "voice/intent").length, 1);
});

test("voice focus: a host without a loudness gate hears everything", async () => {
  const t = await awakeAgent({ "voice/intent": NAV_ORDERS });
  t.mic().say("show my orders");
  await t.advance(3000);
  assert.equal(t.calls.filter((c) => c.path === "voice/intent").length, 1);
});

// ───────── reading a long reply aloud ─────────
test("speech: a long reply is read in short pieces, cut at sentence ends, losing no words", () => {
  const reply = "Found 5 options for paneer: #1 Kadai Paneer (Regular) from Tadka Cafe 73 · ₹272 · 20–36 min · ★4.5; "
    + "#2 Mysore Masala Dosa (Regular) from Sweet Corner 85 · ₹272 · 14–26 min · ★4.7; #3 Schezwan Fried Rice from Royal Co 19 · ₹228. "
    + "Kya main pehla wala add kar doon? यह बहुत स्वादिष्ट है। Tell me which one you would like and I will add it to your cart right away.";
  const parts = speechChunks(reply, 160);
  assert.ok(parts.length >= 3);
  assert.ok(parts.every((p) => p.length <= 160 && p.trim() === p && p), JSON.stringify(parts));
  assert.equal(parts.join(" ").replace(/\s+/g, " "), reply.replace(/\s+/g, " "));
  assert.match(parts[0], /[;.:?!]$/);                  // a pause the listener expects, not mid-phrase
  assert.deepEqual(speechChunks("Opening your cart.", 160), ["Opening your cart."]);
  assert.deepEqual(speechChunks("   ", 160), []);
  // One unbroken run longer than the limit is still cut (at a space), never dropped.
  const long = Array.from({ length: 60 }, (_, i) => "word" + i).join(" ");
  const cut = speechChunks(long, 80);
  assert.ok(cut.every((p) => p.length <= 80));
  assert.equal(cut.join(" "), long);
});

// ───────── a second microphone reader (the wave meter) must never cost the user their voice ─────────
test("mic clash: 'audio-capture' while the app holds a second mic reader releases it and keeps listening", async () => {
  let readers = 1;
  const released = [];
  const t = await awakeAgent({}, { releaseMic: (why) => { if (!readers) return false; readers = 0; released.push(why); return true; } });
  t.mic().fail("audio-capture");
  await t.advance(1500);
  assert.deepEqual(released, ["audio-capture"]);
  assert.equal(t.agent.getState().active, true);
  assert.ok(t.mic(), "the microphone is listening again");
  assert.equal(t.agent.getState().note, "mic_shared_off");
  // Nothing left to release: a second failure means there really is no microphone.
  t.mic().fail("audio-capture");
  await t.advance(1500);
  assert.deepEqual([t.agent.getState().active, t.agent.getState().note], [false, "no_mic"]);
});

test("mic clash: recogniser sessions that die at once, again and again, release the second reader", async () => {
  const released = [];
  const t = await awakeAgent({}, { releaseMic: (why) => { released.push(why); return true; } });
  for (let i = 0; i < 3; i++) { t.mic().end(); await t.advance(2500); }
  assert.deepEqual(released, ["mic_restarts"]);
  assert.ok(t.mic());
  // A session that ran for a while before its routine timeout is not a clash.
  const calm = await awakeAgent({}, { releaseMic: (why) => { released.push("calm:" + why); return true; } });
  for (let i = 0; i < 4; i++) { await calm.advance(5000); calm.mic().end(); await calm.advance(2500); }
  assert.deepEqual(released, ["mic_restarts"]);
});

test("mic clash: sound at the microphone but no words from the recogniser releases the second reader", async () => {
  const released = [];
  const t = await awakeAgent({}, { releaseMic: (why) => { released.push(why); return true; } });
  const first = t.mic();
  // Someone is talking (the meter hears it) and words arrive: all is well.
  for (let i = 0; i < 30; i++) { t.agent.noteSound(true); if (i % 5 === 0) t.mic().hearing("show me " + i); await t.advance(100); }
  assert.deepEqual(released, []);
  await t.advance(TURN + 200);          // that turn ends and is sent; back to listening
  t.agent.interrupt();
  await t.advance(400);
  // Now the meter hears a voice for two seconds and the recogniser gives nothing at all.
  const before = t.mic();
  for (let i = 0; i < 25; i++) { t.agent.noteSound(true); await t.advance(100); }
  assert.deepEqual(released, ["no_words"]);
  assert.ok(t.mic() && t.mic() !== before, "a fresh recogniser was opened");
  assert.equal(t.agent.getState().note, "mic_shared_off");
  assert.ok(first);
  // Quiet room: silence is not a clash.
  const quiet = await awakeAgent({}, { releaseMic: (why) => { released.push("quiet:" + why); return true; } });
  for (let i = 0; i < 40; i++) { quiet.agent.noteSound(false); await quiet.advance(100); }
  assert.deepEqual(released, ["no_words"]);
});

test("diagnostics: what the microphone and the server last did, for a status line", async () => {
  const t = await awakeAgent({ "voice/intent": NAV_ORDERS });
  assert.equal(t.agent.diagnostics().results, 0);
  t.mic().say("show my orders");
  await t.advance(TURN);
  const d = t.agent.diagnostics();
  assert.equal(d.results, 1);
  assert.equal(d.micOpen, false);                       // Genie is answering
  assert.deepEqual([d.lastServer.path, d.lastServer.ok], ["voice/intent", true]);
  assert.equal(typeof d.lastServer.ms, "number");
  assert.equal(d.lastError, "");
});

// ───────── state machine ─────────
test("start: dormant -> standby, microphone opens, nothing is sent to the server", async () => {
  const t = makeEnv();
  const agent = createVoiceAgent(t.env);
  assert.equal(agent.getState().state, "dormant");
  assert.equal(t.mic(), null);
  agent.start();
  await t.advance(200);
  assert.equal(agent.getState().state, "listening_wake");
  assert.ok(t.mic(), "microphone should be open in standby");
  assert.equal(t.mic().continuous, true);
  assert.equal(t.calls.length, 0);
});

test("standby ignores speech that is not addressed to Genie", async () => {
  const t = makeEnv({ "voice/intent": NAV_ORDERS });
  const agent = createVoiceAgent(t.env);
  agent.setHost(makeHost().host);
  agent.start();
  await t.advance(200);
  t.mic().say("please add two samosas to the cart");
  await t.advance(3000);
  assert.equal(agent.getState().state, "listening_wake");
  assert.equal(t.calls.length, 0);
});

test("greeting only: Genie greets back, the mic is closed while it speaks, then it listens", async () => {
  const t = makeEnv({ "voice/wake": WAKE });
  const agent = createVoiceAgent(t.env);
  agent.setHost(makeHost().host);
  agent.start();
  await t.advance(200);
  t.mic().say("Namaste Genie");
  await t.advance(TURN);
  assert.deepEqual(t.calls[0], { path: "voice/wake", body: { greeting_utterance: "Namaste Genie" } });
  assert.equal(agent.getState().state, "speaking");
  assert.equal(t.mic(), null, "anti-echo: no open microphone while Genie speaks");
  assert.deepEqual(t.spoken, [{ text: "Hey! What are we craving today?", lang: "en-IN" }]);
  t.synth.finish();
  await t.advance(300);
  assert.equal(t.mic(), null, "the mic stays closed for the speaker's tail");
  await t.advance(300);
  assert.equal(agent.getState().state, "awake");
  assert.ok(t.mic(), "microphone reopens for the follow-up");
});

test("one breath: greeting + request skips the greeting and runs the request", async () => {
  const t = makeEnv({ "voice/intent": NAV_ORDERS });
  const h = makeHost({ panel: "Cart" });
  const agent = createVoiceAgent(t.env);
  agent.setHost(h.host);
  agent.start();
  await t.advance(200);
  t.mic().say("Hello Genie, go to the order section");
  await t.advance(TURN);
  assert.deepEqual(t.calls, [{ path: "voice/intent", body: intentBody("go to the order section", { panel: "Cart" }) }]);
  assert.deepEqual(h.log, [["actions", [{ action: "OPEN_PANEL", panel: "orders" }]]]);
  assert.equal(t.spoken[0].text, "Opening your orders.");
  assert.equal(agent.getState().reply, "Opening your orders.");
  t.synth.finish();
  await t.advance(400);
  assert.equal(agent.getState().state, "awake");
});

test("follow-up needs no wake word; a Genie task is handed over and tracked to completion", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("show me veg dosa under 300");
  await s.advance(TURN);
  assert.deepEqual(s.log, [["task", "show me veg dosa under 300"]]);
  assert.equal(s.agent.getState().state, "thinking");
  assert.equal(s.mic(), null);
  assert.equal(s.spoken.length, 0, "the voice layer never narrates a task itself");
  s.agent.setHost(Object.assign({}, s.host, { busy: true }));
  await s.advance(1500);
  assert.equal(s.agent.getState().state, "thinking");
  s.agent.setHost(Object.assign({}, s.host, { busy: true, genieSpeaking: true }));
  assert.equal(s.agent.getState().state, "speaking");
  assert.equal(s.mic(), null, "anti-echo while Genie reads its answer");
  s.agent.setHost(Object.assign({}, s.host, { busy: false, genieSpeaking: true }));
  await s.advance(2000);
  assert.equal(s.agent.getState().state, "speaking");
  s.agent.setHost(s.host);
  await s.advance(300);
  assert.equal(s.agent.getState().state, "speaking", "waits for a quiet moment");
  await s.advance(600);
  assert.equal(s.agent.getState().state, "awake");
  assert.ok(s.mic(), "continuous conversation: mic reopens by itself");
});

test("while awake, a leading 'Genie,' is dropped but the name inside a request is kept", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  const sent = () => s.calls.filter((c) => c.path === "voice/intent").map((c) => c.body.text);
  s.mic().say("Genie, open my orders");
  await s.advance(TURN);
  s.synth.finish();
  await s.advance(400);
  s.mic().say("open the genie chat");
  await s.advance(TURN);
  s.synth.finish();
  await s.advance(400);
  s.mic().say("Genie");                              // just the name again: nothing to do
  await s.advance(TURN);
  assert.deepEqual(sent(), ["open my orders", "open the genie chat"]);
  assert.equal(s.agent.getState().state, "awake");
});

test("a brief gap between thinking and speaking does not reopen the mic", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("add two dosa");
  await s.advance(TURN);
  s.agent.setHost(Object.assign({}, s.host, { busy: true }));
  await s.advance(500);
  s.agent.setHost(s.host);                       // busy just ended
  await s.advance(300);
  s.agent.setHost(Object.assign({}, s.host, { genieSpeaking: true }));   // speech starts a moment later
  await s.advance(2000);
  assert.equal(s.agent.getState().state, "speaking");
  assert.equal(s.mic(), null);
});

test("a task Genie never picks up does not leave the agent stuck", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("anything");
  await s.advance(TURN);
  await s.advance(7000);
  assert.equal(s.agent.getState().state, "thinking");
  await s.advance(1500);
  assert.equal(s.agent.getState().state, "awake");
});

test("barge-in: tapping while it speaks stops the voice, tells Genie, and listens", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  s.mic().say("open my orders");
  await s.advance(TURN);
  assert.equal(s.agent.getState().state, "speaking");
  const cancelsBefore = s.synth.cancels;
  s.agent.toggle();
  assert.equal(s.agent.getState().state, "awake");
  assert.ok(s.synth.cancels > cancelsBefore, "speech was cut off");
  assert.deepEqual(s.log.at(-1), ["interrupt"]);
  await s.advance(400);
  assert.ok(s.mic());
});

test("barge-in discards a reply that was still loading", async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const s = await awakeAgent({ "voice/intent": () => pending });
  s.mic().say("open my orders");
  await s.advance(TURN);
  assert.equal(s.agent.getState().state, "thinking");
  s.agent.toggle();
  release(NAV_ORDERS);
  await s.advance(1000);
  assert.equal(s.agent.getState().state, "awake");
  assert.equal(s.spoken.length, 0);
  assert.ok(!s.log.some((e) => e[0] === "actions"), "a stale reply must not move the UI");
});

test("signed-out: opens sign-in with any dictated details and keeps the request for later", async () => {
  const prefill = { email: "asha@example.com", address: "Koramangala", city: "Bengaluru", lat: 12.93, lng: 77.62, serviceable: true };
  const signIn = reply("ui", "sign_in", meta("You're not signed in yet.", { ui_actions: [{ action: "OPEN_PANEL", panel: "auth" }] }),
    { signed_in: false, auth_mode: "sign_up", prefill, task_text: "show me veg dosa" });
  const s = await awakeAgent({ "voice/intent": signIn }, { signedIn: false });
  s.mic().say("show me veg dosa");
  await s.advance(TURN);
  assert.deepEqual(s.log, [["actions", [{ action: "OPEN_PANEL", panel: "auth" }]], ["auth", "sign_up", prefill, "show me veg dosa"]]);
  assert.equal(s.spoken[0].text, "You're not signed in yet.");
});

test("spoken approval is passed through only when the server says so", async () => {
  const s = await awakeAgent({ "voice/intent": reply("approve", "approve", meta("")) }, { review: "quote", panel: "Genie" });
  s.mic().say("confirm order");
  await s.advance(TURN);
  assert.deepEqual(s.calls.at(-1).body, intentBody("confirm order", { panel: "Genie", review: "quote" }));
  assert.deepEqual(s.log, [["decide", "approve"]]);
  assert.equal(s.agent.getState().state, "thinking");
});

test("sleep: says goodbye and goes back to wake-word standby", async () => {
  const s = await awakeAgent({ "voice/intent": reply("sleep", "sleep", meta("Okay, say Genie when you need me.")) });
  s.mic().say("that's all, go to sleep");
  await s.advance(TURN);
  s.synth.finish();
  await s.advance(400);
  assert.equal(s.agent.getState().state, "listening_wake");
  s.mic().say("add a dosa");
  await s.advance(3000);
  assert.equal(s.calls.filter((c) => c.path === "voice/intent").length, 1, "asleep: needs the wake word again");
});

test("an awake mic falls back to standby after a quiet spell", async () => {
  const s = await awakeAgent({});
  await s.advance(24000);
  assert.equal(s.agent.getState().state, "awake");
  await s.advance(1500);
  assert.equal(s.agent.getState().state, "listening_wake");
});

test("privacy shield: microphone off and nothing heard until it is lifted", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  const live = s.mic();
  s.agent.setShield(true);
  assert.equal(s.agent.getState().shield, true);
  assert.equal(s.mic(), null);
  live.say("my password is hunter2");
  s.agent.hear("my password is hunter2");
  await s.advance(3000);
  assert.equal(s.calls.filter((c) => c.path === "voice/intent").length, 0);
  s.agent.setShield(false);
  await s.advance(300);
  assert.equal(s.agent.getState().state, "listening_wake", "returns to standby, not to a hot mic");
  assert.ok(s.mic());
});

test("microphone permission denied: turns itself off instead of retrying forever", async () => {
  const t = makeEnv();
  const agent = createVoiceAgent(t.env);
  agent.start();
  await t.advance(200);
  const created = t.recognizers.length;
  t.mic().fail("not-allowed");
  await t.advance(10000);
  assert.deepEqual([agent.getState().state, agent.getState().active, agent.getState().note], ["dormant", false, "mic_denied"]);
  assert.equal(t.recognizers.length, created);
});

test("recognizer timeouts restart with a growing delay; a network error is reported", async () => {
  const t = makeEnv();
  const agent = createVoiceAgent(t.env);
  agent.start();
  await t.advance(200);
  t.mic().end();
  await t.advance(200);
  assert.equal(t.mic(), null, "first restart waits 250 ms");
  await t.advance(100);
  assert.ok(t.mic());
  t.mic().end();
  await t.advance(900);
  assert.equal(t.mic(), null, "second restart waits 1 s");
  await t.advance(200);
  assert.ok(t.mic());
  t.mic().fail("network");
  assert.equal(agent.getState().note, "stt_network");
  await t.advance(2100);
  assert.ok(t.mic());
  t.mic().say("hey genie");
  assert.equal(agent.getState().note, "", "note clears once speech is heard again");
});

test("server unreachable: signed-in requests still go to Genie; signed-out opens sign-in", async () => {
  const a = await awakeAgent({});
  a.mic().say("add two dosa");
  await a.advance(TURN);
  assert.deepEqual(a.log, [["task", "add two dosa"]]);
  const b = await awakeAgent({}, { signedIn: false });
  b.mic().say("add two dosa");
  await b.advance(TURN);
  assert.deepEqual(b.log, [["auth", "sign_in", null, "add two dosa"]]);
  assert.equal(b.agent.getState().state, "awake");
});

test("muted: replies are shown but not spoken", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  s.agent.setMuted(true);
  s.mic().say("open my orders");
  await s.advance(TURN);
  assert.equal(s.spoken.length, 0);
  assert.equal(s.agent.getState().reply, "Opening your orders.");
  assert.equal(s.agent.getState().state, "awake");
});

test("a browser that never reports the end of speech cannot strand the agent", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  s.mic().say("open my orders");
  await s.advance(TURN);
  assert.equal(s.agent.getState().state, "speaking");
  await s.advance(8000);                           // onend never fires
  assert.equal(s.agent.getState().state, "awake");
});

test("a Genie reply whose voice never reports its end is stopped so the mic can reopen", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("tell me everything on the menu");
  await s.advance(TURN);
  s.agent.setHost(Object.assign({}, s.host, { busy: true }));
  s.agent.setHost(Object.assign({}, s.host, { genieSpeaking: true }));     // reading starts...
  await s.advance(59000);
  assert.equal(s.agent.getState().state, "speaking");
  assert.ok(!s.log.some((e) => e[0] === "interrupt"));
  await s.advance(2000);                                                   // ...and never ends
  assert.deepEqual(s.log.at(-1), ["interrupt"], "asks the app to stop the reading");
  s.agent.setHost(s.host);                                                 // the app stopped it
  await s.advance(800);
  assert.equal(s.agent.getState().state, "awake");
  assert.ok(s.mic());
  // A normal-length reply is never cut short, and a switched-off orb never interferes.
  s.agent.setHost(Object.assign({}, s.host, { genieSpeaking: true }));
  await s.advance(20000);
  s.agent.setHost(s.host);
  await s.advance(60000);
  s.agent.stop();
  s.agent.setHost(Object.assign({}, s.host, { genieSpeaking: true }));
  await s.advance(120000);
  assert.equal(s.log.filter((e) => e[0] === "interrupt").length, 1);
});

test("Genie's own mic button and typed replies pause the orb's microphone", async () => {
  const s = await awakeAgent({});
  s.agent.setHost(Object.assign({}, s.host, { genieMic: true }));
  assert.equal(s.mic(), null);
  s.agent.setHost(s.host);
  await s.advance(300);
  assert.ok(s.mic());
  s.agent.setHost(Object.assign({}, s.host, { genieSpeaking: true }));   // reply to a typed message
  assert.equal(s.mic(), null);
  assert.equal(s.agent.getState().state, "awake");
});

test("server voice is used when offered, with the browser voice as the fallback", async () => {
  const played = [];
  const withAudio = Object.assign({}, NAV_ORDERS, { server_tts: true });
  const extra = { playAudio: (b64, codec) => { played.push([b64, codec]); return Promise.resolve(); } };
  const t = makeEnv({ "voice/wake": WAKE, "voice/intent": withAudio, "voice/say": { ok: true, audio_base64: "QUJD", codec: "mp3" } }, extra);
  const h = makeHost();
  const agent = createVoiceAgent(t.env);
  agent.setHost(h.host);
  agent.start();
  await t.advance(200);
  agent.wakeNow();
  await t.advance(200);
  t.mic().say("open my orders");
  await t.advance(TURN);
  assert.deepEqual(played, [["QUJD", "mp3"]]);
  assert.equal(t.spoken.length, 0);
  await t.advance(400);
  assert.equal(agent.getState().state, "awake");
  t.routes["voice/say"] = { ok: false, provider: "browser_tts" };
  t.mic().say("open my orders");
  await t.advance(TURN);
  assert.equal(t.spoken.length, 1, "falls back to the browser voice");
});

test("listening language: switching restarts the microphone in that language", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  const english = s.mic();
  assert.equal(english.lang, "en-IN");
  s.agent.setLang("hi-IN");
  assert.equal(s.agent.getState().lang, "hi-IN");
  assert.equal(english.dead, true, "the English recognizer is closed");
  await s.advance(300);
  assert.equal(s.mic().lang, "hi-IN");
  assert.equal(s.agent.getState().state, "awake", "switching language does not end the conversation");
  s.mic().say("जीनी, मेरे ऑर्डर दिखाओ");
  await s.advance(TURN);
  assert.equal(s.calls.at(-1).body.text, "मेरे ऑर्डर दिखाओ");
  // A browser without that language falls back to English instead of going silent.
  s.synth.finish();
  await s.advance(400);
  s.mic().fail("language-not-supported");
  assert.equal(s.agent.getState().lang, "en-IN");
  assert.equal(s.agent.getState().note, "stt_lang_fallback", "the fallback is said, not silent");
  await s.advance(2500);
  assert.equal(s.mic().lang, "en-IN");
});

test("stop, unsupported browsers and destroy", async () => {
  const s = await awakeAgent({});
  s.agent.stop();
  assert.deepEqual([s.agent.getState().state, s.agent.getState().active], ["dormant", false]);
  assert.equal(s.mic(), null);
  await s.advance(5000);
  assert.equal(s.mic(), null);
  const none = createVoiceAgent(Object.assign({}, makeEnv().env, { Recognition: null }));
  assert.equal(none.supported, false);
  none.start();
  assert.deepEqual([none.getState().active, none.getState().note], [false, "unsupported"]);
  const t = makeEnv();
  const agent = createVoiceAgent(t.env);
  let notified = 0;
  const off = agent.subscribe(() => { notified += 1; });
  agent.start();
  assert.ok(notified > 0);
  off();
  agent.destroy();
  await t.advance(5000);
  assert.equal(t.mic(), null);
});

// ═════════ whole sentences, context, commands (voice agent v3) ═════════
const intents = (s) => s.calls.filter((c) => c.path === "voice/intent");
const COMMAND = (cmd, arg, line) => reply("command", "command", meta(line), { command: { cmd, arg: arg ?? null } });
const withLang = (lang, engine = "llm") => (body) => Object.assign(TASK(body.text), {
  engine, voice_meta: meta("", { detected_language: lang, tts_lang: lang === "en-IN" ? "en-IN" : "hi-IN" }) });
// One full Genie turn after a task was handed over: busy, speaks, finishes.
async function genieAnswers(s, over = {}) {
  s.agent.setHost(Object.assign({}, s.host, over, { busy: true }));
  await s.advance(300);
  s.agent.setHost(Object.assign({}, s.host, over, { genieSpeaking: true }));
  await s.advance(300);
  s.agent.setHost(Object.assign({}, s.host, over));
  await s.advance(900);
}

// ───────── 1. end of turn ─────────
test("a long order spoken with pauses arrives as ONE task, and the words show up live", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  const clauses = ["for Rahul paneer and roti, no butter;", "for Priya a masala dosa;", "for Anu two idli with extra sambar;",
    "and for me a filter coffee,", "all under eight hundred rupees"];
  s.mic().hearing("for Rahul");
  await s.advance(300);
  assert.equal(s.agent.getState().heard, "for Rahul", "interim words are shown as they are heard");
  assert.equal(intents(s).length, 0);
  for (const clause of clauses) {
    s.mic().hearing(clause.split(" ").slice(0, 2).join(" "));
    await s.advance(400);
    s.mic().say(clause);
    await s.advance(1000);                      // a breath between clauses, shorter than the silence window
    assert.equal(intents(s).length, 0, "nothing is sent while the user is still talking");
    assert.equal(s.agent.getState().state, "awake");
    assert.ok(s.mic(), "the microphone stays open between clauses");
  }
  assert.equal(s.agent.getState().heard, clauses.join(" "));
  await s.advance(300);                         // now 1.3 s of silence
  assert.deepEqual(intents(s).map((c) => c.body.text), [clauses.join(" ")]);
  assert.deepEqual(s.log, [["task", clauses.join(" ")]]);
});

test("end of turn: interim results keep the turn open and unfinished words are not lost", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("add two masala dosa");
  for (let i = 0; i < 8; i++) {                  // still talking: an interim result every 500 ms
    await s.advance(500);
    s.mic().hearing("and one filter".slice(0, 6 + i));
    assert.equal(intents(s).length, 0);
  }
  s.mic().hearing("and one filter coffee");      // the browser never finalises this one
  await s.advance(1100);
  assert.equal(intents(s).length, 0);
  await s.advance(200);
  assert.deepEqual(intents(s).map((c) => c.body.text), ["add two masala dosa and one filter coffee"]);
});

test("end of turn: a short answer to Genie's question is sent after a shorter pause", async () => {
  const quick = await awakeAgent({ "voice/intent": (body) => TASK(body.text) }, { awaiting: "question" });
  quick.mic().say("the second one");
  await quick.advance(600);
  assert.equal(intents(quick).length, 0);
  await quick.advance(150);
  assert.deepEqual(intents(quick).map((c) => c.body.text), ["the second one"]);
  // More than three words, or no question pending: the normal window applies.
  const long = await awakeAgent({ "voice/intent": (body) => TASK(body.text) }, { awaiting: "question" });
  long.mic().say("the second one but without onions");
  await long.advance(1100);
  assert.equal(intents(long).length, 0);
  const plain = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  plain.mic().say("the second one");
  await plain.advance(1100);
  assert.equal(intents(plain).length, 0);
  await plain.advance(200);
  assert.equal(intents(plain).length, 1);
});

test("end of turn: a very long turn is cut at 25 seconds or 900 characters, and says so", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  for (let i = 0; i < 60; i++) {                 // someone who never pauses
    s.mic().say("and one more plate of idli");
    await s.advance(500);
    if (intents(s).length) break;
  }
  assert.equal(intents(s).length, 1, "the turn is closed by the time limit");
  const sent = intents(s)[0].body.text;
  assert.ok(sent.length <= 900, "the chat accepts at most 1000 characters");
  assert.ok(sent.length > 600);
  assert.ok(sent.endsWith("idli") || sent.endsWith("plate") || /\w$/.test(sent));
  assert.equal(s.agent.getState().note, "heard_trimmed");
  const t = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  t.mic().say(("paneer tikka " + "and garlic naan ".repeat(80)).trim());   // 1290 characters in one go
  await t.advance(50);
  assert.equal(intents(t).length, 1, "no need to wait for silence once the limit is reached");
  const cut = intents(t)[0].body.text;
  assert.ok(cut.length <= 900 && cut.length > 850);
  assert.ok(/(naan|garlic|and)$/.test(cut), "cut at a word boundary: " + cut.slice(-20));
  assert.equal(t.agent.getState().note, "heard_trimmed");
});

test("end of turn: a recognizer restart in mid-sentence does not lose the first half", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  const first = s.mic();
  first.say("for Rahul paneer and roti");
  await s.advance(200);
  first.hearing("and for");
  first.end();                                   // the browser closes the session on its own
  await s.advance(400);
  assert.notEqual(s.mic(), first);
  s.mic().say("Priya a masala dosa");
  await s.advance(TURN);
  assert.deepEqual(intents(s).map((c) => c.body.text), ["for Rahul paneer and roti and for Priya a masala dosa"]);
});

test("end of turn: one breath in standby is still one request, and chatter never piles up", async () => {
  const t = makeEnv({ "voice/wake": WAKE, "voice/intent": (body) => TASK(body.text) });
  const h = makeHost();
  const agent = createVoiceAgent(t.env);
  agent.setHost(h.host);
  agent.start();
  await t.advance(200);
  t.mic().say("so I told him we should leave early");       // not for Genie
  await t.advance(500);
  t.mic().say("hey genie I want");
  await t.advance(800);
  assert.equal(agent.getState().heard, "hey genie I want");
  t.mic().say("two plates of idli and a vada");
  await t.advance(TURN);
  assert.deepEqual(t.calls.map((c) => [c.path, c.body.text]), [["voice/intent", "I want two plates of idli and a vada"]]);
});

// ───────── 2. context ─────────
test("context: what Genie is waiting for, its last line and the app language go with the request", async () => {
  const long = "Which one do you want? ".repeat(30);
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) },
    { panel: "Genie", awaiting: "question", lastReply: long, uiLang: "hinglish" });
  s.mic().say("paneer wala");
  await s.advance(TURN);
  const body = intents(s)[0].body;
  assert.deepEqual(Object.keys(body).sort(), ["awaiting", "last_reply", "panel", "review", "text", "ui_lang"]);
  assert.equal(body.awaiting, "question");
  assert.equal(body.ui_lang, "hinglish");
  assert.equal(body.last_reply.length, 300);
  assert.ok(long.startsWith(body.last_reply));
  // A value the server does not know would be rejected (the request model forbids extras), so it is not sent.
  const odd = await awakeAgent({ "voice/intent": (body) => TASK(body.text) }, { awaiting: "something_new", uiLang: undefined, lastReply: undefined });
  odd.mic().say("add a dosa");
  await odd.advance(TURN);
  assert.deepEqual(intents(odd)[0].body, intentBody("add a dosa"));
});

// ───────── 3. wake ─────────
test("wake: a greeting on its own wakes Genie, a sentence that merely starts with one does not", async () => {
  for (const p of ["hello", "Hello.", "hi", "hey", "Namaste", "hey there", "hello ji", "नमस्ते", "हेलो", "suno",
    "hello genie", "ok genie", "suno genie"]) {
    assert.ok(detectWake(p).matched, `expected wake for "${p}"`);
    assert.equal(detectWake(p).wakeOnly, true, p);
  }
  for (const p of ["hello", "hi", "hey", "namaste", "hey there", "नमस्ते"]) assert.ok(isGreetingOnly(p), p);
  for (const p of ["hello how are you", "hi mom I will call you back", "hey did you see that", "ok", "okay", "yes",
    "there", "hello hello hello hello", "namaste uncle", "high", "hay", "", "hello world"]) {
    assert.equal(isGreetingOnly(p), false, p);
    assert.equal(detectWake(p).matched, false, `unexpected wake for "${p}"`);
  }
  const t = makeEnv({ "voice/wake": WAKE, "voice/intent": NAV_ORDERS });
  const agent = createVoiceAgent(t.env);
  agent.setHost(makeHost().host);
  agent.start();
  await t.advance(200);
  t.mic().say("hello how are you doing today");
  await t.advance(3000);
  assert.equal(t.calls.length, 0);
  assert.equal(agent.getState().state, "listening_wake");
  t.mic().say("Hello");
  await t.advance(TURN);
  assert.deepEqual(t.calls, [{ path: "voice/wake", body: { greeting_utterance: "Hello" } }]);
  assert.equal(agent.getState().state, "speaking");
});

test("wake: once awake, a greeting is an ordinary thing to say, not a wake word", async () => {
  const s = await awakeAgent({ "voice/intent": reply("ui", "chat", meta("I'm Genie.")) });
  s.mic().say("hello");
  await s.advance(TURN);
  assert.deepEqual(intents(s).map((c) => c.body.text), ["hello"]);
});

// ───────── 4. confirmation ─────────
test("confirmation: the server's verdict is the only thing that approves; an unreachable server approves nothing", async () => {
  const yes = await awakeAgent({ "voice/intent": reply("approve", "approve", meta("")) }, { review: "quote", awaiting: "review" });
  yes.mic().say("yes");
  await yes.advance(800);                                  // a short answer: sent after the short pause
  assert.deepEqual(intents(yes)[0].body, intentBody("yes", { review: "quote", awaiting: "review" }));
  assert.deepEqual(yes.log, [["decide", "approve"]]);
  const no = await awakeAgent({ "voice/intent": reply("decline", "decline", meta("")) }, { review: "quote" });
  no.mic().say("no");
  await no.advance(TURN);
  assert.deepEqual(no.log, [["decide", "decline"]]);
  const nearMiss = await awakeAgent({ "voice/intent": (body) => TASK(body.text) }, { review: "quote" });
  nearMiss.mic().say("yes but add a coke");
  await nearMiss.advance(TURN);
  assert.deepEqual(nearMiss.log, [["task", "yes but add a coke"]]);
  // No verdict at all: with a review on screen the words are NOT handed to the chat (that would
  // discard the preview) and nothing is approved.
  const down = await awakeAgent({}, { review: "quote" });
  down.mic().say("yes");
  await down.advance(TURN);
  assert.deepEqual(down.log, []);
  assert.equal(down.agent.getState().state, "awake");
  assert.equal(down.agent.getState().note, "intent_unreachable");
});

// ───────── 5. payment ─────────
test("payment: the chosen mode goes to the app and Genie says it is simulated", async () => {
  const line = "UPI selected. This is a simulated payment, no money moves. Say confirm order to place it, or tap Approve.";
  const s = await awakeAgent({ "voice/intent": reply("payment", "payment", meta(line), { payment_mode: "upi" }) },
    { review: "quote", awaiting: "payment" });
  s.mic().say("UPI");
  await s.advance(800);
  assert.deepEqual(s.log, [["command", "payment", "upi"]]);
  assert.equal(s.spoken[0].text, line);
  assert.equal(s.agent.getState().reply, line);
  s.synth.finish();
  await s.advance(400);
  assert.equal(s.agent.getState().state, "awake");
});

// ───────── 6. commands ─────────
test("commands: layout, chat and language controls are run through the app, then confirmed aloud", async () => {
  const cases = [["make it full screen", "maximize", null], ["minimize", "minimize", null], ["restore", "restore", null],
    ["clear chat", "clear_chat", null], ["new chat", "new_chat", null], ["switch to hindi", "set_language", "hi"],
    ["voice focus on", "voice_focus_on", null], ["voice focus off", "voice_focus_off", null]];
  for (const [said, cmd, arg] of cases) {
    const s = await awakeAgent({ "voice/intent": COMMAND(cmd, arg, "Done.") });
    s.mic().say(said);
    await s.advance(TURN);
    assert.deepEqual(s.log, [["command", cmd, arg ?? undefined]], said);
    assert.equal(s.spoken[0].text, "Done.");
  }
  // A language the app does not have is not "switched to".
  const s = await awakeAgent({ "voice/intent": COMMAND("set_language", "ta", "Switching the app to Tamil.") });
  s.mic().say("switch to tamil");
  await s.advance(TURN);
  assert.deepEqual(s.log, []);
  assert.match(s.spoken[0].text, /not available/);
});

test("commands: 'repeat' re-reads Genie's last reply itself; nothing is sent to the chat", async () => {
  const s = await awakeAgent({ "voice/intent": COMMAND("repeat", null, "There is nothing to repeat yet.") },
    { lastReply: "I found **3 dosas** under ₹300. See https://x.y/z" });
  s.mic().say("say that again");
  await s.advance(TURN);
  assert.deepEqual(s.log, []);
  assert.equal(s.spoken[0].text, "I found 3 dosas under ₹300. See");
  const empty = await awakeAgent({ "voice/intent": COMMAND("repeat", null, "There is nothing to repeat yet.") });
  empty.mic().say("repeat");
  await empty.advance(TURN);
  assert.equal(empty.spoken[0].text, "There is nothing to repeat yet.");
});

// ───────── 7. place my order ─────────
test("checkout: the request is still Genie's task, and the cart is opened as well", async () => {
  const res = reply("task", "task", meta("", { ui_actions: [{ action: "OPEN_PANEL", panel: "genie" }, { action: "OPEN_PANEL", panel: "cart" }] }),
    { task_text: "place my order" });
  const s = await awakeAgent({ "voice/intent": res });
  s.mic().say("place my order");
  await s.advance(TURN);
  assert.deepEqual(s.log, [["actions", [{ action: "OPEN_PANEL", panel: "cart" }]], ["task", "place my order"]]);
  assert.equal(s.agent.getState().state, "thinking");
});

// ───────── 9. robustness ─────────
test("robustness: a request the server never answers cannot leave the agent thinking", async () => {
  const s = await awakeAgent({ "voice/intent": () => new Promise(() => {}) });
  s.mic().say("add two dosa");
  await s.advance(TURN);
  assert.equal(s.agent.getState().state, "thinking");
  await s.advance(11000);
  assert.deepEqual(s.log, []);
  await s.advance(1500);                                   // 12 s: give up on the intent, let Genie try
  assert.deepEqual(s.log, [["task", "add two dosa"]]);
  // ...and a Genie turn that never ends is not waited for forever either.
  s.agent.setHost(Object.assign({}, s.host, { busy: true }));
  await s.advance(58000);
  assert.equal(s.agent.getState().state, "thinking");
  await s.advance(3000);
  assert.equal(s.agent.getState().state, "awake");
  assert.equal(s.agent.getState().note, "thinking_timeout");
  // The greeting request has the same limit.
  const t = makeEnv({ "voice/wake": () => new Promise(() => {}) });
  const agent = createVoiceAgent(t.env);
  agent.setHost(makeHost().host);
  agent.start();
  await t.advance(200);
  t.mic().say("hey genie");
  await t.advance(TURN);
  assert.equal(agent.getState().state, "thinking");
  await t.advance(12500);
  assert.equal(agent.getState().state, "awake");
});

test("robustness: no speech service -> the agent switches itself off and says why", async () => {
  const t = makeEnv({}, { constructThrows: true });
  const agent = createVoiceAgent(t.env);
  agent.start();
  await t.advance(5000);
  assert.deepEqual([agent.getState().active, agent.getState().state, agent.getState().note], [false, "dormant", "stt_unavailable"]);
  assert.equal(t.mic(), null);
});

test("robustness: the mic stays closed between the end of Genie's work and the start of its voice", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("add two dosa");
  await s.advance(TURN);
  s.agent.setHost(Object.assign({}, s.host, { busy: true }));
  await s.advance(500);
  s.agent.setHost(s.host);                                 // work done; the voice has not started yet
  await s.advance(1200);
  assert.equal(s.mic(), null, "a slow-starting voice must not be heard by an open mic");
  assert.notEqual(s.agent.getState().state, "awake");
  s.agent.setHost(Object.assign({}, s.host, { genieSpeaking: true }));
  await s.advance(3000);
  assert.equal(s.agent.getState().state, "speaking");
  assert.equal(s.mic(), null);
  s.agent.setHost(s.host);
  await s.advance(800);
  assert.equal(s.agent.getState().state, "awake");
  assert.ok(s.mic());
  // If Genie never speaks (muted chat, empty reply) the mic reopens after the 1.5 s grace.
  s.mic().say("add one more");
  await s.advance(TURN);
  s.agent.setHost(Object.assign({}, s.host, { busy: true }));
  await s.advance(500);
  s.agent.setHost(s.host);
  await s.advance(1400);
  assert.equal(s.mic(), null);
  await s.advance(200);
  assert.equal(s.agent.getState().state, "awake");
  assert.ok(s.mic());
});

test("robustness: server audio that never ends is stopped before the mic reopens", async () => {
  const events = [];
  const extra = { playAudio: () => { events.push("play"); return new Promise(() => {}); }, stopAudio: () => events.push("stop") };
  const withAudio = Object.assign({}, NAV_ORDERS, { server_tts: true });
  const s = await awakeAgent({ "voice/intent": withAudio, "voice/say": { ok: true, audio_base64: "QUJD", codec: "mp3" } }, {}, extra);
  s.mic().say("open my orders");
  await s.advance(TURN);
  assert.deepEqual(events, ["play"]);
  assert.equal(s.mic(), null);
  const recognizersBefore = s.recognizers.length;
  await s.advance(8000);                                   // the audio element never reports "ended"
  assert.deepEqual(events, ["play", "stop"], "the stuck audio is silenced");
  assert.equal(s.agent.getState().state, "awake");
  assert.ok(s.recognizers.length > recognizersBefore && s.mic(), "and only then does the mic reopen");
});

test("robustness: Hinglish is read by a Hindi voice, and the voice is actually selected", async () => {
  for (const line of ["Aapka cart khol raha hoon.", "Theek hai, zaroorat ho toh Genie bolna.", "Yeh area nahi mila.",
    "Main Genie hoon. Khana dhundhna ho, cart ya orders kholne ho, ya delivery track karni ho, boliye.", "Band kar diya."]) {
    assert.ok(looksHinglish(line), line);
    assert.equal(speechLocaleFor(line, "en-IN"), "hi-IN", line);
  }
  for (const line of ["Opening your orders.", "I found 3 dosas under 300 rupees.", "Paneer Tikka Masala and Dal Makhani are available.",
    "Okay, say Genie when you need me.", "You're not signed in yet.", "The main course is ready to go.", ""]) {
    assert.equal(looksHinglish(line), false, line);
    assert.equal(speechLocaleFor(line, "en-IN"), "en-IN", line);
  }
  const voices = [{ name: "English India", lang: "en-IN" }, { name: "Hindi India", lang: "hi_IN" }, { name: "US", lang: "en-US" }];
  assert.equal(pickVoice(voices, "hi-IN").name, "Hindi India");
  assert.equal(pickVoice(voices, "en-IN").name, "English India");
  assert.equal(pickVoice(voices, "en-GB").name, "English India", "same language, other region");
  assert.equal(pickVoice(voices, "ta-IN"), null);
  assert.equal(pickVoice([], "hi-IN"), null);
  // The server labelled this reply en-IN (offline engine cannot tell Hinglish): the text decides.
  const s = await awakeAgent({ "voice/intent": reply("ui", "navigate", meta("Aapka cart khol raha hoon.")) });
  s.synth.voices = voices;
  s.mic().say("cart kholo");
  await s.advance(TURN);
  assert.deepEqual(s.spoken.at(-1), { text: "Aapka cart khol raha hoon.", lang: "hi-IN" });
  assert.equal(s.synth.last.voice.name, "Hindi India");
});

// ───────── 10. language ─────────
test("language: speaking another language twice makes Genie offer, once, to switch the app", async () => {
  const s = await awakeAgent({ "voice/intent": withLang("hinglish") });
  s.mic().say("mujhe do masala dosa chahiye");
  await s.advance(TURN);
  await genieAnswers(s);
  assert.equal(s.agent.getState().state, "awake");
  assert.equal(s.spoken.length, 0, "one sentence is not a habit");
  s.mic().say("aur ek filter coffee bhi");
  await s.advance(TURN);
  await genieAnswers(s);
  assert.equal(s.spoken.length, 1);
  assert.match(s.spoken[0].text, /Hinglish/);
  assert.equal(s.agent.getState().reply, s.spoken[0].text, "the question is also shown as a caption");
  s.synth.finish();
  await s.advance(400);
  assert.equal(s.agent.getState().state, "awake");
  s.mic().say("haan kar do");
  await s.advance(TURN);
  assert.deepEqual(s.log.filter((e) => e[0] === "command"), [["command", "set_language", "hinglish"]]);
  assert.equal(intents(s).length, 2, "the yes was an answer to the agent, not a request for the server");
  s.synth.finish();
  await s.advance(400);
  // Asked once per session, whatever happens next.
  for (const said of ["ek aur dosa add karo", "aur ek lassi bhi"]) {
    s.mic().say(said);
    await s.advance(TURN);
    await genieAnswers(s);
  }
  assert.equal(s.spoken.length, 2, "only the question and its confirmation were ever spoken");
});

test("language: 'no' keeps the app as it is; anything else is treated as a normal request", async () => {
  const offer = async (answer) => {
    const s = await awakeAgent({ "voice/intent": withLang("hi-IN") });
    for (const said of ["मुझे दो मसाला डोसा चाहिए", "और एक फ़िल्टर कॉफ़ी भी"]) {
      s.mic().say(said);
      await s.advance(TURN);
      await genieAnswers(s);
    }
    assert.match(s.spoken[0].text, /Hindi/);
    s.synth.finish();
    await s.advance(400);
    s.mic().say(answer);
    await s.advance(TURN);
    return s;
  };
  const no = await offer("नहीं");
  assert.deepEqual(no.log.filter((e) => e[0] === "command"), []);
  assert.equal(intents(no).length, 2);
  const other = await offer("ek paneer roll bhi add karo");
  assert.deepEqual(other.log.filter((e) => e[0] === "command"), []);
  assert.deepEqual(intents(other).map((c) => c.body.text).at(-1), "ek paneer roll bhi add karo");
});

test("language: no offer for the same language family, an unavailable language, or while a yes could mean an order", async () => {
  // UI is Hinglish, speech arrives in Hindi script (the hi-IN recognizer writes it that way): same family.
  const same = await awakeAgent({ "voice/intent": withLang("hi-IN") }, { uiLang: "hinglish" });
  // Tamil is not in this app's language list.
  const missing = await awakeAgent({ "voice/intent": withLang("ta-IN") });
  // The offline engine cannot tell English from Hinglish, so "en-IN" is no evidence against a Hinglish UI.
  const offline = await awakeAgent({ "voice/intent": withLang("en-IN", "offline") }, { uiLang: "hinglish" });
  for (const s of [same, missing, offline]) {
    for (const said of ["mujhe do masala dosa chahiye", "aur ek filter coffee bhi", "aur ek lassi bhi"]) {
      s.mic().say(said);
      await s.advance(TURN);
      await genieAnswers(s);
    }
    assert.equal(s.spoken.length, 0);
  }
  // A review is on screen: "yes" must stay unambiguous, so the question waits.
  const review = await awakeAgent({ "voice/intent": withLang("hinglish") }, { review: "quote", awaiting: "review" });
  for (const said of ["mujhe do masala dosa chahiye", "aur ek filter coffee bhi"]) {
    review.mic().say(said);
    await review.advance(TURN);
    await genieAnswers(review, { review: "quote", awaiting: "review" });
  }
  assert.equal(review.spoken.length, 0);
});

test("language: the listening language can be any app language; an unsupported one falls back and says so", async () => {
  const s = await awakeAgent({});
  s.agent.setLang("ta-IN");
  await s.advance(300);
  assert.equal(s.mic().lang, "ta-IN");
  assert.equal(s.mic().interimResults, true);
  s.mic().fail("language-not-supported");
  assert.deepEqual([s.agent.getState().lang, s.agent.getState().note], ["en-IN", "stt_lang_fallback"]);
  await s.advance(2500);
  assert.equal(s.mic().lang, "en-IN");
  assert.equal(s.agent.getState().active, true);
});

test("end of turn: someone who talks slowly but never stops is cut off at 25 seconds", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  for (let i = 0; i < 24; i++) {                 // one short word a second: far below the character limit
    s.mic().say("idli");
    await s.advance(1000);
    assert.equal(intents(s).length, 0, "still inside the limit at " + (i + 1) + " s");
  }
  s.mic().say("idli");
  await s.advance(1000);
  s.mic().say("vada");
  await s.advance(50);
  assert.equal(intents(s).length, 1);
  assert.ok(intents(s)[0].body.text.length < 200);
  assert.equal(s.agent.getState().note, "heard_trimmed");
});

test("anti-echo: words half heard when the mic is closed under the user are dropped, never sent later", async () => {
  // Genie starts reading a reply (to a typed message) while the user is in mid-sentence.
  const a = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  a.mic().say("add two");
  await a.advance(300);
  a.agent.setHost(Object.assign({}, a.host, { genieSpeaking: true }));
  assert.equal(a.mic(), null);
  await a.advance(5000);
  a.agent.setHost(a.host);
  await a.advance(5000);
  assert.equal(intents(a).length, 0);
  // The user presses Genie's own mic button instead.
  const b = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  b.mic().hearing("open my");
  b.agent.setHost(Object.assign({}, b.host, { genieMic: true }));
  await b.advance(5000);
  assert.equal(intents(b).length, 0);
  // The password box gets focus in mid-sentence: what was heard before it is gone too.
  const c = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  c.mic().say("my password is");
  await c.advance(300);
  c.agent.setShield(true);
  await c.advance(300);
  c.agent.setShield(false);
  await c.advance(5000);
  assert.equal(intents(c).length, 0);
  assert.equal(c.agent.getState().state, "listening_wake");
});

test("language: after the user has picked the app language themselves, Genie does not offer another", async () => {
  const s = await awakeAgent({ "voice/intent": withLang("en-IN") });
  const hindi = Object.assign({}, s.host, { uiLang: "hi" });
  s.agent.setHost(hindi);                                  // the user switched the app to Hindi
  for (const said of ["show me veg dosa", "add two of them please", "and one filter coffee"]) {
    s.mic().say(said);
    await s.advance(TURN);
    await genieAnswers(s, { uiLang: "hi" });
  }
  assert.equal(s.spoken.length, 0);
});

// ───────── 27 Dec (afternoon): the name itself must wake it; listening must stay on ─────────
test("wake: the ways a recogniser really writes 'Hey Genie' and 'Jinn' wake it; similar names do not", () => {
  // "Hey Genie" said quickly comes back as one word; "Genie" clipped comes back as Jean / Gin / Jinn.
  for (const p of ["hygiene", "Hygiene.", "hey jean", "hey gin", "hi jin", "hello jinn", "ok gene", "jinn", "djinn",
    "Djinni", "जिन्न", "हे जिन", "hey jeanie", "a genie"]) {
    assert.ok(detectWake(p).matched, `expected wake for "${p}"`);
  }
  assert.equal(detectWake("hygiene show me pizza").command, "show me pizza");
  assert.equal(detectWake("hey jean open my cart").command, "open my cart");
  for (const p of ["hey john", "hey jane", "hi joan", "gone", "join", "the food hygiene rating is bad", "jeans", "hey you",
    "gin and tonic please"]) {
    assert.equal(detectWake(p).matched, false, `unexpected wake for "${p}"`);
  }
});

test("wake: when the recogniser's first guess misses the name, its other guesses are checked", async () => {
  const t = makeEnv({ "voice/wake": WAKE, "voice/intent": NAV_ORDERS });
  const agent = createVoiceAgent(t.env);
  agent.setHost(makeHost().host);
  agent.start();
  await t.advance(200);
  assert.ok(t.mic().maxAlternatives >= 3, "more than one guess must be requested");
  const guesses = Object.assign([{ transcript: "Jimmy show my orders" }, { transcript: "genie show my orders" }], { isFinal: true });
  t.mic().onresult({ resultIndex: 0, results: [guesses] });
  await t.advance(TURN);
  assert.deepEqual(t.calls.map((c) => [c.path, c.body.text]), [["voice/intent", "show my orders"]]);
});

test("listening stays on: a recogniser that goes quiet without ending is replaced", async () => {
  const t = await awakeAgent({}, {}, { keepAwake: true });
  const first = t.mic();
  await t.advance(50000);                       // no result, no error, no end: Chrome can do this
  assert.equal(t.agent.getState().state, "awake");
  assert.ok(first.dead, "the silent session was let go");
  assert.ok(t.mic() && t.mic() !== first, "a fresh session is listening");
  // A session that keeps producing words is left alone.
  const second = t.mic();
  for (let i = 0; i < 6; i++) { second.hearing("show me " + "paneer ".repeat(i + 1)); await t.advance(600); }
  assert.equal(t.mic(), second);
});

test("phone (tap to talk): after Genie answers, it listens again without a tap, and rests after silence", async () => {
  const t = makeEnv({ "voice/wake": WAKE, "voice/intent": NAV_ORDERS }, { tapToTalk: true, keepAwake: true });
  const h = makeHost();
  const agent = createVoiceAgent(t.env);
  agent.setHost(h.host);
  agent.start();
  await t.advance(400);
  assert.equal(agent.getState().state, "awake");        // the tap that started it opens the mic
  t.mic().say("show my orders");
  t.mic().end();                                         // a phone session ends when you stop talking
  await t.advance(400);
  assert.equal(agent.getState().state, "speaking");
  t.synth.finish();
  await t.advance(900);
  assert.equal(agent.getState().state, "awake", "listening again with no tap");
  assert.ok(t.mic(), "the microphone is open again");
  t.mic().end();                                         // nothing was said: the phone closes the session
  await t.advance(400);
  assert.equal(agent.getState().state, "listening_wake", "rests until the next tap");
  assert.equal(t.mic(), null);
});
