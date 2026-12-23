"""Extract explicit restrictions and bind proposed tool calls to the current utterance."""
import re
import unicodedata
from dataclasses import dataclass
from datetime import timedelta

# Lexical aliases only. SQL supplies all supported locations, cuisines and candidate IDs.
ALLERGENS = {
    "soy": "soy|soya|soybeans?|सोया|सोयाबीन|சோயா|ಸೋಯಾ|সয়া|సోయా",
    "peanut": "peanuts?|groundnuts?|moongph?ali|moongfali|mungfali|मूंगफली|मूँगफली|शेंगदाणे|வேர்க்கடலை|ಕಡಲೆಕಾಯಿ|চিনাবাদাম|వేరుశెనగ",
    "tree_nut": "tree[ _-]?nuts?|almonds?|cashews?|walnuts?|badam|kaju|बादाम|काजू|முந்திரி|ಗೋಡಂಬಿ",
    "gluten": "gluten|wheat|geh[uoon]+|गेहूँ|गेहूं|ग्लूटेन|கோதுமை|ಗೋಧಿ|গম|గోధుమ",
    "dairy": "milk|dairy|doodh|dudh|दूध|डेयरी|பால்|ಹಾಲು|দুধ|పాలు",
    "egg": "eggs?|anda|ande|अंडा|अंडे|अण्डा|முட்டை|ಮೊಟ್ಟೆ|ডিম|గుడ్డు",
    "shellfish": "shell[ -]?fish|shrimps?|prawns?|crab|झींगा|शेलफिश|இறால்|ಸೀಗಡಿ|চিংড়ি|రొయ్యలు",
}
DIETS = {"jain":"jain|जैन|ஜெயின்|ಜೈನ", "eggetarian":"eggetarian|eggitarian",
         "nonveg":"non[ -]?veg(?:etarian)?|मांसाहारी|அசைவம்|ಮಾಂಸಾಹಾರಿ",
         "veg":"veg(?:etarian)?|शाकाहारी|சைவம்|ಸಸ್ಯಾಹಾರಿ|নিরামিষ|శాకాహారం"}
CITY_ALIASES = {"bangalore":"bengaluru","बेंगलुरु":"bengaluru","ಬೆಂಗಳೂರು":"bengaluru",
    "चेन्नई":"chennai","சென்னை":"chennai","दिल्ली":"delhi","मुंबई":"mumbai",
    "पुणे":"pune","हैदराबाद":"hyderabad","హైదరాబాద్":"hyderabad"}
AVOID = r"allerg\w*|intoleran\w*|avoid|exclude|without|no|free|hold|skip|nahi|nahin|mat|bina|se parhez|एलर्जी|नहीं|बिना|வேண்டாம்|ஒவ்வாமை|ಬೇಡ|ಅಲರ್ಜಿ|ছাড়া|వద్దు"
ORDER = r"order|add|bring|deliver|send|buy|get me|i want|i would like|bhej(?: do)?|mangao|lao|chahiye|ऑर्डर|भेजो|भेज दो|மாட்டீர்களா|ஆர்டர்|ಆರ್ಡರ್"
BROWSE = r"browse|find|suggest|recommend|show|list|search|options?|what|which|can i|don['’]?t|do not|not yet|never|mat|दिखाओ|मत|பட்டியல்"
CLEAR = r"(?:please )?(?:clear|empty|reset) (?:my |the )?(?:basket|cart)(?: please)?|cart (?:khaali|khali|clear) karo|कार्ट खाली करो"
REMOVE = r"(?:please )?(?:remove|delete|drop|hatao) (.+?)(?: from (?:the |my )?(?:cart|basket))?"
STOP = set("""a an the my from at in for me i am have with please and only some any something meal meals dinner breakfast lunch snack food dish dishes cuisine restaurant kitchen cart basket of to it this that today now one two three four plate plates portion portions ek do teen mujhe mein mai ka ki ke hai ko de dena khana khane wala spicy mild teekha kam light under below less than rupees rs inr up within max maximum budget cap arrives arrive by before delivery minutes min mins minute tak andar allergy allergic without no avoid free exclude hai nahi bilkul se bina ho""".split())


def normalized(s):
    raw=unicodedata.normalize("NFKC",s).casefold()
    return " ".join("".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in raw).split())


def pattern(words):
    return rf"(?<!\w)(?:{words})(?!\w)"


def dietary(text):
    changes={}
    for diet,words in DIETS.items():
        if re.search(pattern(words),text):
            changes["diet"]=diet
            break
    excluded=set()
    for clause in re.split(r"[.;!?]",text):
        if not re.search(pattern(AVOID),clause):
            continue
        for tag,words in ALLERGENS.items():
            if re.search(pattern(words),clause):
                excluded.add(tag)
        if re.search(pattern(r"nuts?|नट्स"),re.sub(pattern(ALLERGENS["tree_nut"]),"",clause)):
            excluded.update(("peanut","tree_nut"))
    if excluded:
        changes["allergens"]=sorted(excluded)
    return changes


def targets(text,now):
    out=dietary(text)
    duration=r"\s*(?:minutes?|mins?|मिनट|ನಿಮಿಷ|நிமிட\w*|घंटे?|hours?|hrs?)"
    prices=re.sub(r"\d+"+duration," ",text)
    prices=re.sub(r"(?<=\d),(?=\d{3}\b)","",prices)
    amount=r"(?:₹|rs\.?|inr)?\s*(\d{1,7})(?!\d|[.:]\d)"
    strict=r"(?:under|below|less than|से कम)"
    inclusive=r"(?:within|up to|at most|max(?:imum)?|budget(?: of| is)?|तक)"
    caps=[]
    for label,offset in [(strict,1),(inclusive,0)]:
        caps.extend(int(m)-offset for m in re.findall(pattern(label)+r"\s*"+amount,prices))
    for m in re.finditer(amount+r"\s*(?:rupees|रुपये|rs\.?)?\s*(ke andar|के अंदर|से कम|तक|க்குள்|ಒಳಗೆ)",prices):
        if m.start() and prices[:m.start()].rstrip().endswith(":"):
            continue
        caps.append(int(m[1])-int(m[2] in ("ke andar","के अंदर","से कम")))
    if caps:
        out["budget"]=max(0,min(caps))
    if re.search(pattern(r"less spicy|mild|kam teekha|not spicy|कम तीखा"),text):
        out["spice_max"]=2
    elif re.search(pattern(r"spicy|teekha|तीखा"),text):
        out["spice_min"]=4
    duration_match=re.search(r"(\d{1,3})("+duration+r")",text)
    if duration_match:
        minutes=int(duration_match[1])*(60 if re.search(r"hour|hr|घंट",duration_match[2]) else 1)
        out["max_eta_min"]=minutes
        out["deadline"]=int(now.timestamp())+minutes*60
    clock_text=re.sub(r"(?<![:\d])(1[0-2]|[1-9])\s*([ap]m)\b",r"\1:00\2",text)
    fixed=re.search(r"(?<!\d)([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?(?!\d)",clock_text)
    if fixed:
        h=int(fixed[1])
        if fixed[3] and not 1<=h<=12:
            return out,True
        if fixed[3]:
            h=h%12+(12 if fixed[3]=="pm" else 0)
        elif 1<=h<=12 and not fixed[1].startswith("0"):
            return out,True
        when=now.replace(hour=h,minute=int(fixed[2]),second=0,microsecond=0)
        if "tomorrow" in text:
            when+=timedelta(days=1)
        out["deadline"]=int(when.timestamp())
    return out,False


def words(text):
    return set(re.findall(r"[a-z0-9]+",normalized(text)))


@dataclass
class Intent:
    city: str
    cuisine: str
    terms: set[str]
    order: bool
    append: bool
    browse: bool

    def matches(self,menu,dish):
        return ((not self.cuisine or menu["cuisine"].casefold()==self.cuisine.casefold())
                and self.terms <= words(dish["name"]+" "+dish["id"]))


def intent(text,cart):
    requested=""
    for city in cart["cities"]:
        names=[city.casefold()]+[a for a,b in CITY_ALIASES.items() if b==city.casefold()]
        regex=pattern("|".join(map(re.escape,names)))
        if re.search(regex,text):
            if not requested or city!=cart.get("city"):
                requested=city
            text=re.sub(regex," ",text)
    browse=bool(re.search(pattern(BROWSE),text) or "?" in text)
    order=bool(re.search(pattern(ORDER),text)) and not browse
    append=bool(re.search(pattern(r"add|also|another|as well|aur"),text))
    clean=re.sub(pattern(ORDER+"|"+BROWSE+"|"+AVOID)," ",text)
    for regex in DIETS.values():
        clean=re.sub(pattern(regex)," ",clean)
    if re.search(pattern(AVOID),text):
        for regex in ALLERGENS.values():
            clean=re.sub(pattern(regex)," ",clean)
    clean=re.sub(r"\b\d+\b|[0-9]+(?:am|pm)|\b(?:am|pm|nuts?)\b"," ",clean)
    terms=words(clean)-STOP
    cuisine=""
    for value in sorted(cart["cuisines"],key=len,reverse=True):
        key=re.escape(value.casefold().removesuffix("s"))+("s?" if value.endswith("s") else "")
        if re.search(pattern(key),clean):
            other=words(re.sub(pattern(key)," ",clean))-STOP
            if other and len(words(value))==1 and re.search(r"\w+\s+"+key,clean) and (words(re.split(key,clean)[0])-STOP):
                continue
            cuisine=value
            terms=other
            break
    explicit=bool(cuisine or terms or re.search(pattern("meal|food|breakfast|lunch|dinner|spicy|khana"),text))
    if re.search(pattern(r"or|either|not|instead|maybe|if|unless|nice|anything|whatever|might|could|thinking|cancel|status|track|previous|last|history|no (?:order|add)|no longer"),text):
        order=False
    # Translate non-Latin dish names before matching the Latin seed menu.
    if any(c.isalpha() and not c.isascii() for c in clean):
        order=False
    return Intent(requested,cuisine,terms,order and explicit,append,browse)


def command(text,cart):
    text=text.strip(" .!")
    if re.fullmatch(CLEAR,text):
        return {"action":"clear"}
    removal=re.fullmatch(REMOVE,text)
    if removal:
        wanted=words(removal[1])-{"the","my"}
        matches=[d for d in cart["lines"] if wanted and wanted<=words(d["name"]+" "+d["id"])]
        if len(matches)==1:
            return {"action":"remove","dish_id":matches[0]["id"]}
        return {}
    return None
