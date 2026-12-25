// Voice agent controller — framework-free on purpose.
//
// This file is plain JavaScript (types live in voiceAgentCore.d.ts) so the whole state machine runs
// unmodified in a browser or under `node --test`, with a fake microphone, fake speaker, fake clock
// and fake server. React only adapts it (useVoiceAgent.ts).
//
// What it owns: wake-word detection, the 5-state machine, the recognizer lifecycle, anti-echo,
// barge-in, timeouts and the privacy shield. What it never owns: understanding a request (the
// server decides, POST /api/voice/intent) and doing a task (the host hands the text to the app's
// real Genie pipeline). There is no command keyword list here.

// ───────────────────────────── wake detection (pure) ─────────────────────────────
// Any greeting works: we only look for the assistant's name, "Genie", and its speech-recognition
// spellings inside the first few words, by sound (consonant skeleton) and edit distance.
const WAKE_ROOT = "genie";
const ADDRESS_WINDOW = 4; // "Genie" must be among the first N words (ignores room chatter)
const GENIE_PREFIX = /^(ge|gi|je|ji)/;

// Devanagari -> rough Latin sounds. Hindi speech recognition writes "Genie" as जीनी, जिनी, जेनी,
// जिन्नी ...; reading those by sound lets them go through the same check as Latin spellings. This is
// a table of the script's letters, not a list of words.
const DEVANAGARI = /[\u0900-\u097F]/;
const VIRAMA = "\u094D";
const NUKTA = "\u093C";
const DEVA_CONSONANT = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v",
  "श": "sh", "ष": "sh", "स": "s", "ह": "h", "ळ": "l",
};
const DEVA_NUKTA = { "ज": "z", "फ": "f", "क": "q", "ड": "r", "ढ": "rh" };
const DEVA_VOWEL = {
  "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
  "ऋ": "ri", "ऑ": "o", "ऍ": "e",
};
const DEVA_MATRA = {
  "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
  "ृ": "ri", "ॉ": "o", "ॅ": "e",
};
const DEVA_MARK = { "ं": "n", "ँ": "n", "ः": "h" };

export function latinise(word) {
  const chars = Array.from(String(word || "").normalize("NFC"));
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (DEVA_CONSONANT[c] !== undefined) {
      let sound = DEVA_CONSONANT[c];
      if (chars[i + 1] === NUKTA) { sound = DEVA_NUKTA[c] || sound; i += 1; }
      out += sound;
      const next = chars[i + 1];
      if (next === VIRAMA) i += 1;                                   // no vowel: a consonant cluster
      else if (next !== undefined && DEVA_MATRA[next] !== undefined) { out += DEVA_MATRA[next]; i += 1; }
      else if (next !== undefined) out += "a";                       // inherent vowel; silent at word end
    } else if (DEVA_VOWEL[c] !== undefined) out += DEVA_VOWEL[c];
    else if (DEVA_MARK[c] !== undefined) out += DEVA_MARK[c];
    else out += c;
  }
  return out;
}

// Which voice should read this text? Decided by the script it is written in.
const SCRIPT_LOCALES = [
  ["hi-IN", 0x0900, 0x097F], ["bn-IN", 0x0980, 0x09FF], ["pa-IN", 0x0A00, 0x0A7F], ["gu-IN", 0x0A80, 0x0AFF],
  ["ta-IN", 0x0B80, 0x0BFF], ["te-IN", 0x0C00, 0x0C7F], ["kn-IN", 0x0C80, 0x0CFF], ["ml-IN", 0x0D00, 0x0D7F],
];

export function speechLocaleFor(text, fallback) {
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    for (const [locale, lo, hi] of SCRIPT_LOCALES) {
      if (code >= lo && code <= hi) return locale;
    }
  }
  return fallback || "en-IN";
}

function tokenize(s) {
  return String(s || "").trim().split(/\s+/).filter(Boolean);
}

function stripPunct(t) {
  // Keep letters, numbers AND combining marks so Devanagari vowel signs survive.
  return t.replace(/^[^\p{L}\p{N}\p{M}]+|[^\p{L}\p{N}\p{M}]+$/gu, "");
}

export function consonantSkeleton(word) {
  let s = String(word || "").toLowerCase().replace(/[^a-z]/g, "");
  if (!s) return "";
  s = s
    .replace(/ph/g, "f").replace(/gh/g, "g").replace(/(ee|ea|ei|ie|iy)/g, "i")
    .replace(/(oo|ou)/g, "u").replace(/(.)\1+/g, "$1");
  // No final de-dup: removing vowels must not merge consonants that were apart ("genuine" -> gnn).
  return s[0] + s.slice(1).replace(/[aeiouy]/g, "");
}

export function damerauLevenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, dp[i - 2][j - 2] + 1);
      dp[i][j] = v;
    }
  }
  return dp[m][n];
}

export function isWakeToken(token) {
  const t = stripPunct(String(token || ""));
  if (!t) return false;
  const lower = (DEVANAGARI.test(t) ? latinise(t) : t).toLowerCase();
  if (!/^[gj]/.test(lower)) return false; // "Genie" is heard with a g/j onset
  const norm = "g" + lower.slice(1);
  if (Math.abs(norm.length - WAKE_ROOT.length) > 3) return false;
  if (damerauLevenshtein(norm, WAKE_ROOT) <= 1) return true; // genie, jeanie, geenie
  // Looser spellings (gini, jini, jeeny, jeannie) need a genie-like start, a vowel ending and the
  // same consonant skeleton, so gone / gun / gain / green / genuine do not wake it.
  return GENIE_PREFIX.test(lower) && /[aeiouy]$/.test(lower)
    && consonantSkeleton(norm) === consonantSkeleton(WAKE_ROOT)
    && damerauLevenshtein(norm, WAKE_ROOT) <= 3;
}

export function detectWake(utterance) {
  const tokens = tokenize(utterance);
  const window = Math.min(ADDRESS_WINDOW, tokens.length);
  for (let i = 0; i < window; i++) {
    if (isWakeToken(tokens[i])) {
      const rest = tokens.slice(i + 1);
      const command = rest.join(" ").replace(/^[\s,.!-]+/, "").trim();
      const substantive = rest.filter((w) => stripPunct(w).length > 2);
      const wakeOnly = command.length === 0 || substantive.length === 0;
      return { matched: true, wakeOnly, command: wakeOnly ? "" : command, index: i };
    }
  }
  return { matched: false, wakeOnly: false, command: "", index: -1 };
}

// ───────────────────────────── controller ─────────────────────────────
export const VOICE_STATES = ["dormant", "listening_wake", "awake", "thinking", "speaking"];

const AWAKE_IDLE_MS = 25000;   // silence before an awake mic returns to wake-word standby
const SETTLE_MS = 700;         // quiet time after Genie finishes before the mic reopens
const TASK_START_MS = 8000;    // if Genie never starts on a handed-over task, stop waiting
const POST_SPEECH_MS = 350;    // let the speaker's tail die before the mic reopens (anti-echo)
const AFTER_ABORT_MS = 150;    // a recognizer needs a beat after abort() before a new one starts
const GENIE_SPEECH_MAX_MS = 60000; // some voices never report the end of a long reply: stop waiting
const BACKOFF_MS = [250, 1000, 2000];

const NO_HOST = {
  signedIn: false, panel: "", busy: false, genieSpeaking: false, genieMic: false, review: null,
  runTask() {}, interrupt() {}, decide() {}, openAuth() {}, applyActions() {},
};

export function createVoiceAgent(env) {
  const supported = !!(env && env.Recognition);
  const later = (fn, ms) => env.setTimeout(fn, ms);
  const cancel = (id) => { if (id !== null && id !== undefined) env.clearTimeout(id); };
  const clock = () => (env.now ? env.now() : Date.now());

  let host = NO_HOST;
  let snap = {
    state: "dormant", active: false, shield: false, muted: false,
    heard: "", reply: "", note: "", lang: (env && env.lang) || "en-IN",
  };
  const subs = new Set();
  let destroyed = false;
  let turn = 0;                 // bumps on every new turn / interruption; stale async work checks it

  let rec = null, recStartedAt = 0, restartTimer = null, backoff = 0, lastAbortAt = -1e9;
  let ownSpeaking = false, speechToken = null, speechGuard = null, afterSpeechTimer = null;
  let task = null, settleTimer = null, taskStartTimer = null, idleTimer = null, genieSpeechTimer = null;

  function set(patch) {
    let changed = false;
    for (const k in patch) if (snap[k] !== patch[k]) { changed = true; break; }
    if (!changed) return;
    snap = Object.assign({}, snap, patch);
    subs.forEach((fn) => { try { fn(); } catch (e) { /* a listener must not break the agent */ } });
  }

  // ── microphone: on only while we are waiting to hear the user, never while anything speaks ──
  function micWanted() {
    return snap.active && !destroyed && !snap.shield && !ownSpeaking
      && !host.genieSpeaking && !host.genieMic
      && (snap.state === "listening_wake" || snap.state === "awake");
  }

  function nextBackoff() {
    const ms = BACKOFF_MS[Math.min(backoff, BACKOFF_MS.length - 1)];
    backoff += 1;
    return ms;
  }

  function scheduleRec(delay) {
    cancel(restartTimer);
    restartTimer = later(() => {
      restartTimer = null;
      if (micWanted() && !rec) startRec();
    }, delay);
  }

  function startRec() {
    let r;
    try { r = new env.Recognition(); } catch (e) { set({ note: "stt_unavailable" }); return; }
    r.lang = snap.lang;
    r.continuous = true;
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => { if (rec === r) onResult(e); };
    r.onerror = (e) => { if (rec === r) onRecError(e && e.error); };
    r.onend = () => {
      if (rec !== r) return;
      rec = null;
      if (clock() - recStartedAt > 4000) backoff = 0;   // it ran fine; this is a routine timeout
      if (micWanted()) scheduleRec(nextBackoff());
    };
    rec = r;
    recStartedAt = clock();
    try { r.start(); } catch (e) {
      rec = null;
      if (micWanted()) scheduleRec(nextBackoff());
    }
  }

  function stopRec() {
    cancel(restartTimer);
    restartTimer = null;
    const r = rec;
    if (!r) return;
    rec = null;
    lastAbortAt = clock();
    try { r.onresult = null; r.onerror = null; r.onend = null; r.abort(); } catch (e) { /* already stopped */ }
  }

  function syncMic() {
    if (!micWanted()) { stopRec(); return; }
    if (rec || restartTimer !== null) return;
    scheduleRec(Math.max(0, AFTER_ABORT_MS - (clock() - lastAbortAt)));
  }

  function onRecError(code) {
    if (code === "not-allowed" || code === "service-not-allowed") deactivate("mic_denied");
    else if (code === "audio-capture") deactivate("no_mic");
    else if (code === "network") { backoff = BACKOFF_MS.length - 1; set({ note: "stt_network" }); }
    else if (code === "language-not-supported" && snap.lang !== "en-IN") set({ lang: "en-IN" });
    // "no-speech" and "aborted" are routine: onend restarts the recognizer.
  }

  function onResult(e) {
    const results = (e && e.results) || [];
    let text = "";
    for (let i = (e && e.resultIndex) || 0; i < results.length; i++) {
      const r = results[i];
      if (r && r.isFinal && r[0] && r[0].transcript) text += r[0].transcript + " ";
    }
    text = text.trim();
    if (!text) return;
    backoff = 0;
    if (snap.note) set({ note: "" });
    hear(text);
  }

  // ── state ──
  function clearIdle() { cancel(idleTimer); idleTimer = null; }

  function armIdle() {
    clearIdle();
    idleTimer = later(() => {
      idleTimer = null;
      if (snap.active && snap.state === "awake" && !task) go("listening_wake");
    }, AWAKE_IDLE_MS);
  }

  function go(state) {
    if (state === "awake") armIdle(); else clearIdle();
    set({ state });
    syncMic();
  }

  function deactivate(note) {
    turn += 1;
    cancelSpeech();
    stopTask();
    clearIdle();
    cancel(genieSpeechTimer); genieSpeechTimer = null;
    set({ active: false, state: "dormant", note: note || "" });
    syncMic();
  }

  // ── hearing ──
  function hear(text) {
    if (!snap.active || snap.shield) return;
    if (snap.state === "listening_wake") {
      const w = detectWake(text);
      if (!w.matched) return;                       // not addressed to Genie: ignore completely
      set({ heard: text, reply: "" });
      if (w.wakeOnly) greet(text); else command(w.command);
      return;
    }
    if (snap.state !== "awake") return;             // thinking / speaking: nothing is heard
    // Already awake: only a leading "Genie, ..." / "Hey Genie ..." is an address to strip. The name
    // later in the sentence ("open the Genie chat") is part of the request.
    const w = detectWake(text);
    const cmd = w.matched && w.index <= 1 ? w.command : text;
    set({ heard: text });
    if (!cmd) { armIdle(); return; }
    command(cmd);
  }

  function greet(utterance) {
    const my = ++turn;
    go("thinking");
    env.fetchJson("voice/wake", { greeting_utterance: String(utterance).slice(0, 160) })
      .then((res) => {
        if (my !== turn) return;
        const vm = (res && res.voice_meta) || {};
        say(vm.spoken_reply || "", vm, my, "awake", res);
      })
      .catch(() => { if (my === turn) go("awake"); });
  }

  function command(text) {
    const my = ++turn;
    stopTask();
    set({ reply: "" });
    go("thinking");
    env.fetchJson("voice/intent", { text: String(text).slice(0, 1000), panel: host.panel || "", review: host.review || null })
      .then((res) => { if (my === turn) act(res, text, my); })
      .catch(() => { if (my === turn) withoutServer(text); });
  }

  // The intent endpoint could not be reached: the safest useful thing is to let Genie try.
  function withoutServer(text) {
    if (host.signedIn) { startTask(() => host.runTask(text)); return; }
    try { host.openAuth("sign_in", null, text); } catch (e) { /* host problem: stay usable */ }
    go("awake");
  }

  function act(res, text, my) {
    if (!res || res.ok === false) { withoutServer(text); return; }
    const vm = res.voice_meta || {};
    if (res.route === "task") { startTask(() => host.runTask(res.task_text || text)); return; }
    if (res.route === "approve" || res.route === "decline") { startTask(() => host.decide(res.route)); return; }
    try { host.applyActions(Array.isArray(vm.ui_actions) ? vm.ui_actions : []); } catch (e) { /* keep talking */ }
    if (res.auth_mode) {
      try { host.openAuth(res.auth_mode, res.prefill || null, res.task_text || null); } catch (e) { /* keep talking */ }
    }
    say(vm.spoken_reply || "", vm, my, res.route === "sleep" ? "listening_wake" : "awake", res);
  }

  // ── a task handed to Genie: follow its progress through the host's busy / speaking flags ──
  function stopTask() {
    task = null;
    cancel(settleTimer); settleTimer = null;
    cancel(taskStartTimer); taskStartTimer = null;
  }

  function startTask(run) {
    stopTask();
    task = { sawBusy: false };
    go("thinking");
    try { run(); } catch (e) { stopTask(); go("awake"); return; }
    taskStartTimer = later(() => {
      taskStartTimer = null;
      if (task && !task.sawBusy) { stopTask(); if (snap.active) go("awake"); }
    }, TASK_START_MS);
    watchTask();
  }

  function watchTask() {
    if (!task) return;
    if (host.busy || host.genieSpeaking) task.sawBusy = true;
    if (host.genieSpeaking) { cancel(settleTimer); settleTimer = null; go("speaking"); return; }
    if (host.busy) { cancel(settleTimer); settleTimer = null; go("thinking"); return; }
    if (!task.sawBusy || settleTimer !== null) return;
    settleTimer = later(() => {
      settleTimer = null;
      if (!task) return;
      if (host.busy || host.genieSpeaking) { watchTask(); return; }
      stopTask();
      if (snap.active) go("awake");                 // follow-up without the wake word
    }, SETTLE_MS);
  }

  // ── speaking (the mic is off for the whole utterance plus a short tail) ──
  function pickVoice(lang) {
    try {
      const voices = env.synth.getVoices ? env.synth.getVoices() : [];
      const want = String(lang || "en-IN").toLowerCase();
      return voices.find((v) => String(v.lang).toLowerCase() === want)
        || voices.find((v) => String(v.lang).toLowerCase().slice(0, 2) === want.slice(0, 2)) || null;
    } catch (e) { return null; }
  }

  function browserSpeak(text, lang, finish) {
    if (!env.synth || !env.Utterance) { finish(); return; }
    try {
      const u = new env.Utterance(text);
      u.lang = lang || "en-IN";
      const voice = pickVoice(u.lang);
      if (voice) u.voice = voice;
      u.onend = finish;
      u.onerror = finish;
      env.synth.cancel();
      env.synth.speak(u);
    } catch (e) { finish(); }
  }

  function cancelSpeech() {
    speechToken = null;
    cancel(speechGuard); speechGuard = null;
    cancel(afterSpeechTimer); afterSpeechTimer = null;
    if (!ownSpeaking) return;
    ownSpeaking = false;
    try { if (env.synth) env.synth.cancel(); } catch (e) { /* nothing was playing */ }
    try { if (env.stopAudio) env.stopAudio(); } catch (e) { /* nothing was playing */ }
  }

  function say(text, vm, my, nextState, res) {
    const proceed = () => { if (my === turn) go(snap.active ? nextState : "dormant"); };
    set({ reply: text || "" });
    if (!text || snap.muted) { proceed(); return; }
    const token = {};
    speechToken = token;
    ownSpeaking = true;
    go("speaking");
    const finish = () => {
      if (speechToken !== token) return;            // already finished or interrupted
      speechToken = null;
      cancel(speechGuard); speechGuard = null;
      afterSpeechTimer = later(() => {
        afterSpeechTimer = null;
        ownSpeaking = false;
        proceed();
        syncMic();
      }, POST_SPEECH_MS);
    };
    // Some browsers never fire `onend` for long text: never let that strand the agent.
    speechGuard = later(finish, Math.min(30000, 5000 + text.length * 90));
    const lang = (vm && vm.tts_lang) || "en-IN";
    if (res && res.server_tts && host.signedIn && env.playAudio) {
      env.fetchJson("voice/say", { text, language: (vm && vm.detected_language) || "en-IN" })
        .then((out) => {
          if (speechToken !== token) return undefined;
          if (!out || !out.ok || !out.audio_base64) throw new Error("no_audio");
          return env.playAudio(out.audio_base64, out.codec || "wav").then(finish);
        })
        .catch(() => { if (speechToken === token) browserSpeak(text, lang, finish); });
    } else {
      browserSpeak(text, lang, finish);
    }
  }

  // ── public API ──
  function start() {
    if (destroyed || snap.active) return;
    if (!supported) { set({ note: "unsupported" }); return; }
    backoff = 0;
    set({ active: true, note: "", heard: "", reply: "" });
    go("listening_wake");
  }

  function interrupt() {
    turn += 1;
    cancelSpeech();
    stopTask();
    try { host.interrupt(); } catch (e) { /* host problem: stay usable */ }
    if (snap.active) go("awake");
  }

  function wakeNow() {
    if (!snap.active) start();
    if (!snap.active) return;
    turn += 1;
    cancelSpeech();
    stopTask();
    go("awake");
  }

  function toggle() {
    if (!snap.active) { start(); return; }
    if (snap.state === "thinking" || snap.state === "speaking") { interrupt(); return; }
    if (snap.state === "listening_wake") { wakeNow(); return; }
    go("listening_wake");
  }

  function setMuted(muted) {
    const m = !!muted;
    if (m && ownSpeaking) {
      const wasTurn = turn;
      cancelSpeech();
      if (wasTurn === turn && snap.state === "speaking" && !task) go("awake");
    }
    set({ muted: m });
  }

  function setShield(on) {
    const s = !!on;
    if (snap.shield === s) return;
    set({ shield: s });
    if (!s && snap.active && snap.state === "awake") go("listening_wake"); // back to standby, not a hot mic
    else syncMic();
  }

  function setLang(lang) {
    if (!lang || snap.lang === lang) return;
    set({ lang });
    stopRec();
    syncMic();
  }

  // Genie reads its own replies. If the browser never reports that the reading ended, the mic
  // would stay closed for good, so after a generous limit we ask the app to stop the reading.
  function watchGenieSpeech(wasSpeaking) {
    if (!host.genieSpeaking || !snap.active) { cancel(genieSpeechTimer); genieSpeechTimer = null; return; }
    if (wasSpeaking && genieSpeechTimer !== null) return;
    cancel(genieSpeechTimer);
    genieSpeechTimer = later(() => {
      genieSpeechTimer = null;
      if (host.genieSpeaking && snap.active) { try { host.interrupt(); } catch (e) { /* stay usable */ } }
    }, GENIE_SPEECH_MAX_MS);
  }

  function setHost(next) {
    const wasSpeaking = host.genieSpeaking;
    host = Object.assign({}, NO_HOST, next);
    watchGenieSpeech(wasSpeaking);
    watchTask();
    syncMic();
  }

  function destroy() {
    destroyed = true;
    turn += 1;
    cancelSpeech();
    stopTask();
    clearIdle();
    cancel(genieSpeechTimer); genieSpeechTimer = null;
    stopRec();
    subs.clear();
  }

  return {
    supported,
    getState: () => snap,
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
    setHost, start, stop: () => deactivate(""), toggle, wakeNow, interrupt,
    setMuted, setShield, setLang, hear, destroy,
  };
}
