"""Deterministic audits. Never let a model attest to its own arithmetic or consent."""
from collections import Counter
import time

from .planner import AgentPlan


def plan_for(kind,cart,count=None):
    return AgentPlan(goal_summary=kind.replace("_"," ").capitalize(),intent_kind=kind,
        requested_item_count=count,needs_clarification=kind=="meal_composition" and count is None,
        hard_constraints={k:cart.get(k) for k in ("city","diet","allergens","custom_allergens","active_dislikes")},
        soft_constraints=dict(budget=cart.get("budget"),deadline=(cart.get("limits") or {}).get("deadline")),
        planned_steps=["Read eligible menu","Optimize","Verify","Request approval"] if kind in ("meal_composition","squad_feast")
            else ["Read owner state","Check constraints","Verify before action"])


def verify_geo_grounding(geo_ctx: dict | None) -> tuple[bool, str]:
    """Independently re-verify geo results against SQL coordinates and sklearn BallTree bounds."""
    if not geo_ctx:
        return True, ""
    from . import geo_spatial, ml_location
    cities = geo_spatial.ensure_spatial_index()
    city = str(geo_ctx.get("city") or "")
    data = cities.get(city)
    if not data:
        return False, "Missing spatial city index"
    by_id = {s["id"]: s for s in data.stores}
    mode = geo_ctx.get("mode")

    if mode in ("area_fence", "landmark"):
        lat = float(geo_ctx["anchor_lat"])
        lng = float(geo_ctx["anchor_lng"])
        rad = float(geo_ctx["radius_km"])
        tree_ids = {h["id"] for h in geo_spatial.query_radius(city, lat, lng, rad, only_open=True)}
        for rid in geo_ctx.get("restaurant_ids") or []:
            st = by_id.get(rid)
            if not st or rid not in tree_ids:
                return False, f"{rid} outside BallTree {rad} km radius"
            if ml_location.haversine_km(lat, lng, float(st["lat"]), float(st["lng"])) > rad + 1e-4:
                return False, f"{rid} failed Haversine distance check"
        return True, ""

    if mode == "wrong_locality":
        lat = float(geo_ctx["anchor_lat"])
        lng = float(geo_ctx["anchor_lng"])
        rad = float(geo_ctx["radius_km"])
        in_tree = {h["id"] for h in geo_spatial.query_radius(city, lat, lng, rad, only_open=True)}
        for rid in geo_ctx.get("out_of_locality_ids") or []:
            st = by_id.get(rid)
            if not st or rid in in_tree:
                return False, f"{rid} is actually inside {rad} km"
        for rid in geo_ctx.get("alternatives_ids") or []:
            if rid not in in_tree:
                return False, f"Alternative {rid} outside {rad} km BallTree"
        return True, ""

    if mode == "corridor":
        hits = {
            h["id"]
            for h in geo_spatial.query_corridor(
                city,
                float(geo_ctx["start_lat"]),
                float(geo_ctx["start_lng"]),
                float(geo_ctx["end_lat"]),
                float(geo_ctx["end_lng"]),
                float(geo_ctx["corridor_width_km"]),
                only_open=True,
            )
        }
        for rid in geo_ctx.get("restaurant_ids") or []:
            if rid not in hits:
                return False, f"{rid} outside corridor bounds"
        return True, ""

    if mode == "branch_disambiguation":
        pin_lat = float(geo_ctx["pin_lat"])
        pin_lng = float(geo_ctx["pin_lng"])
        for o in geo_ctx.get("outlets") or []:
            rid = o.get("restaurant_id")
            st = by_id.get(rid)
            if not st or not st["is_open"]:
                return False, f"Outlet {rid} missing or closed"
            actual = ml_location.haversine_km(pin_lat, pin_lng, float(st["lat"]), float(st["lng"]))
            if abs(actual - float(o.get("distance_km", -1))) > 0.05:
                return False, f"Outlet {rid} distance mismatch"
        return True, ""

    return False, f"Unknown geo mode {mode}"


def audit(cart,plan,steps,*,injection_safe=True,gate=True,taste=False,reason="",warnings=(),now=None,geo_grounding=None):
    lines=cart.get("lines",[])
    total=sum(d["price"]*d.get("quantity",1) for d in lines)
    flags=set(cart.get("restrictions",[]))
    for d in lines:
        flags.update(d.get("restrictions",[]))
    exclusions=set(cart.get("allergens",[]))
    limits=cart.get("limits",{})
    deadline=limits.get("deadline")
    eta=cart.get("eta_min",0)
    slack=(deadline-(time.time() if now is None else now))/60-eta if deadline is not None else None
    unverified=cart.get("unverified_custom_allergens",[])
    diet=cart.get("diet")
    valid_diet=all(diet=="nonveg" or (d["veg_type"]=="veg" and (diet!="jain" or d["jain_friendly"]))
                   or (diet=="eggetarian" and d["veg_type"]=="egg") for d in lines)
    checks=dict(
        price_math_verified=total==cart.get("total",0) and total<=cart.get("budget",0),
        allergy_ml_verified=not any("allergen" in s.casefold() or "derivative" in s for s in flags)
            and all(d.get("allergens") is not None and not exclusions.intersection(d["allergens"]) for d in lines),
        diet_and_dislikes_verified=valid_diet and not flags.intersection({"Diet conflict","Excluded by dietary dislike"}),
        deadline_buffer_verified=(slack is None or slack>=0) and (limits.get("max_eta_min") is None or eta<=limits["max_eta_min"]),
        injection_guard_verified=injection_safe and cart.get("city")==plan.hard_constraints.get("city"),
        human_gate_verified=gate)
    geo_ok = True
    if geo_grounding is not None:
        geo_ok, geo_reason = verify_geo_grounding(geo_grounding)
        checks["geo_grounding_verified"] = geo_ok
        if not geo_ok and geo_reason:
            reason = f"{reason} · {geo_reason}" if reason else geo_reason
    if not cart:
        for name in ("price_math_verified","allergy_ml_verified","diet_and_dislikes_verified","deadline_buffer_verified"):
            checks[name]=False
    out = dict(plan=plan.model_dump(),tool_steps=steps,critic_checks=[dict(name=k,passed=bool(v)) for k,v in checks.items()],
        verified=bool(cart) and all(checks.values()) and not flags and cart.get("code","OK")=="OK",
        self_corrected=bool(reason),correction_reason=reason,taste_dna_used=taste,
        slack_minutes=round(slack,2) if slack is not None else None,
        unverified_custom_allergens=unverified,injection_warnings=list(warnings))
    if geo_grounding is not None:
        out["geo_grounding_verified"] = bool(geo_ok)
    return out


def verify_proposal(b,result,lim,squad=None,warnings=()):
    from .decisions import diner_pool
    picks=result["items"]
    items={k:(q,False) for k,q in Counter(d["id"] for d in picks).items()}
    cart=b.calculate(items,lim).model_dump()
    actual={d["id"]:d for d in cart["lines"]}
    consistent=(bool(picks) and result["restaurant_id"]==cart["restaurant_id"]
        and result["total_price"]==cart["total"] and result["eta_min"]==cart["eta_min"]
        and all(d["id"] in actual and all(d[k]==actual[d["id"]][k] for k in ("name","price","eta_min","rating")) for d in picks))
    if squad:
        consistent &= len(squad.diners)==len(picks)
        for guest,d in zip(squad.diners,picks):
            allowed=diner_pool(b,lim,guest).get(result["restaurant_id"],[])
            consistent &= any(x["id"]==d["id"] for x in allowed) and d["diner_name"]==guest.diner_name
            consistent &= guest.max_share is None or d["price"]<=guest.max_share
        from .data import partition_allergens
        cart["unverified_custom_allergens"]=sorted(set(cart["unverified_custom_allergens"]+
            [term for diner in squad.diners for term in partition_allergens(diner.allergies)[1]]))
    else:
        consistent &= len(items)==len(picks)
    kind="squad_feast" if squad else "meal_composition"
    plan=plan_for(kind,cart,None if squad else len(items))
    trace=audit(cart,plan,[dict(name=kind,code=cart["code"])],taste=True,warnings=warnings)
    trace["verified"] &= consistent
    return trace


def correct_selection(proposed,eligible,budget):
    """One repair pass for a proposed selection. Never substitute or change a live cart."""
    valid=[]
    rejected=[]
    remaining=budget
    for dish_id in proposed:
        d=eligible.get(dish_id)
        if not d or d.get("restrictions"):
            rejected.append("Removed ineligible dish")
        elif d["price"]>remaining:
            rejected.append("Removed dish exceeding the remaining budget")
        else:
            remaining-=d["price"]
            valid.append(dish_id)
    verified=all(k in eligible and not eligible[k].get("restrictions") for k in valid)
    verified &= sum(eligible[k]["price"] for k in valid)<=budget
    return dict(ids=valid if verified else [],self_corrected=bool(rejected) and verified,
                correction_reason=", ".join(rejected),verified=verified)


def review_search(result,cart,plan,steps,taste):
    """Audit alternatives individually, never sum the prices of mutually exclusive options."""
    now=time.time()
    accepted={}
    menus=[]
    rejected=set()
    for menu in result["restaurants"]:
        rows=[]
        for d in menu["dishes"]:
            candidate=dict(cart,code="OK",lines=[d],total=d["price"],eta_min=d["eta_min"],
                           city=menu["city"],restrictions=d["restrictions"])
            check=audit(candidate,plan,[],now=now)
            if not menu["is_open"] or not check["verified"]:
                rejected.update(c["name"] for c in check["critic_checks"] if not c["passed"])
                rejected.update(d["restrictions"])
                if not menu["is_open"]:
                    rejected.add("closed kitchen")
                continue
            accepted[d["id"]]=d
            rows.append(d)
        if rows:
            menus.append(dict(menu,dishes=rows))
    suggestion=result.get("suggestion")
    if suggestion and accepted.get(suggestion["id"])!=suggestion:
        rejected.add("suggestion outside the verified menu")
        result.update(suggestion=None,reason=None)
    reason="Removed conflicting alternatives · "+", ".join(sorted(rejected)) if rejected else ""
    if rejected:
        result.update(restaurants=menus,matches=len(accepted),restaurant_count=len(menus),
                      cheapest=min((d["price"] for d in accepted.values()),default=None),
                      fastest=min((d["eta_min"] for d in accepted.values()),default=None))
    slowest=max(accepted.values(),key=lambda d:d["eta_min"],default=None)
    final=dict(cart,code="OK",lines=[slowest] if slowest else [],restrictions=[],
               total=slowest["price"] if slowest else 0,eta_min=slowest["eta_min"] if slowest else 0)
    return audit(final,plan,steps,reason=reason,taste=taste,now=now)


def safe_text(text):
    """Free text from a model may be shown only if it carries no numbers, prices, markup or pasted instructions."""
    from .planner import hostile_message
    return not hostile_message(text) and not any(c.isdigit() or c in "₹{}<>" for c in text)


def safe_question(text):
    return text.endswith(("?","？")) and safe_text(text)


def audit_actions(verdict,session):
    from .semantic_brain import priority
    ranks=[priority(a) for a in session.executed]
    checks={"action_order_verified":ranks==sorted(ranks)}
    for a in session.executed:
        if a.kind=="compare_or_clarify":
            checks["comparison_grounded"]=all(d["eta_band"]["eta_low"]<=d["eta_min"]<=d["eta_band"]["eta_high"]
                for d in session.memory["last_suggestions"])
        if a.kind=="manage_recipients":
            checks["entity_repair"]=all(r["from"]!=r["to"] for r in session.repairs)
        if a.kind=="order_status":
            from .orders import history
            checks["order_owner_verified"]=not a.order_id or a.order_id not in session.reply or any(
                o.order_id==a.order_id for o in history(session.user_id))
    verdict["critic_checks"].extend(dict(name=k,passed=v) for k,v in checks.items())
    verdict["verified"]=verdict["verified"] and all(checks.values())
