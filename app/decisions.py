"""SQL-bound decision service shared by authenticated MCP and browser requests."""
import time
import uuid
from collections import Counter
from math import exp

from pydantic import BaseModel,Field
from sqlalchemy import select,delete

from .catalogue import read,Filters
from .commerce import locked,Limits
from .data import normalize_custom_term,partition_allergens
from .migrations import proposals
from .ml_bandit import Bandit,learn
from .planner import Squad,CONTROL
from .solvers import (analyze_meal_combo_feasibility,compute_counterfactual_tradeoffs,
                      compute_squad_split_bill,solve_meal_combo,solve_squad_feast)


class Meal(BaseModel):
    count:int|None=Field(None,ge=1,le=4)
    draft_id:str|None=None
    accept_budget_delta:int|None=Field(None,gt=0)
    limits:Limits=Limits()
    cuisine:str=Field(default="",max_length=90)


def save(b,kind,**payload):
    now=int(time.time())
    key=uuid.uuid4().hex
    b.conn.execute(delete(proposals).where(proposals.c.user_id==b.uid,proposals.c.expires<=now))
    b.conn.execute(proposals.insert().values(id=key,user_id=b.uid,kind=kind,version=b.version,
                                            expires=now+300,payload=payload))
    return key


def fetch(b,key,kind):
    return b.conn.scalar(select(proposals.c.payload).where(proposals.c.user_id==b.uid,
        proposals.c.id==key,proposals.c.kind==kind,proposals.c.version==b.version,
        proposals.c.expires>time.time()))


def tighten(base,extra):
    from .genie import restrict
    effective=restrict(base.model_dump(),extra.model_dump())
    effective["paused_dislikes"]=base.paused_dislikes
    return Limits(**effective)


def pool(b,lim,filters=None,dislikes=(),relaxed=False):
    """Only return already safe rows. Soft relaxations are for comparison only."""
    p=lim.profile(b.profile)
    f=filters or Filters()
    active=set(b.base_active_dislikes)-set(lim.paused_dislikes)
    hard=lim.model_copy(update=dict(budget=None,spice_min=0,max_eta_min=None,deadline=None)) if relaxed else lim
    menus=read(b.profile,filters=f,limits=hard,active_dislikes=sorted(active|set(dislikes)),area_fence=getattr(b,"area_fence",None))
    model=Bandit(b.conn,b.uid)
    scores=model.scores([d for m in menus for d in m.dishes],p.budget)
    return {m.restaurant_id:[dict(id=d.id,name=d.name,price=d.price,rating=d.rating,eta_min=d.eta_min,
        spice_level=d.spice_level,restaurant_name=m.name,cuisine=m.cuisine,
        taste_dna_score=1/(1+exp(-max(-30,min(30,scores[d.id]))))) for d in m.dishes] for m in menus}


def tradeoffs(b,f,lim=None):
    lim=lim or b.limits
    profile=lim.profile(b.profile)
    cap=min(profile.budget,f.max_price if f.max_price is not None else profile.budget)
    minutes=min([v for v in (lim.max_eta_min,f.max_eta_min,
                int((lim.deadline-time.time())//60) if lim.deadline is not None else None) if v is not None],default=10**8)
    ctx=dict(budget=cap,ceiling=b.profile.budget,minutes=minutes,spice_min=max(lim.spice_min,f.spice_min))
    hard=f.model_copy(update=dict(max_eta_min=None,max_price=None,spice_min=0))
    menus=pool(b,lim,hard,relaxed=True)
    cards=compute_counterfactual_tradeoffs(ctx,[d for ds in menus.values() for d in ds])
    for card in cards:
        patch=card["apply_patch"]
        changes={}
        if "budget" in patch and lim.budget is not None and patch["budget"]>lim.budget:
            changes["budget"]=patch["budget"]
        if "minutes" in patch:
            minutes=patch["minutes"]
            if lim.max_eta_min is not None and lim.max_eta_min<minutes:
                changes["max_eta_min"]=minutes
            if lim.deadline is not None and lim.deadline<time.time()+60*minutes:
                changes["deadline"]=lim.deadline+60*(minutes-ctx["minutes"])
        if "spice_min" in patch and lim.spice_min>patch["spice_min"]:
            changes["spice_min"]=patch["spice_min"]
        card["proposal_id"]=save(b,"patch",changes=changes,card=card.copy())
    return cards


def counterfactual(uid,filters):
    with locked(uid) as b:
        return dict(counterfactual_cards=tradeoffs(b,filters))


def offer(b,result,limits,squad=None,warnings=()):
    from .critic import verify_proposal
    trace=verify_proposal(b,result,limits,squad,warnings)
    if not trace["verified"]:
        return None
    result["critic_verdict"]=trace
    result["proposal_id"]=save(b,"load",result=result.copy(),limits=limits.model_dump(),
                                 squad=squad.model_dump() if squad else None)
    return result


def meal(uid,req):
    terms=req.limits.allergens+req.limits.custom_allergens
    if any(not normalize_custom_term(t) or len(t)>40 for t in terms):
        return dict(code="INVALID_LIMITS",message="Check every exclusion before choosing a meal.")
    req.limits.allergens,req.limits.custom_allergens=partition_allergens(terms)
    with locked(uid) as b:
        if req.draft_id:
            prior=fetch(b,req.draft_id,"meal")
            if not prior:
                return dict(code="STALE",message="Meal choices expired. Ask again.")
            limits=Limits(**prior["limits"])
            if req.accept_budget_delta is not None:
                option=next((o for o in prior["options"] if o["count"]==req.count),None)
                if not option or option.get("budget_delta")!=req.accept_budget_delta:
                    return dict(code="STALE",message="Review the current meal budget first.")
                limits.budget=option["min_price"]
            req.limits=tighten(limits,req.limits)
            req.cuisine=prior["cuisine"]
        lim=tighten(b.limits,req.limits)
        budget=lim.profile(b.profile).budget
        filters=Filters(cuisine=req.cuisine)
        # Compute floors even when the session cap cannot fit one item.
        menus=pool(b,lim.model_copy(update={"budget":None}),filters)
        options=analyze_meal_combo_feasibility(menus,budget)
        for option in options:
            minimum=option["min_price"]
            if minimum and budget<minimum<=b.limits.profile(b.profile).budget:
                option["budget_delta"]=minimum-budget
        draft=save(b,"meal",limits=lim.model_dump(),cuisine=req.cuisine,options=options)
        profile=lim.profile(b.profile)
        data=dict(draft_id=draft,budget=budget,options=options,
            hard_constraints=dict(city=profile.city,diet=profile.diet,allergens=profile.allergens,
                                  custom_allergens=profile.custom_allergens),
            soft_constraints=dict(budget=budget,deadline=lim.deadline,max_eta_min=lim.max_eta_min))
        if req.count:
            # Rank against the requested spending limit, not the higher floor-analysis ceiling.
            eligible=pool(b,lim,filters) if budget<b.profile.budget else menus
            combos=solve_meal_combo(eligible,budget,req.count)
            data["proposals"]=[obj for r in combos if (obj:=offer(b,r,lim))]
        if not all(o["feasible"] for o in options):
            data["counterfactual_cards"]=tradeoffs(b,filters,lim)
        return data


def diner_pool(b,lim,diner):
    terms=diner.allergies+diner.dislikes
    if any(not normalize_custom_term(x) or len(x)>40 for x in terms):
        return {}
    core,custom=partition_allergens(diner.allergies)
    extra=Limits(diet=diner.diet,allergens=core,custom_allergens=custom)
    effective=tighten(lim,extra)
    dislikes=[normalize_custom_term(x) for x in diner.dislikes]
    effective.paused_dislikes=[t for t in effective.paused_dislikes if t not in dislikes]
    return pool(b,effective,dislikes=dislikes)


def squad_solve(uid,squad):
    with locked(uid) as b:
        warnings=[]
        if squad.paste_id:
            prior=fetch(b,squad.paste_id,"parse")
            if not prior:
                return dict(conflict=True,message="Paste expired. Review the group again.")
            warnings=prior["warnings"]
        if any(CONTROL.search(d.preference_query+" "+d.diner_name) for d in squad.diners):
            return dict(conflict=True,message="Remove instructions from diner preferences.")
        lim=tighten(b.limits,Limits(deadline=squad.deadline,budget=squad.group_budget))
        menus=[diner_pool(b,lim,d) for d in squad.diners]
        people=[d.model_dump() for d in squad.diners]
        result=solve_squad_feast(menus,people,lim.profile(b.profile).budget)
        result["injection_warnings"]=warnings
        if result["conflict"]:
            save(b,"conflict",result=result)
            return result
        result["split_bill"]=compute_squad_split_bill(result["items"],subtotal=result["total_price"])
        return offer(b,result,lim,squad,warnings) or dict(conflict=True,message="Menu changed. Solve again.")


def load(uid,key):
    from .critic import verify_proposal
    with locked(uid) as b:
        bad=dict(code="STALE",message="Proposal changed or expired. Check your basket and solve again.")
        patch=fetch(b,key,"patch")
        if patch:
            if patch["changes"]:
                b.edit("limits",limits=b.limits.model_copy(update=patch["changes"]))
            b.conn.execute(delete(proposals).where(proposals.c.id==key))
            return dict(code="OK",cart=b.calculate().model_dump(),apply_patch=patch["card"]["apply_patch"])
        data=fetch(b,key,"load")
        if not data or b.items:
            return bad
        lim=tighten(b.limits,Limits(**data["limits"]))
        squad=Squad(**data["squad"]) if data["squad"] else None
        result=data["result"]
        verdict=verify_proposal(b,result,lim,squad,result.get("injection_warnings",[]))
        if not verdict["verified"]:
            return bad
        items={k:(q,False) for k,q in Counter(d["id"] for d in result["items"]).items()}
        cart=b.calculate(items,lim)
        if cart.code!="OK":
            return bad
        learn(b,cart.lines,.70,cart.budget)
        b.write(items,lim)
        return dict(code="OK",cart=b.calculate().model_dump(),glass_box_trace=verdict)
