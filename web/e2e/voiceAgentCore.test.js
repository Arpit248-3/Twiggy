// Unit tests for the voice agent controller (web/src/voiceAgentCore.js).
// Everything outside the controller is faked: microphone, speaker, clock, server and host app.
//
//   node --test e2e/voiceAgentCore.test.js        (from the web/ folder)
import assert from "node:assert/strict";
import test from "node:test";
import { createVoiceAgent, detectWake, isWakeToken, consonantSkeleton, latinise, speechLocaleFor } from "../src/voiceAgentCore.js";

// ───────── fakes ─────────
function makeEnv(routes = {}, extra = {}) {
  const timers = [];
  let now = 0, nextId = 0;
  const recognizers = [];
  class FakeRecognition {
    constructor() { this.started = false; this.dead = false; recognizers.push(this); }
    start() { if (env.startThrows) throw new Error("busy"); this.started = true; }
    abort() { this.dead = true; }
    stop() { this.dead = true; }
    say(text) {
      if (this.onresult) this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
    }
    fail(code) { if (this.onerror) this.onerror({ error: code }); this.end(); }
    end() { this.dead = true; if (this.onend) this.onend(); }
  }
  const spoken = [];
  class FakeUtterance { constructor(text) { this.text = text; } }
  const synth = {
    current: null, cancels: 0,
    cancel() { this.cancels += 1; this.current = null; },
    speak(u) { this.current = u; spoken.push({ text: u.text, lang: u.lang }); },
    getVoices() { return []; },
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
  prefill: null, server_tts: false, voice_meta: voiceMeta,
}, extra);
const WAKE = { ok: true, server_tts: false, voice_meta: meta("Hey! What are we craving today?") };
const NAV_ORDERS = reply("ui", "navigate", meta("Opening your orders.", { ui_actions: [{ action: "OPEN_PANEL", panel: "orders" }] }));
const TASK = (text) => reply("task", "task", meta("", { ui_actions: [{ action: "OPEN_PANEL", panel: "genie" }] }), { task_text: text });

async function awakeAgent(routes, hostOver) {
  const t = makeEnv(Object.assign({ "voice/wake": WAKE }, routes));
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
  assert.equal(speechLocaleFor("Aapka cart khol raha hoon."), "en-IN");
  assert.equal(speechLocaleFor("आपका कार्ट खोल रहा हूँ।"), "hi-IN");
  assert.equal(speechLocaleFor("Total ₹240, உங்கள் ஆர்டர்"), "ta-IN");
  assert.equal(speechLocaleFor("", "hi-IN"), "hi-IN");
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
  await t.advance(500);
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
  await t.advance(10);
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
  await t.advance(10);
  assert.deepEqual(t.calls, [{ path: "voice/intent", body: { text: "go to the order section", panel: "Cart", review: null } }]);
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
  await s.advance(10);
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
  await s.advance(10);
  s.synth.finish();
  await s.advance(400);
  s.mic().say("open the genie chat");
  await s.advance(10);
  s.synth.finish();
  await s.advance(400);
  s.mic().say("Genie");                              // just the name again: nothing to do
  await s.advance(100);
  assert.deepEqual(sent(), ["open my orders", "open the genie chat"]);
  assert.equal(s.agent.getState().state, "awake");
});

test("a brief gap between thinking and speaking does not reopen the mic", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("add two dosa");
  await s.advance(10);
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
  await s.advance(7000);
  assert.equal(s.agent.getState().state, "thinking");
  await s.advance(1500);
  assert.equal(s.agent.getState().state, "awake");
});

test("barge-in: tapping while it speaks stops the voice, tells Genie, and listens", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  s.mic().say("open my orders");
  await s.advance(10);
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
  await s.advance(10);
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
  await s.advance(10);
  assert.deepEqual(s.log, [["actions", [{ action: "OPEN_PANEL", panel: "auth" }]], ["auth", "sign_up", prefill, "show me veg dosa"]]);
  assert.equal(s.spoken[0].text, "You're not signed in yet.");
});

test("spoken approval is passed through only when the server says so", async () => {
  const s = await awakeAgent({ "voice/intent": reply("approve", "approve", meta("")) }, { review: "quote", panel: "Genie" });
  s.mic().say("confirm order");
  await s.advance(10);
  assert.deepEqual(s.calls.at(-1).body, { text: "confirm order", panel: "Genie", review: "quote" });
  assert.deepEqual(s.log, [["decide", "approve"]]);
  assert.equal(s.agent.getState().state, "thinking");
});

test("sleep: says goodbye and goes back to wake-word standby", async () => {
  const s = await awakeAgent({ "voice/intent": reply("sleep", "sleep", meta("Okay, say Genie when you need me.")) });
  s.mic().say("that's all, go to sleep");
  await s.advance(10);
  s.synth.finish();
  await s.advance(400);
  assert.equal(s.agent.getState().state, "listening_wake");
  s.mic().say("add a dosa");
  await s.advance(100);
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
  await s.advance(500);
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
  await a.advance(10);
  assert.deepEqual(a.log, [["task", "add two dosa"]]);
  const b = await awakeAgent({}, { signedIn: false });
  b.mic().say("add two dosa");
  await b.advance(10);
  assert.deepEqual(b.log, [["auth", "sign_in", null, "add two dosa"]]);
  assert.equal(b.agent.getState().state, "awake");
});

test("muted: replies are shown but not spoken", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  s.agent.setMuted(true);
  s.mic().say("open my orders");
  await s.advance(10);
  assert.equal(s.spoken.length, 0);
  assert.equal(s.agent.getState().reply, "Opening your orders.");
  assert.equal(s.agent.getState().state, "awake");
});

test("a browser that never reports the end of speech cannot strand the agent", async () => {
  const s = await awakeAgent({ "voice/intent": NAV_ORDERS });
  s.mic().say("open my orders");
  await s.advance(10);
  assert.equal(s.agent.getState().state, "speaking");
  await s.advance(8000);                           // onend never fires
  assert.equal(s.agent.getState().state, "awake");
});

test("a Genie reply whose voice never reports its end is stopped so the mic can reopen", async () => {
  const s = await awakeAgent({ "voice/intent": (body) => TASK(body.text) });
  s.mic().say("tell me everything on the menu");
  await s.advance(10);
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
  await t.advance(10);
  assert.deepEqual(played, [["QUJD", "mp3"]]);
  assert.equal(t.spoken.length, 0);
  await t.advance(400);
  assert.equal(agent.getState().state, "awake");
  t.routes["voice/say"] = { ok: false, provider: "browser_tts" };
  t.mic().say("open my orders");
  await t.advance(10);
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
  await s.advance(10);
  assert.equal(s.calls.at(-1).body.text, "मेरे ऑर्डर दिखाओ");
  // A browser without that language falls back to English instead of going silent.
  s.synth.finish();
  await s.advance(400);
  s.mic().fail("language-not-supported");
  assert.equal(s.agent.getState().lang, "en-IN");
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
