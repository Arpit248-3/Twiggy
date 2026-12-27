// Voice agent controller — framework-free on purpose.
//
// This file is plain JavaScript (types live in voiceAgentCore.d.ts) so the whole state machine runs
// unmodified in a browser or under `node --test`, with a fake microphone, fake speaker, fake clock
// and fake server. React only adapts it (useVoiceAgent.ts).
//
// What it owns: wake detection, end-of-turn detection (when has the user finished the sentence?),
// the 5-state machine, the recognizer lifecycle, anti-echo, barge-in, timeouts and the privacy
// shield. What it never owns: understanding a request (the server decides, POST /api/voice/intent,
// including whether words are consent to an order) and doing a task (the host hands the text to
// the app's real Genie pipeline). The only word lists here are the greetings that wake it, a few
// function words used to pick a Hindi voice for Hinglish, and yes/no for its own question about
// the app language.

// ───────────────────────────── wake detection (pure) ─────────────────────────────
// Two ways to wake it:
//  1. The assistant's name, "Genie", in any speech-recognition spelling, inside the first few
//     words, matched by sound (consonant skeleton) and edit distance. Any greeting may precede it.
//  2. A greeting on its own ("hello", "hi", "hey", "namaste"), when the WHOLE utterance is nothing
//     but that greeting (at most three words).
// Trade-off of (2), accepted on purpose: people do not remember a wake name, but they do say
// hello, so a plain "hello" has to work. The cost is false wakes: a "hi" or "hello" said to
// someone else in the room, or on a phone call, wakes it too. What limits the damage: the turn is
// judged only after the speaker pauses, and anything longer than a bare greeting ("hello, how are
// you") does not wake it; a false wake costs one greeting request and one spoken line, sends no
// audio or other text anywhere, and the mic falls back to standby after 25 quiet seconds. "ok",
// "yes" and other everyday one-word replies are deliberately NOT greetings.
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

// Hindi written in Latin letters ("Aapka cart khol raha hoon") sounds wrong in an English voice.
// It is recognised by Hindi function words that are not also English words ("main", "do", "to",
// "the", "par", "is" are left out on purpose). Two of them making up at least 15% of the words, or
// one in a line of up to three words, is enough. This picks a voice; it decides nothing else.
const HINGLISH_WORDS = new Set(("hai hain nahi nahin kya aap aapka aapke aapki mein hoon hun raha rahi rahe karo "
  + "kijiye kariye bolo boliye bolna chahiye aur bhi yeh woh abhi theek thik haan mera meri mere apna apni liye wala "
  + "wali gaya gayi diya dunga dungi kholo khol dikhao kitna kitne kaise kahan kyun lekin phir agar toh tum tumhara "
  + "hamara bataiye batao khana chalo accha achha zaroor zaroorat bilkul namaste dhanyavaad shukriya kuch bahut "
  + "thoda jaldi wapas band karna karni karne karenge karta karti hota hoti milega mila mili nahi chahte chahta "
  + "pehle baad saath bhar dijiye lijiye dekh sakta sakti sakte gaye hue hui").split(" "));

export function looksHinglish(text) {
  const words = String(text || "").toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (!words.length) return false;
  let hits = 0;
  for (const w of words) if (HINGLISH_WORDS.has(w)) hits += 1;
  return words.length <= 3 ? hits >= 1 : hits >= 2 && hits / words.length >= 0.15;
}

export function speechLocaleFor(text, fallback) {
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    for (const [locale, lo, hi] of SCRIPT_LOCALES) {
      if (code >= lo && code <= hi) return locale;
    }
  }
  if (looksHinglish(s)) return "hi-IN";
  return fallback || "en-IN";
}

// The installed voice for a locale: exact tag first ("hi-IN", also written "hi_IN"), then the same
// language in another region. null when the browser has none (it then uses its default voice).
/**
 * Cut a reply into pieces a browser voice can read reliably. Chrome stops a long utterance after
 * about fifteen seconds and then never reports that it ended; short pieces avoid that. Cuts fall
 * at sentence ends where possible, else at a comma, else at a space. No word is dropped.
 */
export function speechChunks(text, max) {
  const limit = Math.max(40, Number(max) || 160);
  const words = String(text || "").replace(/\s+/g, " ").trim();
  if (!words) return [];
  const out = [];
  let rest = words;
  while (rest.length > limit) {
    const window_ = rest.slice(0, limit + 1);
    let cut = -1;
    for (const ends of [/[.!?;:\u0964](?=\s)/g, /,(?=\s)/g]) {
      let m, last = -1;
      while ((m = ends.exec(window_)) !== null) if (m.index < limit) last = m.index + 1;
      if (last >= Math.min(40, limit / 2)) { cut = last; break; }
    }
    if (cut < 0) cut = window_.lastIndexOf(" ", limit);
    if (cut <= 0) cut = limit;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function pickVoice(voices, lang) {
  const tag = (v) => String((v && v.lang) || "").toLowerCase().replace("_", "-");
  const want = String(lang || "en-IN").toLowerCase();
  const list = Array.from(voices || []);
  return list.find((v) => tag(v) === want) || list.find((v) => tag(v).slice(0, 2) === want.slice(0, 2)) || null;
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

// How a token sounds next to the name: "full" (genie, jini, jeannie, djinni), "clipped" (the name with
// its ending swallowed: jean, gin, jin, jinn, djinn), or "" (something else). All by sound, no word list.
function nameSound(token) {
  const t = stripPunct(String(token || ""));
  if (!t) return "";
  const lower = (DEVANAGARI.test(t) ? latinise(t) : t).toLowerCase().replace(/^dj/, "j"); // "djinn" is "jinn"
  if (!/^[gj]/.test(lower)) return ""; // "Genie" is heard with a g/j onset
  const norm = "g" + lower.slice(1);
  if (Math.abs(norm.length - WAKE_ROOT.length) > 3) return "";
  if (damerauLevenshtein(norm, WAKE_ROOT) <= 1) return "full"; // genie, jeanie, geenie
  if (!GENIE_PREFIX.test(lower) || consonantSkeleton(norm) !== consonantSkeleton(WAKE_ROOT)) return "";
  // Looser spellings (gini, jini, jeeny, jeannie) need a genie-like start, a vowel ending and the
  // same consonant skeleton, so gone / gun / gain / green / genuine do not wake it.
  if (/[aeiouy]$/.test(lower) && damerauLevenshtein(norm, WAKE_ROOT) <= 3) return "full";
  return norm.length <= WAKE_ROOT.length ? "clipped" : "";
}

export function isWakeToken(token) {
  return nameSound(token) === "full";
}

// "Hey Genie" said in one breath is often written as ONE word ("hygiene"). Only the first word of an
// utterance is read this way: a greeting syllable glued to something that sounds like the name.
const FUSED_GREETING = /^(?:hey|hy|hi|he|hai)(?=[gj])/;
function isFusedWake(token) {
  const lower = stripPunct(String(token || "")).toLowerCase();
  const rest = lower.replace(FUSED_GREETING, "");
  return rest !== lower && nameSound(rest) === "full";
}

// Greetings that wake the assistant when nothing else is said, and words that may trail them.
const GREETINGS = new Set(["hello", "helo", "hullo", "hallo", "hi", "hii", "hiya", "hey", "heya", "namaste", "namaskar",
  "namaskara", "namaskaram", "vanakkam", "suno", "suniye",
  "नमस्ते", "नमस्कार", "हेलो", "हैलो", "हेल्लो", "हाय", "हाई", "हे", "सुनो", "सुनिए"]);
const GREETING_TAIL = new Set(["there", "ji", "जी"]);
// Words that lead into a name ("ok Genie", "a genie", "arre Genie"). After one of these, or as the whole
// utterance, a clipped name (jean, gin, jinn) counts as the name; in a sentence it does not ("gin and tonic").
const NAME_LEAD = new Set(["ok", "okay", "a", "o", "oh", "oye", "the", "are", "arre", "अरे", "ओ", "ओके"]);
const GREETING_MAX_WORDS = 3;

export function isGreetingOnly(utterance) {
  const words = tokenize(utterance).map((t) => stripPunct(t).toLowerCase()).filter(Boolean);
  if (!words.length || words.length > GREETING_MAX_WORDS) return false;
  if (new Set(words).size !== words.length) return false;          // "hello hello hello": someone testing a mic
  return words.some((w) => GREETINGS.has(w)) && words.every((w) => GREETINGS.has(w) || GREETING_TAIL.has(w));
}

// Standby: is this addressed to the assistant? Its name, or a greeting on its own.
export function detectWake(utterance) {
  const named = detectName(utterance);
  if (named.matched) return named;
  if (isGreetingOnly(utterance)) return { matched: true, wakeOnly: true, command: "", index: -1 };
  return named;
}

// The name only. Used while already awake, where "hello" is just something the user said.
export function detectName(utterance) {
  const tokens = tokenize(utterance);
  const window = Math.min(ADDRESS_WINDOW, tokens.length);
  for (let i = 0; i < window; i++) {
    const sound = nameSound(tokens[i]);
    const before = i > 0 ? stripPunct(tokens[i - 1]).toLowerCase() : "";
    const clippedName = sound === "clipped" && (tokens.length === 1 || GREETINGS.has(before) || NAME_LEAD.has(before));
    if (sound === "full" || clippedName || (i === 0 && isFusedWake(tokens[i]))) {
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

const REC_QUIET_MS = 45000;    // a recogniser silent this long (no result, no end) is replaced
const AWAKE_IDLE_MS = 25000;   // silence before an awake mic returns to wake-word standby
const SETTLE_MS = 700;         // quiet time after Genie finishes speaking before the mic reopens
const NO_SPEECH_GRACE_MS = 1500; // Genie finished working but its voice has not started yet: keep the mic closed this long
const TASK_START_MS = 8000;    // if Genie never starts on a handed-over task, stop waiting
const POST_SPEECH_MS = 350;    // let the speaker's tail die before the mic reopens (anti-echo)
const AFTER_ABORT_MS = 150;    // a recognizer needs a beat after abort() before a new one starts
const GENIE_SPEECH_MAX_MS = 60000; // some voices never report the end of a long reply: stop waiting
const BACKOFF_MS = [250, 1000, 2000];
const MIC_DEAF_MS = 2000;      // sound at the mic this long with no recognised word: suspect a mic clash
const MIC_QUICK_ENDS = 3;      // this many recogniser sessions in a row that died within 4 s, wordless
// End of turn: the user has finished speaking when nothing new (not even an interim word) arrived for
// EOT_MS. The browser's own "final" results end at every short pause, so they are only pieces.
const EOT_MS = 1200;
const EOT_SHORT_MS = 700;      // a bare wake word, or up to SHORT_ANSWER_WORDS words answering Genie's question
const SHORT_ANSWER_WORDS = 3;
const TURN_MAX_MS = 25000;     // one turn never runs longer than this ...
const TURN_MAX_CHARS = 900;    // ... or than this (/api/chat and /api/voice/intent reject more than 1000)
const SERVER_TIMEOUT_MS = 12000; // /api/voice/intent and /api/voice/wake: give up and fall back
const THINKING_MAX_MS = 60000; // "thinking" can never last longer than this, whatever the app does
const SERVER_VOICE_MAX_CHARS = 240; // /api/voice/say accepts no more
const REPEAT_MAX_CHARS = 800;
const LAST_REPLY_MAX = 300;    // context sent with a request (the server's limit)
const LANG_MIN_WORDS = 3;      // fewer words say too little about which language someone speaks
const AWAITING = ["review", "second", "payment", "question", "confirm"];

const NO_HOST = {
  signedIn: false, panel: "", busy: false, genieSpeaking: false, genieMic: false, review: null,
  awaiting: null, lastReply: "", uiLang: "en", languages: [],
  runTask() {}, interrupt() {}, decide() {}, openAuth() {}, applyActions() {}, uiCommand() {},
};

function joinText(a, b) {
  return (String(a || "") + " " + String(b || "")).replace(/\s+/g, " ").trim();
}

function wordCount(text) {
  return tokenize(text).length;
}

function trimToWords(text, limit) {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit + 1);
  const at = cut.lastIndexOf(" ");
  return (at > limit / 2 ? cut.slice(0, at) : text.slice(0, limit)).trim();
}

// Genie's reply as it should be read aloud again: no markdown, links or stray symbols.
function readable(text) {
  return String(text || "").replace(/https?:\/\/\S+|\bwww\.\S+/g, " ").replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/[*_`#>~]/g, " ").replace(/\s+/g, " ").trim();
}

// Answers to the agent's OWN question ("Switch the app to Hindi?"). Never used for orders: consent
// to an order is decided by the server from its own vocabulary.
const YES = new Set(["yes", "yeah", "yep", "ok", "okay", "sure", "do it", "switch", "yes switch", "switch it",
  "haan", "han", "haan ji", "ji haan", "kar do", "haan kar do", "theek hai", "badal do",
  "हाँ", "हां", "जी", "जी हाँ", "जी हां", "कर दो", "हाँ कर दो", "हां कर दो", "ठीक है", "बदल दो"]);
const NO = new Set(["no", "nope", "no thanks", "not now", "nahi", "nahin", "mat karo", "rehne do",
  "नहीं", "मत करो", "रहने दो"]);

function yesOrNo(text) {
  const said = tokenize(text).map((t) => stripPunct(t).toLowerCase())
    .filter((w) => w && w !== "please" && w !== "genie").join(" ");
  return YES.has(said) ? "yes" : NO.has(said) ? "no" : null;
}

// "hi-IN" / "hinglish" (what the server reports) -> app language code; and the family used to
// decide whether two codes are "the same language" for the purpose of offering a switch.
function appLangOf(detected) {
  const d = String(detected || "");
  return d === "hinglish" ? "hinglish" : d.slice(0, 2).toLowerCase();
}
const langFamily = (code) => (code === "hinglish" ? "hi" : code);

export function createVoiceAgent(env) {
  const supported = !!(env && env.Recognition);
  const tapToTalk = !!(env && env.tapToTalk);
  const keepAwake = !!(env && env.keepAwake);
  // Phone (tap to talk): after Genie answers it listens again by itself; it rests (waits for a tap)
  // only when a listening session ends with nothing said. env.relisten === false restores tap-every-time.
  const relisten = !(env && env.relisten === false);
  const idleState = () => (tapToTalk && !relisten ? "listening_wake" : "awake");
  const later = (fn, ms) => env.setTimeout(fn, ms);
  const cancel = (id) => { if (id !== null && id !== undefined) env.clearTimeout(id); };
  const clock = () => (env.now ? env.now() : Date.now());
  const eotMs = (env && typeof env.eotMs === "number" && env.eotMs > 0) ? env.eotMs : EOT_MS;
  const eotShortMs = (env && typeof env.eotShortMs === "number" && env.eotShortMs > 0) ? env.eotShortMs : EOT_SHORT_MS;

  let host = NO_HOST;
  let snap = {
    state: "dormant", active: false, shield: false, muted: false,
    heard: "", reply: "", note: "", lang: (env && env.lang) || "en-IN",
  };
  const subs = new Set();
  let destroyed = false;
  let turn = 0;                 // bumps on every new turn / interruption; stale async work checks it

  let rec = null, recStartedAt = 0, restartTimer = null, quietTimer = null, backoff = 0, lastAbortAt = -1e9;
  let ownSpeaking = false, speechToken = null, speechGuard = null, afterSpeechTimer = null;
  let task = null, settleTimer = null, taskStartTimer = null, idleTimer = null, genieSpeechTimer = null;
  let buf = null, eotTimer = null;        // the turn being heard: { text, interim, since }
  let thinkTimer = null;
  // What the microphone and the server last did (diagnostics()), and the signs of a mic clash:
  // the app may hold a second reader of the microphone (the wave meter). On some devices the
  // speech recogniser then hears nothing. Three signs, each handled by asking the host to let go
  // of its reader (host.releaseMic): an "audio-capture" error, sessions that die at once again
  // and again, and sound at the microphone for two seconds without a single recognised word.
  const stats = { results: 0, lastResultAt: null, lastError: "", lastServer: null };
  let quickEnds = 0, loudMs = 0, lastSoundAt = null;
  let liveUtterance = null;
  // Listening-language offer: asked at most once per page load.
  let langSeen = { code: null, count: 0 }, langOffer = null, langAsked = false, question = null;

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
      && (tapToTalk ? snap.state === "awake" : (snap.state === "listening_wake" || snap.state === "awake"));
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

  function releaseShared(why) {
    if (typeof host.releaseMic !== "function") return false;
    let let_go = false;
    try { let_go = host.releaseMic(why) === true; } catch (e) { let_go = false; }
    if (let_go) { quickEnds = 0; loudMs = 0; set({ note: "mic_shared_off" }); }
    return let_go;
  }

  function resetMic() {
    stopRec();
    syncMic();
  }

  // The host's meter reports, a few times a second, whether it hears a voice-level sound.
  function noteSound(loud) {
    const now = clock();
    const dt = lastSoundAt === null ? 0 : Math.min(now - lastSoundAt, 250);
    lastSoundAt = now;
    if (!rec || !micWanted()) { loudMs = 0; return; }
    if (!loud) { loudMs = Math.max(0, loudMs - dt / 2); return; }
    loudMs += dt;
    if (loudMs >= MIC_DEAF_MS && (stats.lastResultAt === null || now - stats.lastResultAt >= MIC_DEAF_MS)) {
      loudMs = 0;
      if (releaseShared("no_words")) resetMic();
    }
  }

  // Standby only: a recogniser's first guess for "Genie ..." is often another word ("Jimmy ..."), with
  // the right one second or third. Take the first guess that is addressed to Genie; else the top one.
  function bestGuess(res) {
    const top = res && res[0] && res[0].transcript;
    if (!top || snap.state !== "listening_wake") return top || "";
    const sofar = buf ? buf.text : "";
    for (let k = 0; k < res.length; k++) {
      const guess = res[k] && res[k].transcript;
      if (guess && detectWake(joinText(sofar, guess)).matched) return guess;
    }
    return top;
  }

  // A session can stop producing results without ever ending (seen in Chrome after a while). With
  // no result for this long, and no sentence in progress, it is replaced by a fresh one.
  function armQuiet(r) {
    cancel(quietTimer);
    quietTimer = tapToTalk ? null : later(() => {
      quietTimer = null;
      if (rec !== r || buf || !micWanted()) return;
      stopRec();
      scheduleRec(AFTER_ABORT_MS);
    }, REC_QUIET_MS);
  }

  function startRec() {
    let r;
    let gotResult = false;
    // No speech service at all: switch off cleanly (a note explains why) instead of looking alive.
    try { r = new env.Recognition(); } catch (e) { deactivate("stt_unavailable"); return; }
    let finalsSeen = 0;           // results of THIS session already taken as final (never taken twice)
    r.lang = snap.lang;
    r.continuous = !tapToTalk;
    r.interimResults = true;      // interim words tell us the user is still talking (end-of-turn detection)
    r.maxAlternatives = 4;        // in standby the name is looked for in every guess, not only the first
    r.onresult = (e) => {
      if (rec !== r) return;
      gotResult = true;
      armQuiet(r);
      stats.results += 1;
      stats.lastResultAt = clock();
      quickEnds = 0;
      loudMs = 0;
      const results = (e && e.results) || [];
      let finals = "", interim = "";
      for (let i = Math.max(0, (e && e.resultIndex) || 0); i < results.length; i++) {
        const res = results[i];
        const words = bestGuess(res);
        if (!words) continue;
        if (!res.isFinal) interim += words + " ";
        else if (i >= finalsSeen) { finals += words + " "; finalsSeen = i + 1; }
      }
      onHeard(finals.trim(), interim.trim());
    };
    r.onerror = (e) => { if (rec === r) onRecError(e && e.error); };
    r.onend = () => {
      if (rec !== r) return;
      rec = null;
      cancel(quietTimer); quietTimer = null;
      // The session closed with words it never finalised: keep them, the sentence may continue.
      if (buf && buf.interim) { buf.text = joinText(buf.text, buf.interim); buf.interim = ""; }
      if (clock() - recStartedAt > 4000) backoff = 0;   // it ran fine; this is a routine timeout
      quickEnds = !gotResult && clock() - recStartedAt <= 4000 ? quickEnds + 1 : 0;
      if (tapToTalk) {
        const captured = buf ? joinText(buf.text, buf.interim) : "";
        if (captured) { endTurn(false); return; }
        if (snap.active && snap.state === "awake") go("listening_wake");
        return;
      }
      if (quickEnds >= MIC_QUICK_ENDS) { quickEnds = 0; releaseShared("mic_restarts"); }
      if (micWanted()) scheduleRec(nextBackoff());
    };
    rec = r;
    recStartedAt = clock();
    armQuiet(r);
    try { r.start(); } catch (e) {
      rec = null;
      if (micWanted()) scheduleRec(nextBackoff());
    }
  }

  function stopRec() {
    cancel(restartTimer);
    restartTimer = null;
    cancel(quietTimer);
    quietTimer = null;
    const r = rec;
    if (!r) return;
    rec = null;
    lastAbortAt = clock();
    try { r.onresult = null; r.onerror = null; r.onend = null; r.abort(); } catch (e) { /* already stopped */ }
  }

  function syncMic(immediate) {
    if (!micWanted()) {
      // The mic is being closed under the user (Genie started speaking, its own mic button, the
      // privacy shield ...): whatever was half heard is dropped, never sent later.
      dropTurn();
      stopRec();
      return;
    }
    if (rec || restartTimer !== null) return;
    const wait = Math.max(0, AFTER_ABORT_MS - (clock() - lastAbortAt));
    if (immediate && wait === 0) startRec();
    else scheduleRec(wait);
  }

  function onRecError(code) {
    if (code && code !== "no-speech" && code !== "aborted") stats.lastError = String(code);
    // A phone browser may refuse a microphone start that no tap asked for. If the mic has already
    // worked in this session that is not a refused permission: rest until the next tap.
    if ((code === "not-allowed" || code === "service-not-allowed") && tapToTalk && stats.results > 0) {
      if (snap.active && snap.state === "awake") go("listening_wake");
    } else if (code === "not-allowed" || code === "service-not-allowed") deactivate("mic_denied");
    // The microphone could not be opened. If the app holds a second reader, that may be why:
    // let go of it and try again before deciding there is no microphone.
    else if (code === "audio-capture") { if (!releaseShared("audio-capture")) deactivate("no_mic"); }
    else if (code === "network") { backoff = BACKOFF_MS.length - 1; set({ note: "stt_network" }); }
    // The browser cannot recognise this language: listen in English instead, and say so.
    else if (code === "language-not-supported" && snap.lang !== "en-IN") set({ lang: "en-IN", note: "stt_lang_fallback" });
    // "no-speech" and "aborted" are routine: onend restarts the recognizer.
  }

  function onHeard(finals, interim) {
    if (!finals && !interim) return;
    // Voice focus: the host may supply a loudness gate. Words that arrive while nobody has been
    // close to the microphone (another person across the room, a TV) are not taken as a request.
    if (typeof host.near === "function" && host.near() === false) return;
    backoff = 0;
    if (snap.note && snap.note !== "mic_shared_off") set({ note: "" });
    take(finals, interim);
  }

  // ── state ──
  function clearIdle() { cancel(idleTimer); idleTimer = null; }

  function armIdle() {
    clearIdle();
    if (keepAwake && !tapToTalk) return;
    idleTimer = later(() => {
      idleTimer = null;
      if (snap.active && snap.state === "awake" && !task) go("listening_wake");
    }, AWAKE_IDLE_MS);
  }

  function go(state, immediate) {
    if (state !== snap.state) dropTurn();
    if (state === "awake") armIdle(); else clearIdle();
    // "thinking" is always bounded: a request that is never answered, or an app that stays busy
    // for ever, must not leave the orb spinning with the microphone closed.
    if (state !== "thinking") { cancel(thinkTimer); thinkTimer = null; }
    else if (thinkTimer === null) {
      thinkTimer = later(() => {
        thinkTimer = null;
        if (snap.state !== "thinking") return;
        turn += 1;
        stopTask();
        set({ note: "thinking_timeout" });
        go(snap.active ? idleState() : "dormant");
      }, THINKING_MAX_MS);
    }
    if (state === "dormant" || (!tapToTalk && state === "listening_wake")) question = null;
    set({ state });
    syncMic(!!immediate);
  }

  function deactivate(note) {
    turn += 1;
    cancelSpeech();
    stopTask();
    clearIdle();
    dropTurn();
    question = null;
    cancel(thinkTimer); thinkTimer = null;
    cancel(genieSpeechTimer); genieSpeechTimer = null;
    set({ active: false, state: "dormant", note: note || "" });
    syncMic();
  }

  // ── hearing: collect the pieces of one turn, act when the user has stopped talking ──
  function dropTurn() {
    buf = null;
    cancel(eotTimer); eotTimer = null;
  }

  function armEot(ms) {
    cancel(eotTimer);
    eotTimer = later(() => { eotTimer = null; endTurn(false); }, ms);
  }

  // A known short-answer moment: Genie asked something (or a review is on screen) and the reply
  // so far is a few words ("the second one", "UPI", "yes"). No need to wait the full window.
  function shortAnswer(text) {
    return wordCount(text) <= SHORT_ANSWER_WORDS && !!(host.awaiting || host.review || question);
  }

  function take(finals, interim) {
    if (!snap.active || snap.shield) return;
    const standby = snap.state === "listening_wake";
    if (!standby && snap.state !== "awake") return;    // thinking / speaking: nothing is heard
    if (!buf) buf = { text: "", interim: "", since: null };
    if (finals) buf.text = joinText(buf.text, finals);
    buf.interim = interim || "";
    const heard = joinText(buf.text, buf.interim);
    if (standby) {
      const w = detectWake(heard);
      if (!w.matched) {
        // Not (or no longer) addressed to Genie. A finished sentence is forgotten at once, so
        // room chatter never accumulates and never reaches the server.
        cancel(eotTimer); eotTimer = null;
        buf.since = null;
        if (finals) dropTurn();
        return;
      }
      if (buf.since === null) buf.since = clock();
      set({ heard, reply: "" });
      armEot(w.wakeOnly ? eotShortMs : eotMs);
    } else {
      if (buf.since === null) buf.since = clock();
      clearIdle();                                     // mid-sentence is not "quiet"
      set({ heard });
      armEot(shortAnswer(heard) ? eotShortMs : eotMs);
    }
    if (heard.length >= TURN_MAX_CHARS || clock() - buf.since >= TURN_MAX_MS) endTurn(true);
  }

  function endTurn(capped) {
    const b = buf;
    dropTurn();
    if (!b || !snap.active || snap.shield) return;
    const whole = joinText(b.text, b.interim);
    const text = trimToWords(whole, TURN_MAX_CHARS);
    const note = capped || text.length < whole.length ? "heard_trimmed" : snap.note;
    if (snap.state === "listening_wake") {
      const w = detectWake(text);
      if (!w.matched) return;                       // not addressed to Genie: ignore completely
      set({ heard: text, reply: "", note });
      if (w.wakeOnly) greet(text); else command(w.command);
      return;
    }
    if (snap.state !== "awake") return;
    // Already awake: only a leading "Genie, ..." / "Hey Genie ..." is an address to strip. The name
    // later in the sentence ("open the Genie chat") is part of the request.
    const w = detectName(text);
    const cmd = w.matched && w.index <= 1 ? w.command : text;
    set({ heard: text, note });
    if (!cmd) { armIdle(); return; }
    if (answerQuestion(cmd)) return;
    command(cmd);
  }

  // Console / test aid: feed text as if the microphone had heard it as one finished piece.
  function hear(text) {
    take(String(text || "").trim(), "");
  }

  // ── the server (always bounded in time) ──
  function callServer(path, body) {
    return new Promise((resolve, reject) => {
      let open = true;
      const began = clock();
      const record = (ok) => { stats.lastServer = { path, ok, ms: clock() - began }; };
      const timer = later(() => { if (open) { open = false; record(false); reject(new Error("timeout")); } }, SERVER_TIMEOUT_MS);
      const done = (fn, ok) => (value) => { if (!open) return; open = false; cancel(timer); record(ok); fn(value); };
      let pending;
      try { pending = Promise.resolve(env.fetchJson(path, body)); } catch (e) { pending = Promise.reject(e); }
      pending.then(done(resolve, true), done(reject, false));
    });
  }

  function greet(utterance) {
    const my = ++turn;
    go("thinking");
    callServer("voice/wake", { greeting_utterance: String(utterance).slice(0, 160) })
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
    // Context so a short answer to Genie's own question is understood. Values the server's request
    // model would reject are never sent (it forbids unknown fields and values).
    const body = {
      text: String(text).slice(0, 1000),
      panel: host.panel || "",
      review: host.review || null,
      awaiting: AWAITING.indexOf(host.awaiting) >= 0 ? host.awaiting : null,
      last_reply: String(host.lastReply || "").replace(/\s+/g, " ").trim().slice(0, LAST_REPLY_MAX),
      ui_lang: String(host.uiLang || "en").slice(0, 12),
    };
    callServer("voice/intent", body)
      .then((res) => { if (my === turn) act(res, text, my); })
      .catch(() => { if (my === turn) withoutServer(text); });
  }

  // The intent endpoint could not be reached: the safest useful thing is to let Genie try.
  function withoutServer(text) {
    if (host.signedIn && host.review) {
      // ... except with a review on screen. Whether these words approve it is the server's call
      // alone, and handing them to the chat as a request would discard the preview.
      set({ note: "intent_unreachable" });
      go("awake");
      return;
    }
    if (host.signedIn) { startTask(() => host.runTask(text)); return; }
    try { host.openAuth("sign_in", null, text); } catch (e) { /* host problem: stay usable */ }
    go("awake");
  }

  function act(res, text, my) {
    if (!res || res.ok === false) { withoutServer(text); return; }
    const vm = res.voice_meta || {};
    const actions = Array.isArray(vm.ui_actions) ? vm.ui_actions : [];
    noteLanguage(res, text);
    if (res.route === "task") {
      // runTask opens the Genie chat itself. Any other navigation the server added (the cart, for
      // "place my order") is applied first, so the app decides what ends up in front.
      const extra = actions.filter((a) => !(a && a.action === "OPEN_PANEL" && a.panel === "genie"));
      startTask(() => {
        if (extra.length) host.applyActions(extra);
        host.runTask(res.task_text || text);
      });
      return;
    }
    if (res.route === "approve" || res.route === "decline") { startTask(() => host.decide(res.route)); return; }
    if (res.route === "command" && res.command && res.command.cmd) { runCommand(res, vm, my); return; }
    if (res.route === "payment" && res.payment_mode) {
      try { host.uiCommand("payment", res.payment_mode); } catch (e) { /* keep talking */ }
      say(vm.spoken_reply || "", vm, my, "awake", res);
      return;
    }
    try { host.applyActions(actions); } catch (e) { /* keep talking */ }
    if (res.auth_mode) {
      try { host.openAuth(res.auth_mode, res.prefill || null, res.task_text || null); } catch (e) { /* keep talking */ }
    }
    say(vm.spoken_reply || "", vm, my, res.route === "sleep" ? "listening_wake" : "awake", res);
  }

  function runCommand(res, vm, my) {
    const cmd = res.command.cmd;
    const arg = res.command.arg || undefined;
    if (cmd === "repeat") {
      // Re-read Genie's last reply ourselves: no round trip, and the chat is not asked anything.
      const last = trimToWords(readable(host.lastReply), REPEAT_MAX_CHARS);
      if (last) say(last, null, my, "awake", res); else say(vm.spoken_reply || "", vm, my, "awake", res);
      return;
    }
    if (cmd === "set_language" && !offered(arg)) {
      say("That language is not available in this app yet.", null, my, "awake", res);
      return;
    }
    try { host.uiCommand(cmd, arg); } catch (e) { /* keep talking */ }
    say(vm.spoken_reply || "", vm, my, "awake", res);
  }

  // ── listening language: offer, once, to switch the app to the language the user keeps speaking ──
  function offered(code) {
    const list = Array.isArray(host.languages) ? host.languages : [];
    return !list.length || list.some((l) => l && l.code === code);
  }

  function noteLanguage(res, text) {
    const detected = res && res.voice_meta && res.voice_meta.detected_language;
    if (langAsked || !detected || wordCount(text) < LANG_MIN_WORDS) return;
    const code = appLangOf(detected);
    const ui = host.uiLang || "en";
    // Without a model the server only sees the script, so Latin text says "English" even when it
    // is Hinglish: that is no evidence against a Hinglish app.
    const same = langFamily(code) === langFamily(ui) || (code === "en" && ui === "hinglish" && res.engine !== "llm");
    const known = Array.isArray(host.languages) && host.languages.some((l) => l && l.code === code);
    if (same || !known) { langSeen = { code: null, count: 0 }; return; }
    langSeen = { code, count: langSeen.code === code ? langSeen.count + 1 : 1 };
    if (langSeen.count >= 2) langOffer = code;
  }

  // A turn has completely finished. The pending offer is made here, never in the middle of a turn,
  // and never while "yes" could also be an answer to Genie or consent to an order.
  function turnDone(my) {
    if (!snap.active) { go("dormant"); return; }
    if (langOffer && !langAsked && !host.review && !host.awaiting && !host.busy) {
      const code = langOffer;
      const entry = (host.languages || []).find((l) => l && l.code === code);
      langOffer = null;
      langAsked = true;
      if (entry) {
        const label = entry.label || code;
        const hindi = langFamily(code) === "hi";
        const ask = hindi ? "App ko " + label + " mein badal doon?" : "Switch the app to " + label + "?";
        const asking = my === undefined ? ++turn : my;
        say(ask, { tts_lang: hindi ? "hi-IN" : "en-IN" }, asking, "awake", null, () => { question = { code, label }; });
        return;
      }
    }
    go(idleState());
  }

  function answerQuestion(text) {
    const q = question;
    question = null;
    if (!q || host.review || host.awaiting) return false;
    const answer = yesOrNo(text);
    if (!answer) return false;                      // not an answer: an ordinary request
    const my = ++turn;
    set({ reply: "" });
    const hindi = langFamily(q.code) === "hi";
    if (answer === "yes") {
      try { host.uiCommand("set_language", q.code); } catch (e) { /* keep talking */ }
      say(hindi ? "Theek hai, app ab " + q.label + " mein hai." : "Done. The app is now in " + q.label + ".",
        { tts_lang: hindi ? "hi-IN" : "en-IN" }, my, "awake", null);
    } else {
      say("Okay, I'll leave the language as it is.", { tts_lang: "en-IN" }, my, "awake", null);
    }
    return true;
  }

  // ── a task handed to Genie: follow its progress through the host's busy / speaking flags ──
  function stopTask() {
    task = null;
    cancel(settleTimer); settleTimer = null;
    cancel(taskStartTimer); taskStartTimer = null;
  }

  function startTask(run) {
    stopTask();
    task = { sawBusy: false, sawSpeech: false };
    cancel(thinkTimer); thinkTimer = null;          // Genie's own work gets a full allowance
    go("thinking");
    try { run(); } catch (e) { stopTask(); go(idleState()); return; }
    taskStartTimer = later(() => {
      taskStartTimer = null;
      if (task && !task.sawBusy) { stopTask(); if (snap.active) go(idleState()); }
    }, TASK_START_MS);
    watchTask();
  }

  function watchTask() {
    if (!task) return;
    if (host.busy || host.genieSpeaking) task.sawBusy = true;
    if (host.genieSpeaking) { task.sawSpeech = true; cancel(settleTimer); settleTimer = null; go("speaking"); return; }
    if (host.busy) { cancel(settleTimer); settleTimer = null; go("thinking"); return; }
    if (!task.sawBusy || settleTimer !== null) return;
    // Genie has stopped working. If it has already spoken, wait for a quiet moment. If it has not,
    // its voice may still be starting (the browser reports the start of speech late, after the app
    // is no longer busy): the mic stays closed for a grace period, so it cannot hear Genie's first
    // words. A muted Genie will not speak at all, so there is nothing to wait for.
    const wait = task.sawSpeech || snap.muted ? SETTLE_MS : NO_SPEECH_GRACE_MS;
    settleTimer = later(() => {
      settleTimer = null;
      if (!task) return;
      if (host.busy || host.genieSpeaking) { watchTask(); return; }
      stopTask();
      turnDone();                                   // follow-up without the wake word
    }, wait);
  }

  // ── speaking (the mic is off for the whole utterance plus a short tail) ──
  function browserSpeak(text, lang, finish) {
    if (!env.synth || !env.Utterance) { finish(); return; }
    try {
      const u = new env.Utterance(text);
      u.lang = lang || "en-IN";
      let voice = null;
      try { voice = pickVoice(env.synth.getVoices ? env.synth.getVoices() : [], u.lang); } catch (e) { voice = null; }
      if (voice) u.voice = voice;
      u.onend = finish;
      u.onerror = finish;
      liveUtterance = u;       // held on purpose: a garbage-collected utterance may never report its end
      env.synth.cancel();
      env.synth.speak(u);
    } catch (e) { finish(); }
  }

  function silence() {
    try { if (env.synth) env.synth.cancel(); } catch (e) { /* nothing was playing */ }
    try { if (env.stopAudio) env.stopAudio(); } catch (e) { /* nothing was playing */ }
  }

  function cancelSpeech() {
    speechToken = null;
    cancel(speechGuard); speechGuard = null;
    cancel(afterSpeechTimer); afterSpeechTimer = null;
    if (!ownSpeaking) return;
    ownSpeaking = false;
    silence();
  }

  function say(text, vm, my, nextState, res, afterwards) {
    const proceed = () => {
      if (my !== turn) return;
      if (afterwards) afterwards();
      if (nextState === "awake" && !afterwards) turnDone(my);
      else go(snap.active ? (nextState === "awake" ? idleState() : nextState) : "dormant");
    };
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
    // Some browsers never fire `onend` for long text, and a server audio clip can stall: never let
    // that strand the agent. Whatever is still playing is stopped first, or the reopened mic hears it.
    speechGuard = later(() => {
      if (speechToken !== token) return;
      silence();
      finish();
    }, Math.min(30000, 5000 + text.length * 90));
    // The voice follows the text: its script, or Hindi for Hinglish; otherwise what the server said.
    const lang = speechLocaleFor(text, (vm && vm.tts_lang) || "en-IN");
    if (res && res.server_tts && host.signedIn && env.playAudio && text.length <= SERVER_VOICE_MAX_CHARS) {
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
    go(tapToTalk ? "awake" : "listening_wake", tapToTalk);
  }

  function interrupt() {
    turn += 1;
    cancelSpeech();
    stopTask();
    try { host.interrupt(); } catch (e) { /* host problem: stay usable */ }
    if (snap.active) go("awake", tapToTalk);
  }

  function wakeNow() {
    if (!snap.active) start();
    if (!snap.active) return;
    if (tapToTalk && snap.state === "awake") return;
    turn += 1;
    cancelSpeech();
    stopTask();
    go("awake", tapToTalk);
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
    if (s) dropTurn();                              // nothing heard so far survives the shield
    set({ shield: s });
    if (!s && snap.active && snap.state === "awake") go("listening_wake"); // back to standby, not a hot mic
    else syncMic();
  }

  function setLang(lang) {
    if (!lang || snap.lang === lang) return;
    set({ lang });
    dropTurn();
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
    const before = host;
    host = Object.assign({}, NO_HOST, next);
    if (before !== NO_HOST && before.uiLang !== host.uiLang) {
      // The app language was just chosen (the language button, a spoken command, the profile):
      // that choice stands, so the agent does not second-guess it with an offer of its own.
      langAsked = true;
      langOffer = null;
      langSeen = { code: null, count: 0 };
    }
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
    dropTurn();
    cancel(thinkTimer); thinkTimer = null;
    cancel(genieSpeechTimer); genieSpeechTimer = null;
    stopRec();
    subs.clear();
  }

  return {
    supported,
    getState: () => snap,
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
    setHost, start, stop: () => deactivate(""), toggle, wakeNow, interrupt,
    setMuted, setShield, setLang, hear, destroy, noteSound, resetMic,
    // For a status line and for support: nothing here is sent anywhere.
    diagnostics: () => ({
      state: snap.state, micOpen: !!rec, results: stats.results,
      msSinceResult: stats.lastResultAt === null ? null : clock() - stats.lastResultAt,
      lastError: stats.lastError, lastServer: stats.lastServer,
    }),
  };
}
