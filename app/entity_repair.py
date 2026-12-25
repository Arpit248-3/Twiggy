"""Lossless type-based repair. Ambiguous values stay with the owner for review."""
import re
import unicodedata
from rapidfuzz.fuzz import ratio

MOBILE = re.compile(r"(?:\+91[\s-]?)?[6-9]\d{9}")
EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")
COORDS = re.compile(r"(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)")


def signature(value):
    raw = str(value).strip()
    if MOBILE.fullmatch(raw):
        return "phone"
    if EMAIL.fullmatch(raw):
        return "email"
    m = COORDS.fullmatch(raw)
    if m and abs(float(m[1])) <= 90 and abs(float(m[2])) <= 180:
        return "coordinates"
    if re.fullmatch(r"\d{6}", raw):
        return "pincode"
    if re.fullmatch(r"₹?\d{1,5}", raw):
        return "budget"
    if raw and any(c.isalpha() for c in raw) and all(
        c.isalpha() or unicodedata.category(c).startswith("M") or c in " .'-’" for c in raw
    ):
        return "name"
    return "address"


def repair_fields(fields):
    data = dict(fields)
    moves = []
    for dest in ("phone", "email", "budget"):
        if dest not in data:
            continue
        hits = [k for k in ("recipient_name", "name", "phone", "email", "address", "nickname", "budget")
                if data.get(k) and signature(data[k]) == dest]
        if len(hits) != 1 or hits[0] == dest:
            continue
        src = hits[0]
        data[src], data[dest] = data.get(dest), data[src]
        for a,b in ((src,dest), (dest,src)):
            if data[b]:
                moves.append({"from":a, "to":b, "value":data[b]})
    for name in ("recipient_name", "name", "nickname", "city"):
        if data.get(name) and data.get("address") and signature(data[name]) == "address" and (
            any(c.isdigit() for c in str(data[name])) and signature(data["address"]) == "name"
            and ("," in str(data[name]) or len(str(data[name]).split()) >= 3)
        ):
            data[name], data["address"] = data["address"], data[name]
            moves.extend({"from":a,"to":b,"value":data[b]} for a,b in ((name,"address"),("address",name)))
            break
    coord_broken = []
    if "lat" in data and "lng" in data and data["lat"] is not None and data["lng"] is not None:
        try:
            if 90 < abs(float(data["lat"])) <= 180 and abs(float(data["lng"])) <= 90:
                data["lat"], data["lng"] = data["lng"], data["lat"]
                moves.extend({"from":a,"to":b,"value":data[b]} for a,b in (("lat","lng"),("lng","lat")))
        except (TypeError, ValueError):
            coord_broken = ["lat", "lng"]
    broken = [k for k in ("phone","email") if data.get(k) is not None and signature(data[k]) != k]
    for name in ("name", "recipient_name"):
        if data.get(name) and signature(data[name]) != "name":
            broken.append(name)
    if "budget" in data:
        raw = str(data["budget"]).removeprefix("₹")
        if not raw.isdecimal() or not 1 <= int(raw) <= 100000:
            broken.append("budget")
        else:
            data["budget"] = int(raw)
    return data, moves, broken + coord_broken


def resolve_reference(query, rows):
    from .geo_spatial import phonetic_skeleton
    q = " ".join(query.casefold().split())
    if not q:
        return None
    def score(value):
        v = str(value or "").casefold().strip()
        if v == q:
            return 1
        if not v:
            return 0
        a,b = phonetic_skeleton(q),phonetic_skeleton(v)
        return (0.7 * ratio(q,v) + 0.3 * ratio(a,b)) / 100 if a and b else ratio(q,v)/100
    ranked = sorted(((max(score(row.get(k)) for k in ("recipient_name","nickname","landmark_hint","label","address")),row)
                     for row in rows), key=lambda x:-x[0])
    if not ranked or ranked[0][0] < .78 or len(ranked)>1 and ranked[0][0]-ranked[1][0] < .06:
        return None
    return ranked[0][1]
