export type CorrectionKind = "city" | "allergen" | "diet";

export interface TranscriptCorrection {
  id: string;
  raw: string;
  canonical: string;
  kind: CorrectionKind;
  start: number;
  end: number;
}

export interface TranscriptSummary {
  cities: string[];
  allergens: string[];
  diets: string[];
  budgets: string[];
  quantities: string[];
}

export interface TranscriptAnalysis {
  corrections: TranscriptCorrection[];
  summary: TranscriptSummary;
}

const DEFAULT_CITIES = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const DEFAULT_ALLERGENS = ["soy", "peanut", "tree_nut", "gluten", "dairy", "egg", "shellfish"];
const DEFAULT_DIETS = ["veg", "jain", "eggetarian", "nonveg"];

const ALLERGEN_ALIASES: Record<string, string> = {
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  moongfali: "peanut",
  mungfali: "peanut",
  groundnut: "peanut",
};

const DIET_ALIASES: Record<string, string> = {
  vegetarian: "veg",
  shakahari: "veg",
  eggitarian: "eggetarian",
};

// Ordinary English / Hinglish / menu words that must never trigger false-positive correction chips.
const STOPWORDS = new Set([
  "meal", "meals", "food", "foods", "paneer", "under", "below", "over", "above", "within", "upto",
  "spicy", "mild", "light", "heavy", "teekha", "tikha", "kam", "less", "more", "extra", "very",
  "plate", "plates", "bowl", "bowls", "portion", "order", "want", "need", "give", "send", "bring",
  "please", "bhej", "khana", "khane", "bhai", "bro", "yaar", "dost", "menu", "dish", "dishes",
  "rice", "dosa", "idli", "vada", "upma", "roti", "naan", "paratha", "thali", "biryani", "curry",
  "masala", "tikka", "chilli", "chili", "chaat", "puri", "poha", "korma", "kebab", "kabab",
  "lunch", "dinner", "breakfast", "snack", "snacks", "today", "tonight", "morning", "night",
  "good", "best", "nice", "fine", "okay", "cool", "sure", "just", "only", "sirf", "some", "any",
  "none", "with", "without", "bina", "nahi", "nhi", "haan", "mat", "bilkul", "thoda", "zyada",
  "bahut", "kuch", "chahiye", "karo", "make", "double", "single", "triple", "price", "cost",
  "bill", "budget", "limit", "cap", "rupees", "rupay", "rupaye", "bucks", "paisa", "paise",
  "niche", "neeche", "andar", "time", "mins", "minute", "minutes", "hour", "hours", "fast",
  "soon", "late", "early", "near", "here", "home", "work", "city", "daily", "milk", "butter",
  "cheese", "cream", "ghee", "sugar", "salt", "water", "chai", "coffee", "juice", "soup",
  "salad", "bread", "pasta", "pizza", "burger", "noodle", "noodles", "chicken", "mutton",
  "fish", "meat", "aloo", "gobi", "palak", "chole", "rajma", "fried", "grilled", "baked",
  "fresh", "warm", "cold", "hot", "sweet", "taste", "tasty", "clear", "remove", "lock",
  "unlock", "cancel", "track", "status", "cart", "basket", "everything", "anything", "nothing",
  "broke", "cheap", "sasta", "tight", "pocket", "lowkey", "genie", "hello", "thanks", "sorry",
  "throat", "hurts", "hurt", "stomach", "acidity", "healthy", "clean", "check", "find", "show",
]);

export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

export function consonantSkeleton(word: string): string {
  let s = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!s) return "";
  s = s
    .replace(/ph/g, "f")
    .replace(/bh/g, "b")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/dh/g, "d")
    .replace(/th/g, "t")
    .replace(/sh/g, "s")
    .replace(/zh/g, "j")
    .replace(/ch/g, "c")
    .replace(/[qv]/g, (ch) => (ch === "q" ? "k" : "v"))
    .replace(/w/g, "v")
    .replace(/(ee|ea|ei|ie|iy)/g, "i")
    .replace(/(oo|ou|uu)/g, "u")
    .replace(/aa/g, "a")
    .replace(/(ai|ay|ae)/g, "e")
    .replace(/(.)\1+/g, "$1");
  const head = s[0];
  const rest = s.slice(1).replace(/[aeiouy]/g, "");
  return (head + rest).replace(/(.)\1+/g, "$1");
}

interface CandidateTarget {
  surface: string;
  canonical: string;
  kind: CorrectionKind;
  skeleton: string;
}

function buildTargets(cities: string[], allergens: string[]): CandidateTarget[] {
  const out: CandidateTarget[] = [];
  const cityList = cities.length ? cities : DEFAULT_CITIES;
  const allergenList = allergens.length ? allergens : DEFAULT_ALLERGENS;

  for (const c of cityList) {
    const lc = c.toLowerCase();
    out.push({ surface: lc, canonical: c, kind: "city", skeleton: consonantSkeleton(lc) });
  }
  for (const a of allergenList) {
    const la = a.toLowerCase().replace(/_/g, "");
    out.push({ surface: la, canonical: a, kind: "allergen", skeleton: consonantSkeleton(la) });
  }
  for (const [alias, canonical] of Object.entries(ALLERGEN_ALIASES)) {
    if (allergenList.includes(canonical)) {
      out.push({ surface: alias, canonical, kind: "allergen", skeleton: consonantSkeleton(alias) });
    }
  }
  for (const d of DEFAULT_DIETS) {
    out.push({ surface: d, canonical: d, kind: "diet", skeleton: consonantSkeleton(d) });
  }
  for (const [alias, canonical] of Object.entries(DIET_ALIASES)) {
    out.push({ surface: alias, canonical, kind: "diet", skeleton: consonantSkeleton(alias) });
  }
  return out;
}

export function analyzeTranscript(
  text: string,
  options?: { cities?: string[]; allergens?: string[]; ignoredRaws?: Set<string> },
): TranscriptAnalysis {
  const targets = buildTargets(options?.cities || DEFAULT_CITIES, options?.allergens || DEFAULT_ALLERGENS);
  const exactSurfaceSet = new Set(targets.map((t) => t.surface));
  const ignored = new Set(Array.from(options?.ignoredRaws || []).map((x) => x.toLowerCase()));
  const corrections: TranscriptCorrection[] = [];
  const seenSpan = new Set<string>();

  const cityHits = new Set<string>();
  const allergenHits = new Set<string>();
  const dietHits = new Set<string>();
  const budgets: string[] = [];
  const quantities: string[] = [];

  for (const m of text.matchAll(/(?:₹|rs\.?|inr)\s*(\d{2,5})|(\d{2,5})\s*(?:₹|rs\.?|rupees?|rupaye?|bucks)\b/gi)) {
    const num = m[1] || m[2];
    if (num) budgets.push(`₹${num}`);
  }
  for (const m of text.matchAll(/\b(\d+|one|two|three|four|five|do|teen)\s*(?:plates?|bowls?|portions?)\b|\b(?:for|only|sirf)\s+(\d+|one|two|three|four|five)\b/gi)) {
    quantities.push((m[1] || m[2] || "").trim());
  }

  for (const match of text.matchAll(/\b[A-Za-z]{4,24}\b/g)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    const lower = raw.toLowerCase();

    // Direct hits still populate the compact pre-send summary.
    for (const t of targets) {
      if (t.surface === lower || (t.kind === "allergen" && lower === `${t.canonical}s`)) {
        if (t.kind === "city" && t.canonical.toLowerCase() === lower) cityHits.add(t.canonical);
        if (t.kind === "allergen" && (t.canonical.toLowerCase() === lower || lower === `${t.canonical}s`)) {
          allergenHits.add(t.canonical);
        }
        if (t.kind === "diet" && t.canonical.toLowerCase() === lower) dietHits.add(t.canonical);
      }
    }

    if (ignored.has(lower) || STOPWORDS.has(lower)) continue;

    // Indic synonym -> offer canonical chip (e.g. soya -> soy).
    const directAlias = targets.find(
      (t) => t.surface === lower && t.canonical.toLowerCase() !== lower && `${t.canonical.toLowerCase()}s` !== lower,
    );
    if (directAlias) {
      const key = `${start}:${end}`;
      if (!seenSpan.has(key)) {
        seenSpan.add(key);
        corrections.push({
          id: `${directAlias.kind}:${raw}:${directAlias.canonical}:${start}`,
          raw,
          canonical: directAlias.canonical,
          kind: directAlias.kind,
          start,
          end,
        });
      }
      continue;
    }

    // Do not suggest typo correction for exact canonical tokens or standard plurals.
    if (exactSurfaceSet.has(lower)) continue;
    if (lower.endsWith("s") && exactSurfaceSet.has(lower.slice(0, -1))) continue;

    const skel = consonantSkeleton(lower);
    let best: { target: CandidateTarget; score: number } | null = null;
    for (const t of targets) {
      if (t.surface.length < 4) continue;
      if (Math.abs(lower.length - t.surface.length) > 2) continue;
      const dl = damerauLevenshtein(lower, t.surface);
      const skelDl = damerauLevenshtein(skel, t.skeleton);
      const len = Math.max(lower.length, t.surface.length);

      let matched = false;
      if (t.kind === "city" && skel.length >= 2 && skel === t.skeleton && lower[0] === t.surface[0] && Math.abs(lower.length - t.surface.length) <= 2) {
        matched = true;
      } else if (
        t.kind === "city" &&
        Math.min(skel.length, t.skeleton.length) >= 4 &&
        skelDl <= 1 &&
        dl <= 4 &&
        Math.abs(lower.length - t.surface.length) <= 1 &&
        skel.slice(-3) === t.skeleton.slice(-3)
      ) {
        matched = true;
      } else if (len <= 5) {
        matched = dl <= 1 && (lower[0] === t.surface[0] || skel === t.skeleton);
      } else if (len <= 8) {
        matched = dl <= 1 || (dl <= 2 && skel === t.skeleton);
      } else {
        matched = dl <= 2 || (dl <= 3 && skelDl <= 1);
      }
      if (!matched) continue;

      const score = dl * 10 + skelDl * 2 + (t.canonical.toLowerCase() === t.surface ? 0 : 1);
      if (!best || score < best.score) {
        best = { target: t, score };
      }
    }

    if (best && best.target.canonical.toLowerCase() !== lower) {
      const key = `${start}:${end}`;
      if (!seenSpan.has(key)) {
        seenSpan.add(key);
        corrections.push({
          id: `${best.target.kind}:${raw}:${best.target.canonical}:${start}`,
          raw,
          canonical: best.target.canonical,
          kind: best.target.kind,
          start,
          end,
        });
      }
    }
  }

  return {
    corrections,
    summary: {
      cities: Array.from(cityHits),
      allergens: Array.from(allergenHits),
      diets: Array.from(dietHits),
      budgets,
      quantities,
    },
  };
}

export function extractVoiceGeoCandidates(
  text: string,
  options?: { cities?: string[]; ignoredRaws?: Set<string> },
): Array<{ raw: string; start: number; end: number }> {
  const known = new Set((options?.cities || DEFAULT_CITIES).map((c) => c.toLowerCase()));
  const ignored = new Set(Array.from(options?.ignoredRaws || []).map((x) => x.toLowerCase()));
  const out: Array<{ raw: string; start: number; end: number }> = [];
  for (const m of text.matchAll(/\b(?:in|to|at|from|near)\s+([A-Za-z]{4,24})\b/gi)) {
    const raw = m[1];
    const lower = raw.toLowerCase();
    if (known.has(lower) || ignored.has(lower) || STOPWORDS.has(lower)) continue;
    const start = (m.index ?? 0) + m[0].lastIndexOf(raw);
    out.push({ raw, start, end: start + raw.length });
    if (out.length >= 2) break;
  }
  return out;
}

export function applyCorrection(text: string, correction: TranscriptCorrection): string {
  if (
    correction.start < 0 ||
    correction.end > text.length ||
    text.slice(correction.start, correction.end) !== correction.raw
  ) {
    const escaped = correction.raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return text.replace(new RegExp(`\\b${escaped}\\b`), correction.canonical);
  }
  return text.slice(0, correction.start) + correction.canonical + text.slice(correction.end);
}
