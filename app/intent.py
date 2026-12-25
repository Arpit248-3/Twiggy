"""Composable Hinglish, Gen-Z, and multilingual constraint extraction & intent binding."""
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import timedelta

from .data import partition_allergens

# Canonical dataset label translations only (zero culinary food/city lookup dictionaries;
# ML + geographic resolvers handle historical/alternate city names and culinary derivations).
ALLERGENS = {
    "soy": "soy|soya|soybeans?|सोया|सोयाबीन|சோயா|ಸೋಯಾ|সয়া|సోయా",
    "peanut": "peanuts?|peenuts?|groundnuts?|moongph?ali|moongfali|mungfali|मूंगफली|मूँगफली|शेंगदाणे|வேர்க்கடலை|ಕಡಲೆಕಾಯಿ|চিনাবাদাম|వేరుశెనగ",
    "tree_nut": "tree[ _-]?nuts?",
    "gluten": "gluten|wheat|celiac|गेहूँ|गेहूं|ग्लूटेन|கோதுமை|ಗೋಧಿ|গম|గోధుమ",
    "dairy": "dairy|milk|lactose|दूध|डेयरी|பால்|ಹಾಲು|দুধ|పాలు",
    "egg": "eggs?|anda|ande|अंडा|अंडे|अण्डा|முட்டை|ಮೊಟ್ಟೆ|ডিম|గుడ్డు",
    "shellfish": "shell[ -]?fish|झींगा|शेलफिश|இறால்|ಸೀಗಡಿ|চিংড়ি|రొయ్యలు",
}
DIETS = {
    "jain": "jain|जैन|ஜெயின்|ಜೈನ",
    "eggetarian": "eggetarian|eggitarian",
    "nonveg": "non[ -]?veg(?:etarian)?|मांसाहारी|அசைவம்|ಮಾಂಸಾಹಾರಿ",
    "veg": "veg(?:etarian)?|शाकाहारी|சைவம்|ಸಸ್ಯಾಹಾರಿ|নিরামিষ|శాకాహారం",
}

AVOID = r"allerg\w*|intoleran\w*|avoid|exclude|without|no|free|hold|skip|nhi|nahi|nahin|nai|na|mat|zero|bina|parhez|issue|problem|hate|can'?t eat|don'?t put|dont put|daalna|dalna|एलर्जी|नहीं|बिना|வேண்டாம்|ஒவ்வாமை|ಬೇಡ|ಅಲರ್ಜಿ|ছাড়া|వద్దు"
ORDER = r"order|add|bring|deliver|send|buy|get me|i want|i would like|bhej(?: do)?|mangao|mangwa(?: do)?|lao|chahiye|ऑर्डर|भेजो|भेज दो|மாட்டீர்களா|ஆர்டர்|ಆರ್ಡರ್"
BROWSE = r"browse|find|suggest|recommend|show|list|search|options?|what|which|can i|don['’]?t|do not|not yet|never|ho paega|ho payega|mil sakta|\bkya\b|dikhao|batao|दिखाओ|मत|பட்டியல்"
CLEAR = r"(?:please )?(?:clear|empty|reset|khaali|khali) (?:my |the )?(?:basket|cart)(?: please)?|cart (?:khaali|khali|clear) karo|कार्ट खाली करो"
REMOVE = r"(?:please )?(?:remove|delete|drop|hatao) (.+?)(?: from (?:the |my )?(?:cart|basket))?"

STOP = set("""a an the my from at in for me i am im i'm have with please and only some any something meal meals dinner breakfast lunch snack food dish dishes cuisine restaurant kitchen cart basket of to it this that today now one two three four five six ek do teen char chaar paanch panch mujhe mein mai me ka ki ke k h hai hain ko de dena khana khane wala spicy teekha tikha mild kam light under below less than rupees rupay rupaye rupee rs inr bucks up upto within max maximum budget limit cap tak andar niche neeche tight pocket broke cheap sasta lowkey rn bro bhai yaar kuch kuchh kya ho paega payega milega mil sakta sakti hoga hogi par bilkul daalna dalna badha badhao raise increase relax allergy allergic without no avoid free exclude exclusion exclusions custom intolerant lactose celiac filter clear remove keep qty make sirf not actually only everything anything whatever nice""".split())
NON_ALLERGEN_WORDS = STOP | {
    "allergies", "allergens", "veg", "nonveg", "vegetarian", "jain", "eggetarian",
    "spice", "time", "city", "delivery", "orders", "cancel", "item", "items",
    "rice", "bread", "curry", "soup", "salad", "dessert", "desserts",
    "sweet", "hot", "cold", "fresh", "more", "else", "problem", "issue",
    "minutes", "mins", "minute", "hour", "hours", "all",
    "chinese", "indian", "italian", "continental", "south", "north",
}

UNITS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
    "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17,
    "eighteen": 18, "nineteen": 19,
    "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5,
    "chhah": 6, "che": 6, "saat": 7, "aath": 8, "nau": 9, "das": 10,
    "gyarah": 11, "barah": 12, "terah": 13, "chaudah": 14, "pandrah": 15,
    "solah": 16, "satrah": 17, "atharah": 18, "unnis": 19,
}
TENS = {
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
    "bees": 20, "pachchis": 25, "pachis": 25, "tees": 30, "chalis": 40, "paintalis": 45,
    "pachaas": 50, "pachas": 50, "saath": 60, "sattar": 70, "pachhattar": 75, "assi": 80, "nabbe": 90,
}
VERB_BEFORE_DO = {"bhej", "kar", "de", "le", "rakh", "manga", "mangwa", "khatam", "hata", "badha", "clear", "reset", "skip"}
SCALES = {"sau": 100, "so": 100, "hundred": 100, "hazaar": 1000, "hajar": 1000, "thousand": 1000}
FRAC_SCALES = {"dedh": 1.5, "dhai": 2.5}
DOUBLE_FINAL_WHITELIST = {"less", "all", "egg", "free", "full", "bill", "tall", "cool", "chill", "sweet"}

CURRENCY_CUES = {"₹", "rs", "rupay", "rupaye", "rupaiye", "rupee", "rupees", "bucks", "inr", "रुपये"}
STRICT_CUES = {"under", "below", "less", "niche", "neeche", "andar", "कम", "अंदर", "க்குள்", "ಒಳಗೆ"}
STRICT_BIGRAMS = {("se", "kam"), ("ke", "andar"), ("k", "andar"), ("ke", "niche"), ("k", "niche"),
                  ("ke", "neeche"), ("k", "neeche"), ("less", "than"), ("से", "कम"), ("के", "अंदर")}
INCLUSIVE_CUES = {"within", "upto", "up", "max", "maximum", "budget", "limit", "cap", "tak", "तक",
                  "tight", "pocket", "sasta", "broke", "cheap", "badha", "badhao", "increase", "raise", "relax", "till"}
ALL_BUDGET_CUES = CURRENCY_CUES | STRICT_CUES | INCLUSIVE_CUES
SPICE_CUES = {"spicy", "teekha", "tikha", "mirchi", "chatpata", "masaledar", "hot", "fire", "zingy", "तीखा"}
MILD_CUES = {"kam", "less", "mild", "light", "halka", "halki", "not", "no", "bina", "nhi", "nahi",
             "nai", "na", "zero", "mat", "without", "nothing", "none", "avoid", "low", "कम"}
QUANTITY_UNITS = {"plate", "plates", "portion", "portions", "bowl", "bowls", "piece", "pieces", "pcs",
                  "course", "courses", "dish", "dishes", "cheez", "cheezein", "combo", "combos",
                  "item", "items", "people", "pax", "log"}
REMOVAL_VERBS = {"clear", "remove", "reset", "drop", "hatao", "hata"}


def _collapse_elongation(word: str) -> str:
    if not re.search(r"([a-z])\1{2,}", word):
        return word
    single = re.sub(r"([a-z])\1{2,}", r"\1", word)
    if single in DOUBLE_FINAL_WHITELIST:
        return single
    double = re.sub(r"([a-z])\1{2,}", r"\1\1", word)
    if double in DOUBLE_FINAL_WHITELIST:
        return double
    return single


def normalized(s: str) -> str:
    raw = unicodedata.normalize("NFKC", s).casefold()
    ascii_digits = "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in raw)
    # Collapse 3+ repeated alphabetic elongations (e.g. "spicyyy" -> "spicy", "noooo" -> "no") while keeping symbols.
    collapsed = re.sub(r"[a-z]+", lambda m: _collapse_elongation(m.group(0)), ascii_digits)
    return " ".join(collapsed.split())


def pattern(words_regex: str) -> str:
    return rf"(?<!\w)(?:{words_regex})(?!\w)"


def expand_number_words(text: str) -> str:
    """Compositional converter turning Indian/English number words into digits safely without breaking 'bhej do'."""
    parts = re.findall(r"[a-z]+|\d+(?:\.\d+)?|[\u0900-\u0d7f]+|₹|[^\w\s]+|\s+", text)
    tokens: list[tuple[int, str]] = [(i, p) for i, p in enumerate(parts) if not p.isspace()]
    out = list(parts)

    def word_val(w: str) -> int | None:
        if w in UNITS:
            return UNITS[w]
        if w in TENS:
            return TENS[w]
        return None

    idx = 0
    while idx < len(tokens):
        pos, tok = tokens[idx]
        # Skip verb + "do" (e.g. "bhej do", "badha do")
        if tok == "do" and idx > 0 and tokens[idx - 1][1] in VERB_BEFORE_DO:
            idx += 1
            continue
        # Handle dedh sau (150), dhai sau (250)
        if tok in FRAC_SCALES and idx + 1 < len(tokens) and tokens[idx + 1][1] in SCALES:
            val = int(FRAC_SCALES[tok] * SCALES[tokens[idx + 1][1]])
            out[pos] = str(val)
            out[tokens[idx + 1][0]] = ""
            idx += 2
            continue
        # Standalone scale like "sau" (100), "hundred" (100), "hazaar" (1000)
        if tok in SCALES and (idx == 0 or (word_val(tokens[idx - 1][1]) is None and not tokens[idx - 1][1].isdigit())):
            total = SCALES[tok]
            j = idx + 1
            if j < len(tokens) and word_val(tokens[j][1]) is not None:
                total += word_val(tokens[j][1]) or 0
                out[tokens[j][0]] = ""
                j += 1
            if j < len(tokens) and tokens[j][1] in TENS and word_val(tokens[j - 1][1]) is not None:
                total += TENS[tokens[j][1]]
                out[tokens[j][0]] = ""
                j += 1
            out[pos] = str(total)
            idx = j
            continue
        # Compositional compound starting with unit/tens
        v = word_val(tok)
        if v is not None:
            has_next_num_or_scale = idx + 1 < len(tokens) and (
                tokens[idx + 1][1] in SCALES or word_val(tokens[idx + 1][1]) is not None
            )
            has_unit_or_curr = idx + 1 < len(tokens) and (
                tokens[idx + 1][1] in CURRENCY_CUES or tokens[idx + 1][1] in QUANTITY_UNITS
            )
            has_only_prev = idx > 0 and tokens[idx - 1][1] in {"only", "sirf", "just", "for"}
            if tok in TENS or has_next_num_or_scale or has_unit_or_curr or has_only_prev or v >= 2:
                if tok == "do" and not (has_next_num_or_scale or has_unit_or_curr or has_only_prev):
                    idx += 1
                    continue
                if tok == "ek" and not (has_next_num_or_scale or has_unit_or_curr or has_only_prev):
                    idx += 1
                    continue
                total = 0
                current = 0
                j = idx
                consumed = []
                while j < len(tokens):
                    w = tokens[j][1]
                    if w in SCALES:
                        current = (current or 1) * SCALES[w]
                        total += current
                        current = 0
                        consumed.append(tokens[j][0])
                        j += 1
                    elif w in TENS:
                        current += TENS[w]
                        consumed.append(tokens[j][0])
                        j += 1
                    elif w in UNITS and (w != "do" or not consumed or tokens[j - 1][1] not in VERB_BEFORE_DO):
                        current += UNITS[w]
                        consumed.append(tokens[j][0])
                        j += 1
                    else:
                        break
                total += current
                if consumed:
                    out[consumed[0]] = str(total)
                    for cpos in consumed[1:]:
                        out[cpos] = ""
                    idx = j
                    continue
        idx += 1
    return " ".join("".join(out).split())


def _split_clauses(text: str) -> list[str]:
    return [c.strip() for c in re.split(r"[.;!?]", text) if c.strip()]


def _extract_allergen_signals(text: str) -> tuple[list[str], list[str], bool, list[str], list[str]]:
    """Return (excluded_core, removed_core, clear_all, excluded_custom, removed_custom)."""
    excluded: set[str] = set()
    removed: set[str] = set()
    excluded_custom: set[str] = set()
    removed_custom: set[str] = set()
    clear_all = False

    # First check explicit allergen removal commands
    for sentence in _split_clauses(text):
        for seg in re.split(r",|\b(?:and|but|par|aur)\b", sentence):
            seg_toks = re.findall(r"[a-z0-9_]+|[\u0900-\u0fff]+", seg)
            if not seg_toks:
                continue
            has_remove = any(t in REMOVAL_VERBS for t in seg_toks) or bool(
                re.search(r"\b(?:no more|no allergies(?: now)?|allergy free now|allergic nahi)\b", seg)
            )
            if has_remove and re.search(r"\b(?:allerg\w*|exclusions?|filters?|nuts?)\b", seg):
                matched_specific = False
                for tag, words_rx in ALLERGENS.items():
                    if re.search(pattern(words_rx), seg):
                        removed.add(tag)
                        matched_specific = True
                cand = [t for t in seg_toks if len(t) >= 3 and t.isascii() and t.isalpha() and t not in REMOVAL_VERBS and t not in NON_ALLERGEN_WORDS]
                if cand:
                    c_core, c_cust = partition_allergens(cand)
                    removed.update(c_core)
                    removed_custom.update(c_cust)
                    matched_specific = True
                if not matched_specific or re.search(r"\b(?:all|any|no allergies)\b", seg):
                    clear_all = True
                continue
            if has_remove:
                for tag, words_rx in ALLERGENS.items():
                    if re.search(pattern(words_rx), seg):
                        removed.add(tag)
                cand = [t for t in seg_toks if len(t) >= 3 and t.isascii() and t.isalpha() and t not in REMOVAL_VERBS and t not in NON_ALLERGEN_WORDS]
                if cand:
                    c_core, c_cust = partition_allergens(cand)
                    removed.update(c_core)
                    removed_custom.update(c_cust)

    # Next check clause-scoped exclusions/allergies without bleeding into food-order clauses
    sub_splitter = r",|\b(?:want|order|need|get me|give|bring|send|bhej|chahiye|lao|mangao|eat|like|but|par)\b"
    for sentence in _split_clauses(text):
        for span in re.split(sub_splitter, sentence):
            if not re.search(pattern(AVOID), span):
                continue
            # Avoid removal spans already handled above
            span_toks = re.findall(r"[a-z0-9_]+", span)
            if any(t in REMOVAL_VERBS for t in span_toks):
                continue
            if re.search(r"\b(?:no allergies|no more allerg\w*)\b", span):
                continue
            matched_span_core = False
            for tag, words_rx in ALLERGENS.items():
                if re.search(pattern(words_rx), span):
                    excluded.add(tag)
                    matched_span_core = True
            if re.search(pattern(r"nuts?|नट्स"), re.sub(pattern(ALLERGENS["tree_nut"]), "", span)):
                excluded.update(("peanut", "tree_nut"))
                matched_span_core = True
            custom_cands: list[str] = []
            for m in re.finditer(r"\b(?:allergic\s+to|allergy\s+(?:to|from)|intoleran\w*\s+to|exclude|avoid|without|bina|skip|no|hate|don['’]?t\s+(?:like|want|put|eat)|cant\s+eat)\s+([a-z]{3,28}(?:\s+[a-z]{3,28})?(?:\s+(?:and|or|aur)\s+[a-z]{3,28}(?:\s+[a-z]{3,28})?)?)", span):
                for part in re.split(r"\s+(?:and|or|aur)\s+", m.group(1)):
                    toks = [w for w in part.split() if w not in NON_ALLERGEN_WORDS]
                    phrase = " ".join(toks[:2]).strip()
                    if phrase and not any(re.search(pattern(rx), phrase) for rx in ALLERGENS.values()):
                        custom_cands.append(phrase)
            for m in re.finditer(r"\b([a-z]{3,28})\s+(?:allergy|allergies|free|nahi|nhi|mat(?:\s+daalna)?)\b", span):
                w = m.group(1).strip()
                if w and w not in NON_ALLERGEN_WORDS and not any(re.search(pattern(rx), w) for rx in ALLERGENS.values()):
                    custom_cands.append(w)
            if custom_cands:
                c_core, c_cust = partition_allergens(custom_cands)
                excluded.update(c_core)
                excluded_custom.update(c_cust)

    excluded -= removed
    excluded_custom -= removed_custom
    if clear_all:
        excluded.clear()
        excluded_custom.clear()
    return sorted(excluded), sorted(removed), clear_all, sorted(excluded_custom), sorted(removed_custom)


def dietary(text: str) -> dict:
    """Extract diet and clause-scoped allergen exclusions (zero false positives on normal dishes)."""
    norm = normalized(text)
    changes: dict = {}
    if re.search(r"\b(?:no|avoid|without|bina|nahi|nhi|mat)\s+non[ -]?veg\b", norm):
        changes["diet"] = "veg"
    else:
        for diet, words_rx in DIETS.items():
            if re.search(pattern(words_rx), norm):
                changes["diet"] = diet
                break
    excluded, _, _, excluded_custom, _ = _extract_allergen_signals(norm)
    if excluded:
        changes["allergens"] = excluded
    if excluded_custom:
        changes["custom_allergens"] = excluded_custom
    return changes


def _extract_budget_and_spice(sentence: str) -> tuple[list[int], int | None, int | None, bool, int | None]:
    """Token-window extraction of budget caps, spice bounds, budget_relax, and final quantity."""
    cleaned = re.sub(r"(?<=\d),(?=\d{3}\b)", "", sentence)
    cleaned = expand_number_words(cleaned)

    # Identify spans that must NEVER be read as budget amounts: clocks, durations, spice scales
    blocked_spans: list[tuple[int, int]] = []
    for rx in (
        r"\b\d{1,2}:\d{2}\s*(?:am|pm)?\b",
        r"\b\d{1,2}\s*(?:am|pm)\b",
        r"\b\d{1,3}\s*(?:minutes?|mins?|मिनट|ನಿಮಿಷ|நிமிட\w*|घंटे?|hours?|hrs?)\b",
        r"\b\d+\s*/\s*5\b",
        r"\bspice(?:\s+level)?\s*[:=]?\s*\d+\b",
    ):
        for m in re.finditer(rx, cleaned):
            blocked_spans.append(m.span())

    # Extract tokens with character spans for exact window inspection
    raw_toks: list[tuple[str, int, int]] = [
        (m.group(0), m.start(), m.end())
        for m in re.finditer(r"₹|\d+|[a-z0-9_]+|[\u0900-\u0d7f]+|[^\w\s₹:]+", cleaned)
    ]

    # Mark quantity numbers (e.g. "2 plates", "for 2", "only 1")
    qty_indices: set[int] = set()
    final_qty: int | None = None
    for i, (tok, _, _) in enumerate(raw_toks):
        if not tok.isdigit():
            continue
        prev1 = raw_toks[i - 1][0] if i > 0 else ""
        prev2 = raw_toks[i - 2][0] if i > 1 else ""
        next1 = raw_toks[i + 1][0] if i + 1 < len(raw_toks) else ""
        is_qty = (
            next1 in QUANTITY_UNITS or prev1=="combo" or (prev2=="combo" and prev1=="of")
            or prev1 in {"for", "sirf", "only", "make"}
            or (prev2 == "make" and prev1 == "it")
        )
        if is_qty:
            qty_indices.add(i)
            val = int(tok)
            if 1 <= val <= 99 and prev1 not in {"not", "nahi", "mat"}:
                final_qty = val

    def is_blocked(idx: int, start: int, end: int) -> bool:
        if idx in qty_indices:
            return True
        return any(bs <= start and end <= be for bs, be in blocked_spans)

    caps: list[int] = []
    budget_relax = False
    has_budget_word = any(t[0] in {"budget", "limit", "cap"} for t in raw_toks)
    has_relax_verb = any(t[0] in {"badha", "badhao", "increase", "raise", "relax", "update", "change", "set", "make"} for t in raw_toks)
    if has_budget_word and has_relax_verb:
        budget_relax = True

    for i, (tok, start, end) in enumerate(raw_toks):
        if not tok.isdigit() or len(tok) > 7 or is_blocked(i, start, end):
            continue
        val = int(tok)
        lo = max(0, i - 4)
        hi = min(len(raw_toks), i + 5)
        win = [raw_toks[k][0] for k in range(lo, hi) if k != i]
        win_pairs = set(zip(win, win[1:]))
        has_currency = any(w in CURRENCY_CUES for w in win)
        has_strict = any(w in STRICT_CUES for w in win) or bool(STRICT_BIGRAMS & win_pairs)
        has_inclusive = any(w in INCLUSIVE_CUES for w in win)
        if has_currency or has_strict or has_inclusive:
            offset = 1 if has_strict else 0
            caps.append(max(0, val - offset))

    spice_min: int | None = None
    spice_max: int | None = None
    for m in re.finditer(r"\b([1-5])\s*/\s*5\b|\bspice(?:\s+level)?\s*[:=]?\s*([1-5])\b", cleaned):
        num = int(m.group(1) or m.group(2))
        if num <= 2:
            spice_max = num if spice_max is None else min(spice_max, num)
        else:
            spice_min = num if spice_min is None else max(spice_min, num)

    for sub in re.split(r",|\b(?:par|but|lekin)\b", cleaned):
        sub_toks = [m.group(0) for m in re.finditer(r"[a-z0-9_]+|[\u0900-\u0d7f]+", sub)]
        for i, tok in enumerate(sub_toks):
            if tok not in SPICE_CUES:
                continue
            if tok == "hot" and i + 1 < len(sub_toks) and sub_toks[i + 1] in {"dog", "chocolate", "tea", "coffee"}:
                continue
            w = sub_toks[max(0, i - 4):min(len(sub_toks), i + 5)]
            if any(m in MILD_CUES for m in w):
                spice_max = 2 if spice_max is None else min(spice_max, 2)
            else:
                spice_min = 4 if spice_min is None else max(spice_min, 4)

    return caps, spice_min, spice_max, budget_relax, final_qty


def analyze_utterance(text: str, now) -> dict:
    """Full composable Layer 1 analysis returning limits, ambiguity, removals, quantity, and relax flags."""
    norm = normalized(text)
    out = dietary(norm)
    _, removed, clear_all, _, removed_custom = _extract_allergen_signals(norm)

    caps: list[int] = []
    spice_min: int | None = None
    spice_max: int | None = None
    budget_relax = False
    quantity: int | None = None
    for sentence in _split_clauses(norm):
        c, smin, smax, relax, qty = _extract_budget_and_spice(sentence)
        caps.extend(c)
        if smin is not None:
            spice_min = smin if spice_min is None else max(spice_min, smin)
        if smax is not None:
            spice_max = smax if spice_max is None else min(spice_max, smax)
        budget_relax = budget_relax or relax
        if qty is not None:
            quantity = qty

    if caps:
        out["budget"] = min(caps)
    if spice_min is not None:
        out["spice_min"] = spice_min
    if spice_max is not None:
        out["spice_max"] = spice_max

    expanded = expand_number_words(norm)
    duration = r"\s*(?:minutes?|mins?|मिनट|ನಿಮಿಷ|நிமிட\w*|घंटे?|hours?|hrs?)"
    duration_match = re.search(r"(\d{1,3})(" + duration + r")", expanded)
    if duration_match:
        minutes = int(duration_match[1]) * (60 if re.search(r"hour|hr|घंट", duration_match[2]) else 1)
        out["max_eta_min"] = minutes
        out["deadline"] = int(now.timestamp()) + minutes * 60
    elif re.search(r"\b(?:half\s+hour|aadha\s+ghanta)\b", expanded):
        out["max_eta_min"] = 30
        out["deadline"] = int(now.timestamp()) + 1800

    ambiguous = False
    clock_text = re.sub(r"(?<![:\d])(1[0-2]|[1-9])\s*([ap]m)\b", r"\1:00\2", expanded)
    fixed = re.search(r"(?<!\d)([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?(?!\d)", clock_text)
    if fixed:
        h = int(fixed[1])
        if fixed[3] and not 1 <= h <= 12:
            ambiguous = True
        elif fixed[3]:
            h = h % 12 + (12 if fixed[3] == "pm" else 0)
            when = now.replace(hour=h, minute=int(fixed[2]), second=0, microsecond=0)
            if "tomorrow" in expanded:
                when += timedelta(days=1)
            out["deadline"] = int(when.timestamp())
        elif 1 <= h <= 12 and not fixed[1].startswith("0"):
            ambiguous = True
        else:
            when = now.replace(hour=h, minute=int(fixed[2]), second=0, microsecond=0)
            if "tomorrow" in expanded:
                when += timedelta(days=1)
            out["deadline"] = int(when.timestamp())

    include_terms: list[str] = []
    for m in re.finditer(r"\b(?:include|allow|ok(?:ay)?\s+with|fine\s+with|eat)\s+([a-z]{3,28}(?:\s+[a-z]{3,28})?)(?:\s+(?:today|now|please|this\s+time))?\b", norm):
        toks = [w for w in m.group(1).split() if w not in NON_ALLERGEN_WORDS]
        phrase = " ".join(toks[:2]).strip()
        if phrase and phrase not in include_terms:
            include_terms.append(phrase)

    return {
        "limits": out,
        "ambiguous": ambiguous,
        "remove_allergens": removed,
        "remove_custom_allergens": removed_custom,
        "clear_all_allergens": clear_all,
        "budget_relax": budget_relax,
        "quantity": quantity,
        "include_terms": include_terms,
    }


def structural_reference(text):
    """Return explicit numeric indexes, never guess a dish or infer consent."""
    match = re.search(r"(?<!\w)(?:#(\d{1,2})|(\d{1,2})(?:st|nd|rd|th))\b",text,re.I)
    return int(match[1] or match[2]) if match else None


def targets(text, now):
    parsed = analyze_utterance(text, now)
    return parsed["limits"], parsed["ambiguous"]


def words(text):
    return set(re.findall(r"[a-z0-9]+", normalized(text)))


@dataclass
class Intent:
    city: str
    cuisine: str
    terms: set[str]
    order: bool
    append: bool
    browse: bool
    location_candidates: list[str] = field(default_factory=list)

    def matches(self, menu, dish):
        return (
            (not self.cuisine or menu["cuisine"].casefold() == self.cuisine.casefold())
            and self.terms <= words(dish["name"] + " " + dish["id"])
        )


def extract_location_candidates(text: str, cuisines: list[str] | None = None) -> list[str]:
    """Extract plausible place phrases grammatically without any city dictionary."""
    stripped = re.sub(pattern(BROWSE+"|"+AVOID), " ", text)
    for rx in (*DIETS.values(), *ALLERGENS.values()):
        stripped = re.sub(pattern(rx), " ", stripped)
    cuisine_toks = {w for c in (cuisines or []) for w in words(c)}
    ignore = STOP | NON_ALLERGEN_WORDS | cuisine_toks | {
        "min", "menu", "menus", "profile", "order", "orders", "account", "cart", "basket",
        "restaurant", "restaurants", "hotel", "hotels", "kitchen", "kitchens", "place",
        "english", "hindi", "kannada", "tamil", "telugu", "bengali", "marathi", "gujarati", "malayalam", "punjabi", "urdu", "odia",
        "friend", "friends", "family", "mom", "dad", "sister", "brother", "colleague", "partner",
        "evening", "morning", "night", "afternoon", "tomorrow",
        "fit", "save", "reduce", "lower", "match", "beat", "stay", "swap", "eat", "drink", "buy", "pay", "change", "update",
    }
    out: list[str] = []

    def add_cand(phrase: str):
        toks = [t for t in phrase.split() if t not in ignore and len(t) >= 3 and t.isalpha()]
        if not toks:
            return
        cand = " ".join(toks[:2])
        if cand not in out:
            out.append(cand)

    for m in re.finditer(r"\b(?:in|at|from|near|(?:deliver|send|ship)(?:\s+[a-z]+){0,3}\s+to)\s+([a-z]{3,28}(?:\s+[a-z]{3,28})?)", stripped):
        add_cand(m.group(1))
    for m in re.finditer(r"\b([a-z]{3,28}(?:\s+[a-z]{3,28})?)\s+(?:mein|mai|me|ke|ka|se)\b", stripped):
        add_cand(m.group(1))
    # Also scan individual content tokens for offline phonetic seeded-city hits (or prepositional "to <City>" offline hits).
    from .ml_location import resolve_city_name_sync
    for tok in re.findall(r"[a-z]{4,24}", stripped):
        if tok in ignore or tok in out:
            continue
        res = resolve_city_name_sync(tok)
        if res.get("canonical_city") and tok not in out:
            out.append(tok)
    return out[:4]


def intent(text, cart):
    from .ml_location import resolve_city_name_sync
    norm = normalized(text)
    requested = ""
    working = norm
    for city in cart["cities"]:
        regex = pattern(re.escape(city.casefold()))
        if re.search(regex, working):
            if not requested or city != cart.get("city"):
                requested = city
            working = re.sub(regex, " ", working)
    browse = bool(re.search(pattern(BROWSE), working) or "?" in working)
    order = bool(re.search(pattern(ORDER), working)) and not browse
    append = bool(re.search(pattern(r"add|also|another|as well|aur"), working))
    clean = re.sub(pattern(ORDER + "|" + BROWSE + "|" + AVOID), " ", working)
    has_diet = any(re.search(pattern(rx), working) for rx in DIETS.values())
    for regex in DIETS.values():
        clean = re.sub(pattern(regex), " ", clean)
    if re.search(pattern(AVOID), working):
        for regex in ALLERGENS.values():
            clean = re.sub(pattern(regex), " ", clean)
        for term in dietary(working).get("custom_allergens", []):
            clean = re.sub(pattern(re.escape(term)), " ", clean)
    clean = re.sub(r"\b(?:include|allow|ok(?:ay)?\s+with|fine\s+with)\s+[a-z]{3,28}(?:\s+[a-z]{3,28})?(?:\s+(?:today|now|please))?\b", " ", clean)
    clean = re.sub(r"\b\d+\b|[0-9]+(?:am|pm)|\b(?:am|pm|nuts?)\b", " ", clean)
    loc_cands = extract_location_candidates(working, cart.get("cuisines", []))
    for cand in loc_cands:
        res = resolve_city_name_sync(cand)
        if res.get("canonical_city"):
            if not requested or res["canonical_city"] != cart.get("city"):
                requested = res["canonical_city"]
            clean = re.sub(pattern(re.escape(cand)), " ", clean)
    terms = words(clean) - STOP
    cuisine = ""
    for value in sorted(cart["cuisines"], key=len, reverse=True):
        key = re.escape(value.casefold().removesuffix("s")) + ("s?" if value.endswith("s") else "")
        if re.search(pattern(key), clean):
            other = words(re.sub(pattern(key), " ", clean)) - STOP
            if other and len(words(value)) == 1 and re.search(r"\w+\s+" + key, clean) and (words(re.split(key, clean)[0]) - STOP):
                continue
            cuisine = value
            terms = other
            break
    explicit = bool(
        cuisine or terms or has_diet or re.search(pattern("meal|food|breakfast|lunch|dinner|spicy|teekha|tikha|mild|khana"), working)
    )
    if re.search(pattern(r"or|either|not|instead|maybe|if|unless|nice|anything|whatever|might|could|thinking|cancel|status|track|previous|last|history|no (?:order|add)|no longer"), working):
        # Do not cancel order if "not <num> only <num>" quantity self-correction
        if not re.search(r"\bnot\s+(?:\d+|one|two|three|four|do|teen)\b.*\b(?:only|sirf)\b", working):
            order = False
    # Translate non-Latin dish names before matching the Latin seed menu.
    if any(c.isalpha() and not c.isascii() for c in clean):
        order = False
    return Intent(requested, cuisine, terms, order and explicit, append, browse, loc_cands)


def command(text, cart):
    text = normalized(text).strip(" .!")
    if re.fullmatch(CLEAR, text):
        return {"action": "clear"}
    removal = re.fullmatch(REMOVE, text)
    if removal:
        wanted = words(removal[1]) - {"the", "my"}
        if wanted & {"allergy", "allergies", "filter", "exclusions", "exclusion"}:
            return None
        matches = [d for d in cart["lines"] if wanted and wanted <= words(d["name"] + " " + d["id"])]
        if len(matches) == 1:
            return {"action": "remove", "dish_id": matches[0]["id"]}
        if len(matches) > 1:
            return {}
        return None
    return None
