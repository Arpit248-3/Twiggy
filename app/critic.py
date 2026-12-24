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


def audit(cart,plan,steps,*,injection_safe=True,gate=True,taste=False,reason="",warnings=(),now=None):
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
    if not cart:
        for name in ("price_math_verified","allergy_ml_verified","diet_and_dislikes_verified","deadline_buffer_verified"):
            checks[name]=False
    return dict(plan=plan.model_dump(),tool_steps=steps,critic_checks=[dict(name=k,passed=bool(v)) for k,v in checks.items()],
        verified=bool(cart) and all(checks.values()) and not flags and cart.get("code","OK")=="OK",
        self_corrected=bool(reason),correction_reason=reason,taste_dna_used=taste,
        slack_minutes=round(slack,2) if slack is not None else None,
        unverified_custom_allergens=unverified,injection_warnings=list(warnings))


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
