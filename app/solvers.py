"""Pure optimization kernels. Inputs are verified menu snapshots, never client dish data."""
from collections import Counter
from functools import lru_cache
from math import ceil
import re


@lru_cache(maxsize=1024)
def tokens(s):
    return frozenset(re.findall(r"\w+",s.partition("(")[0].casefold()))


def compute_counterfactual_tradeoffs(user_context,eligible_pool):
    """Scan one soft dimension at a time after all immutable filters."""
    cap,eta,spice=(user_context[k] for k in ("budget","minutes","spice_min"))
    ceiling=user_context["ceiling"]
    axes={"budget":sorted({ceil(cap*.1),30,60,100}),"minutes":[5,10,15],"spice_min":[-1]}
    baseline=[]
    gaps={k:[] for k in axes}
    for d in eligible_pool:
        need=[(k,v) for k,v in (("budget",d["price"]-cap),("minutes",d["eta_min"]-eta),
              ("spice_min",spice-d["spice_level"])) if v>0]
        if not need:
            baseline.append(d)
        elif len(need)==1 and d["price"]<=ceiling:
            k,n=need[0]
            gaps[k].append((n,d))
    best=max((d["rating"] for d in baseline),default=0)
    if len(baseline)>=3 and best>=4.2:
        return []
    options=[]
    for axis,steps in axes.items():
        for delta in steps:
            change=min(delta,ceiling-cap) if axis=="budget" else delta
            unlocked=[d for n,d in gaps[axis] if n<=abs(change)]
            if not unlocked:
                continue
            top=max(unlocked,key=lambda d:(d["rating"],d["taste_dna_score"],-d["price"],d["id"]))
            effort=abs(change)/max(map(abs,steps))
            label={"budget":f"+₹{change} budget","minutes":f"+{change} min ETA","spice_min":"−1 spice level"}[axis]
            card=dict(delta_label=label,unlock_summary=f"Unlocks {len(unlocked)} dishes up to {top['rating']}★",
                top_dish_preview=dict(dish_id=top["id"],**{k:top[k] for k in
                    ("name","restaurant_name","price","eta_min","rating","taste_dna_score")}),
                apply_patch={axis:user_context[axis]+change})
            if not any(o[-1]["apply_patch"]==card["apply_patch"] for o in options):
                options.append((effort,len(unlocked),top["rating"],card))
    front=[a for a in options if not any(b[0]<=a[0] and b[1]>=a[1] and b[2]>=a[2]
             and a[:3]!=b[:3] for b in options)]
    return [a[-1] for a in sorted(front,key=lambda a:(a[0],-a[2],-a[1]))[:3]]


def _prune(states):
    # Cheaper states of equal or greater utility dominate for every remaining suffix.
    high=-float("inf")
    out={}
    for cost in sorted(states):
        if states[cost][0]>high:
            out[cost]=states[cost]
            high=states[cost][0]
    return out


def _knapsack(rows,k,budget,values):
    dp=[{0:(0.,())}]+[{} for _ in range(k)]
    for i,(dish,value) in enumerate(zip(rows,values)):
        p=dish["price"]
        for j in range(min(i+1,k),0,-1):
            out=dp[j]
            for cost,(score,picks) in dp[j-1].items():
                new=cost+p
                if new<=budget and (new not in out or score+value>out[new][0]):
                    out[new]=(score+value,picks+(i,))
            if len(out)>24:
                dp[j]=_prune(out)
    return [max(states.items(),key=lambda kv:(kv[1][0],-kv[0]),default=None) for states in dp[1:]]


def analyze_meal_combo_feasibility(eligible_menus,budget):
    options=[dict(count=i,feasible=False,min_price=None,best_rating=None,sample_preview=[],
                  reason_if_infeasible="No single kitchen has enough eligible items.") for i in range(1,5)]
    for rows in eligible_menus.values():
        cheapest=sorted(d["price"] for d in rows)
        for i,result in enumerate(_knapsack(rows,4,budget,[d["rating"] for d in rows])):
            opt=options[i]
            if len(rows)<=i:
                continue
            minimum=sum(cheapest[:i+1])
            if opt["min_price"] is None or minimum<opt["min_price"]:
                opt["min_price"]=minimum
            if not opt["feasible"]:
                opt["reason_if_infeasible"]=f"Needs at least ₹{opt['min_price']} with these restrictions."
            if result:
                _,(value,indices)=result
                if not opt["feasible"] or value/(i+1)>opt["best_rating"]:
                    opt.update(feasible=True,reason_if_infeasible=None,best_rating=value/(i+1),
                               sample_preview=[rows[j]["name"] for j in indices])
    return options


def solve_meal_combo(eligible_menus,budget,count):
    if count not in range(1,5):
        raise ValueError("Choose one to four dishes")
    best=[]
    for rid,rows in eligible_menus.items():
        if len(rows)<count:
            continue
        terms=[tokens(d["name"]) for d in rows]
        freq=Counter(t for words in terms for t in words)
        diversity=[sum(1/freq[t] for t in sorted(words))/max(1,len(words)) for words in terms]
        values=[.45*d["taste_dna_score"]+.35*d["rating"]/5+.2*bonus for d,bonus in zip(rows,diversity)]
        result=_knapsack(rows,count,budget,values)[-1]
        if result:
            total,(score,picks)=result
            best.append((score,total,rid,[rows[j] for j in picks]))
    return [proposal(rid,items,budget) for _,_,rid,items in sorted(best,key=lambda t:(-t[0],t[1],t[2]))[:2]]


def proposal(rid,items,budget):
    cost=sum(d["price"] for d in items)
    return dict(restaurant_id=rid,restaurant=items[0]["restaurant_name"],items=items,total_price=cost,
        budget_remaining=budget-cost,eta_min=max(d["eta_min"] for d in items),
        avg_rating=sum(d["rating"] for d in items)/len(items),
        taste_dna_fit=sum(d["taste_dna_score"] for d in items)/len(items))


def solve_squad_feast(menus_by_diner,diners,budget):
    """Multiple-choice knapsack. A serving may be ordered for more than one guest."""
    best=None
    closest=(0,None,[dict(diner_name=d["diner_name"],reason="No eligible kitchen for the current diet, exclusions and deadline") for d in diners])
    queries=[frozenset(re.findall(r"\w+",person["preference_query"].casefold())) for person in diners]
    for rid in sorted(set().union(*(m.keys() for m in menus_by_diner))):
        dp={0:(0.,())}
        minima=[]
        for diner,menus,q in zip(diners,menus_by_diner,queries):
            options={}
            for d in menus.get(rid,[]):
                if diner["max_share"] is not None and d["price"]>diner["max_share"]:
                    continue
                relevance=len(q & tokens(d["name"]+" "+d["cuisine"]))/len(q) if q else 0
                value=.4*d["taste_dna_score"]+.35*d["rating"]/5+.25*relevance
                if d["price"] not in options or value>options[d["price"]][0]:
                    options[d["price"]]=(value,d)
            minima.append((min(options,default=float("inf")),diner["diner_name"]))
            new={}
            choices=tuple(_prune(options).items())
            for cost,(score,picks) in dp.items():
                for p,(value,d) in choices:
                    total=p+cost
                    if total>budget:
                        break
                    if total not in new or new[total][0]<score+value:
                        new[total]=(score+value,picks+(d,))
            dp=_prune(new)
        used=0
        missed=[]
        for p,name in sorted(minima):
            if used+p<=budget:
                used+=p
            else:
                missed.append(dict(diner_name=name,reason="No eligible dish within share" if p==float("inf")
                                   else f"Group budget short for ₹{p} minimum"))
        coverage=len(diners)-len(missed)
        if closest[1] is None or coverage>closest[0]:
            closest=(coverage,rid,missed)
        for cost,(value,picks) in dp.items():
            if best is None or (value,-cost)>best[:2]:
                best=(value,-cost,rid,picks)
    if best is None:
        return dict(conflict=True,coverage=max(0,closest[0]),bottlenecks=closest[2],
                    message=f"No single kitchen fits. Closest covers {max(0,closest[0])}/{len(diners)} diners.")
    items=[dict(d,diner_name=person["diner_name"]) for d,person in zip(best[3],diners)]
    return dict(conflict=False,**proposal(best[2],items,budget))


def _hamilton_apportion_paise(total_paise: int, weights: list[int]) -> list[int]:
    """Largest Remainder Method (Hamilton apportionment) guaranteeing exact integer paise sum."""
    if not weights:
        return []
    sign = -1 if total_paise < 0 else 1
    abs_total = abs(int(total_paise))
    w_sum = sum(max(0, int(w)) for w in weights)
    if w_sum <= 0:
        weights = [1] * len(weights)
        w_sum = len(weights)

    floors: list[int] = []
    remainders: list[tuple[int, int, int]] = []
    for idx, w in enumerate(weights):
        num = abs_total * max(0, int(w))
        q, rem = divmod(num, w_sum)
        floors.append(q)
        # Deterministic tie-breaker: largest remainder, smaller weight, earlier index
        remainders.append((-rem, int(w), idx))

    leftover = abs_total - sum(floors)
    for _, _, idx in sorted(remainders)[:leftover]:
        floors[idx] += 1
    return [sign * x for x in floors]


def build_upi_share_uri(vpa: str, payee_name: str, amount: float, note: str = "Twiggy Squad Split") -> str:
    """Build strict NPCI-formatted upi://pay URI (no bank settlement or payment verification claim)."""
    from urllib.parse import quote

    clean_vpa = (vpa or "").strip()
    if not re.fullmatch(r"^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$", clean_vpa):
        raise ValueError("Invalid UPI VPA format (expected handle@bank).")
    amt = round(float(amount), 2)
    if amt <= 0:
        raise ValueError("UPI share amount must exceed zero.")
    clean_name = (" ".join((payee_name or "Squad Host").strip().split()) or "Squad Host")[:60]
    clean_note = (" ".join((note or "Twiggy Squad Split").strip().split()) or "Twiggy Squad Split")[:80]
    return (
        f"upi://pay?pa={quote(clean_vpa, safe='@._-')}"
        f"&pn={quote(clean_name)}"
        f"&am={amt:.2f}"
        f"&cu=INR"
        f"&tn={quote(clean_note)}"
    )


def compute_squad_split_bill(
    diner_items: list[dict],
    subtotal: float | None = None,
    delivery_fee: float = 0.0,
    gst: float = 0.0,
    discount: float = 0.0,
    grand_total: float | None = None,
    vpa: str = "",
    payee_name: str = "Squad Host",
) -> dict:
    """Compute exact proportional split-bill shares via Largest Remainder with zero rounding drift."""
    if not diner_items:
        raise ValueError("Provide at least one diner item to split.")

    norm_diners: list[dict] = []
    for row in diner_items:
        dname = str(row.get("diner_name") or row.get("name") or "Diner").strip()
        qty = int(row.get("quantity", 1) or 1)
        unit_p = float(row.get("price", row.get("item_subtotal", 0)) or 0)
        line_sub = float(row["item_subtotal"]) if row.get("item_subtotal") is not None else unit_p * qty
        paise_sub = int(round(max(0.0, line_sub) * 100))
        norm_diners.append(
            {
                "diner_name": dname,
                "dish_name": str(row.get("dish_name") or row.get("name") or "Dish"),
                "quantity": qty,
                "item_subtotal_paise": paise_sub,
            }
        )

    item_sum_p = sum(d["item_subtotal_paise"] for d in norm_diners)
    sub_p = item_sum_p if subtotal is None else int(round(float(subtotal) * 100))
    fee_p = int(round(float(delivery_fee) * 100))
    gst_p = int(round(float(gst) * 100))
    disc_p = int(round(float(discount) * 100))
    computed_grand_p = sub_p + fee_p + gst_p - disc_p
    grand_p = computed_grand_p if grand_total is None else int(round(float(grand_total) * 100))

    weights = [d["item_subtotal_paise"] for d in norm_diners]
    base_shares = norm_diners if sub_p == item_sum_p else None
    item_alloc = weights if base_shares is not None else _hamilton_apportion_paise(sub_p, weights)
    fee_alloc = _hamilton_apportion_paise(fee_p, weights)
    gst_alloc = _hamilton_apportion_paise(gst_p, weights)
    disc_alloc = _hamilton_apportion_paise(disc_p, weights)

    raw_tot_alloc = [item_alloc[i] + fee_alloc[i] + gst_alloc[i] - disc_alloc[i] for i in range(len(norm_diners))]
    if sum(raw_tot_alloc) != grand_p:
        extra_delta = grand_p - sum(raw_tot_alloc)
        delta_alloc = _hamilton_apportion_paise(extra_delta, weights)
        raw_tot_alloc = [raw_tot_alloc[i] + delta_alloc[i] for i in range(len(norm_diners))]

    # Exact rounding conservation guarantee: sum(share_paise) == grand_p
    assert sum(raw_tot_alloc) == grand_p

    clean_vpa = (vpa or "").strip()
    valid_vpa = False
    if clean_vpa:
        if not re.fullmatch(r"^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$", clean_vpa):
            raise ValueError("Invalid UPI VPA format (expected handle@bank).")
        valid_vpa = True

    shares: list[dict] = []
    wa_lines = [f"Twiggy Squad Split · Total ₹{grand_p / 100:.2f}"]
    for i, d in enumerate(norm_diners):
        exact_rupees = round(raw_tot_alloc[i] / 100.0, 2)
        item_r = round(item_alloc[i] / 100.0, 2)
        fee_r = round(fee_alloc[i] / 100.0, 2)
        gst_r = round(gst_alloc[i] / 100.0, 2)
        disc_r = round(disc_alloc[i] / 100.0, 2)
        upi_uri = (
            build_upi_share_uri(clean_vpa, payee_name, exact_rupees, f"Twiggy split {d['diner_name']}")
            if valid_vpa and exact_rupees > 0
            else None
        )
        shares.append(
            {
                "diner_name": d["diner_name"],
                "dish_name": d["dish_name"],
                "item_subtotal": item_r,
                "delivery_share": fee_r,
                "gst_share": gst_r,
                "discount_share": disc_r,
                "exact_share": exact_rupees,
                "exact_share_paise": raw_tot_alloc[i],
                "upi_uri": upi_uri,
            }
        )
        extra_parts = []
        if fee_r:
            extra_parts.append(f"+₹{fee_r:.2f} del")
        if gst_r:
            extra_parts.append(f"+₹{gst_r:.2f} GST")
        if disc_r:
            extra_parts.append(f"-₹{disc_r:.2f} disc")
        extra_txt = f" ({', '.join(extra_parts)})" if extra_parts else ""
        wa_lines.append(f"- {d['diner_name']}: {d['dish_name']} · ₹{item_r:.2f}{extra_txt} => ₹{exact_rupees:.2f}")

    wa_lines.append("Note: Simulated order calculation only; settle UPI externally if collecting from friends.")
    return {
        "subtotal": round(sub_p / 100.0, 2),
        "delivery_fee": round(fee_p / 100.0, 2),
        "gst": round(gst_p / 100.0, 2),
        "discount": round(disc_p / 100.0, 2),
        "grand_total": round(grand_p / 100.0, 2),
        "grand_total_paise": grand_p,
        "sum_of_shares_paise": sum(raw_tot_alloc),
        "conservation_ok": sum(raw_tot_alloc) == grand_p,
        "shares": shares,
        "whatsapp_text": "\n".join(wa_lines),
        "upi_vpa": clean_vpa if valid_vpa else None,
        "simulation_disclaimer": "Manual settlement / UPI link share only — Twiggy does not verify bank payments.",
    }
