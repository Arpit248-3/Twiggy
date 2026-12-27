"""One modality-independent plan per turn. SQL facts stay separate from model proposals."""
import json
import logging
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Annotated, Literal

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select

from . import geo_spatial, ml_location, orders, preferences, planner
from starlette.concurrency import run_in_threadpool
from .data import Diet, engine, fold_allergen_terms, normalize_custom_term
from .entity_repair import repair_fields, resolve_reference, MOBILE, EMAIL, COORDS
from .migrations import (genie_working_memory as memory, transaction, users, invalidate_reviews,
                         carts, saved_recipients, saved_spot_nicknames, user_preferences)


log = logging.getLogger("twiggy.brain")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)


Term = Annotated[str,Field(min_length=1,max_length=80)]


class Update(Strict):
    kind: Literal["update_profile_or_targets"] = "update_profile_or_targets"
    diet: Diet | None = None
    add_allergens: list[Term] = []
    request_remove_allergens: list[Term] = []
    add_dislikes: list[Term] = []
    remove_dislikes: list[Term] = []
    spice_level: int | None = Field(None,ge=0,le=5)
    session_budget: int | None = None
    session_deadline_minutes: int | None = Field(None,ge=1,le=1440)
    session_max_eta: int | None = Field(None,ge=1,le=240)
    profile_budget: int | None = Field(None,ge=1,le=100000)
    clear: list[Literal["deadline","budget","spice","max_eta"]] = []
    save_spot_nickname: Term | None = None
    landmark_hint: Term | None = None


class Person(Strict):
    recipient_name: Term | None = None
    label: Term | None = None
    nickname: Term | None = None
    phone: Term | None = None
    email: Term | None = None
    city: Term | None = None
    landmark_hint: Term | None = None
    address: str | None = Field(None,max_length=240)
    lat: float | None = None
    lng: float | None = None
    diet: Diet | None = None
    allergens: list[Term] = []


class Manage(Strict):
    kind: Literal["manage_recipients"] = "manage_recipients"
    operation: Literal["list","start_add","upsert_one","upsert_batch","select_for_order","select_self","one_time",
                       "suggest_nickname","confirm_repair","remove_draft_item","cancel_workflow"]
    expected_count: int | None = Field(None,ge=1,le=25)
    items: list[Person] = Field(default_factory=list,max_length=25)
    ref_query: Term | None = None


class Diner(Strict):
    """One person in a people intake. Everything but the name is optional: Genie asks for the rest."""
    name: Term
    relation: Term | None = None
    nickname: Term | None = None
    city: Term | None = None
    area: str | None = Field(None,max_length=240)
    phone: Term | None = None
    email: Term | None = None
    diet: Diet | None = None
    allergens: list[Term] = Field(default_factory=list,max_length=12)
    no_allergies: bool = False
    budget: int | None = Field(None,ge=1,le=100000)


class Intake(Strict):
    kind: Literal["people_intake"] = "people_intake"
    people: list[Diner] = Field(default_factory=list,max_length=12)
    drop: list[Term] = Field(default_factory=list,max_length=12)


class GroupSuggest(Strict):
    kind: Literal["group_suggest"] = "group_suggest"
    people: list[Term] = Field(default_factory=list,max_length=12)   # empty: everyone in the group
    wants: str | None = Field(None,max_length=120)


class GroupPick(Strict):
    kind: Literal["group_pick"] = "group_pick"
    person: Term
    item_number: int = Field(ge=1,le=10)


class GroupBill(Strict):
    kind: Literal["group_bill"] = "group_bill"


class GroupShare(Strict):
    kind: Literal["group_share"] = "group_share"


class Distance(Strict):
    kind: Literal["switch_distance_ref"] = "switch_distance_ref"
    ref_type: Literal["recipient","spot","current"]
    ref_query: Term | None = None


class Search(Strict):
    kind: Literal["search_recommend"] = "search_recommend"
    query: str = Field("",max_length=90)
    queries: list[Term] = Field(default_factory=list,max_length=4)
    exclude_terms: list[Term] = Field(default_factory=list,max_length=8)
    max_eta_min: int | None = Field(None,ge=1,le=240)
    min_spice: int | None = Field(None,ge=0,le=5)
    max_spice: int | None = Field(None,ge=0,le=5)
    cuisine: str = ""
    diet_override: Diet | None = None
    max_budget: int | None = Field(None,ge=0,le=100000)
    deadline_minutes: int | None = Field(None,ge=1,le=1440)
    sort_by: Literal["relevance","fastest_eta","cheapest","top_rated"] = "relevance"
    area_mode: Literal["user_current_area","named_area","landmark","corridor"] = "user_current_area"
    area_query: Term | None = None
    recipient_hint: Term | None = None
    shop_name: Term | None = None


class Status(Strict):
    kind: Literal["order_status"] = "order_status"
    order_id: Term | None = None


class Compare(Strict):
    kind: Literal["compare_or_clarify"] = "compare_or_clarify"
    index: int | None = Field(None,ge=1,le=5)


class CartAction(Strict):
    kind: Literal["cart_action"] = "cart_action"
    operation: Literal["add","remove","set_qty","view","preview","confirm","clear"]
    index: int | None = Field(None,ge=1)
    dish_ref: Term | None = None
    quantity: int = Field(1,ge=1,le=99)
    payment_mode: Literal["upi","card","cod","wallet"] | None = None


class MealPlan(Strict):
    kind: Literal["plan_meal"] = "plan_meal"
    count: int | None = Field(None,ge=1,le=4)
    cuisine: str = Field("",max_length=90)
    max_budget: int | None = Field(None,ge=1,le=100000)
    must_have: list[Term] = Field(default_factory=list,max_length=4)       # items the combo has to contain
    exclude_terms: list[Term] = Field(default_factory=list,max_length=8)


class ComboAdd(Strict):
    kind: Literal["combo_add"] = "combo_add"
    number: int = Field(1,ge=1,le=5)


class Say(Strict):
    kind: Literal["say"] = "say"
    topic: Literal["repeat","explain","greeting","help","other"] = "other"
    text: str = Field("",max_length=300)


class Remember(Strict):
    """A short name the user asked Genie to remember: for themself, a saved person, or the place they order to."""
    kind: Literal["remember_name"] = "remember_name"
    what: Literal["me","place","person"]
    nickname: str = Field(min_length=1,max_length=40)
    person: str = Field("",max_length=80)


# A name is letters in any script with spaces, dots, apostrophes or hyphens, at most four words.
# Digits, prices and sentences are not names, so pasted instructions cannot be stored as one.
NAME_WORDS = 4
def name_ok(text):
    words = text.split()
    return bool(words) and len(words) <= NAME_WORDS and all(
        w.replace(".","").replace("'","").replace("-","").isalpha() for w in words)


class Ui(Strict):
    kind: Literal["ui_command"] = "ui_command"
    command: Literal["open_cart","open_profile","open_orders","open_explore","open_recipients","open_how_it_works",
                     "open_inspect","track_order","maximize","minimize","restore","close_genie","set_language",
                     "payment","new_chat","stop_listening","open_chat","go_back"]
    value: str = Field("",max_length=16)


class Answer(Strict):
    kind: Literal["answer_pending"] = "answer_pending"
    decision: Literal["yes","no"]


class Delegate(Strict):
    kind: Literal["delegate_feature"] = "delegate_feature"
    feature: Literal["beat_last_order","squad_feast","corridor","inspect_ops"]
    squad: planner.Squad | None = None
    start: Term | None = None
    end: Term | None = None


class Clarify(Strict):
    kind: Literal["clarify_user"] = "clarify_user"
    question: str = Field(min_length=1,max_length=180)


Action = Annotated[Update|Manage|Distance|Search|Status|Compare|CartAction|Delegate|Clarify|MealPlan|Say|Ui|Answer|Remember
                   |Intake|GroupSuggest|GroupPick|GroupBill|GroupShare|ComboAdd,
                   Field(discriminator="kind")]

# Reading or talking never touches the basket, so an open order review survives these.
READ_ONLY = (Status,Compare,Say,Ui,Clarify,GroupBill)


def read_only(plan):
    return all(isinstance(a,READ_ONLY) or (isinstance(a,CartAction) and a.operation=="view") for a in plan.actions)


def entity_scope(action):
    if isinstance(action,Manage) and action.operation=="select_for_order":
        return "recipient",action.ref_query
    if isinstance(action,Search):
        if action.recipient_hint:
            return "recipient",action.recipient_hint
        if action.area_query:
            return "area",action.area_query
        return "restaurant",action.shop_name
    if isinstance(action,CartAction):
        return "dish",action.dish_ref
    if isinstance(action,Distance) and action.ref_type!="current":
        return ("saved_spot" if action.ref_type=="spot" else "recipient"),action.ref_query
    return None,None


def priority(action):
    return next((i for i,t in enumerate((Update,Manage,Distance)) if isinstance(action,t)),3)


class SemanticTurnPlan(Strict):
    detected_language: Literal["en-IN","hi-IN","hinglish","kn-IN","ta-IN","te-IN","mr-IN","bn-IN","gu-IN","ml-IN","pa-IN"]
    detected_tone: Literal["casual_genz","friendly","direct","formal","impatient"]
    intent_domain: Literal["search","recipient_mgmt","profile_edit","cart_checkout","order_status",
                           "compare_explain","squad","corridor","beat_last","workflow_control","clarify","unclear_audio"]
    preserve_pending_workflow: bool
    actions: list[Action] = Field(min_length=1,max_length=8)


def load_memory(db, uid):
    raw = db.scalar(select(memory.c.state_json).where(memory.c.user_id==uid))
    state = json.loads(raw) if raw else dict(last_suggestions=[], last_turns=[], active_recipient_id=None, pending_workflow=None)
    return state


def save_memory(db,uid,state):
    values = dict(state_json=json.dumps(state,ensure_ascii=False),updated_at=datetime.now(timezone.utc).isoformat())
    if not db.execute(memory.update().where(memory.c.user_id==uid).values(**values)).rowcount:
        db.execute(memory.insert().values(user_id=uid,**values))


def workflow(kind):
    return dict(kind=kind,id=uuid.uuid4().hex,collected_items=[],missing_fields=[],draft_payload={},
                repair_notes=[],created_at=datetime.now(timezone.utc).isoformat())


def retain_draft(uid,kind,raw,broken,repairs):
    with transaction() as db:
        db.execute(select(users.c.id).where(users.c.id==uid).with_for_update())
        state = load_memory(db,uid)
        draft = workflow(kind)
        allowed = set(Person.model_fields)|{"budget","custom_allergens"}
        draft.update(draft_payload={k:v for k,v in raw.items() if k in allowed},
                     missing_fields=broken,repair_notes=repairs)
        state["pending_workflow"] = draft
        save_memory(db,uid,state)


def snapshot(uid,cart,mem):
    with engine.connect() as db:
        def owned(table):
            return [dict(r) for r in db.execute(select(table).where(table.c.user_id==uid)).mappings()]
        recipients,spots = owned(saved_recipients),owned(saved_spot_nicknames)
        profile = db.scalar(select(users.c.profile).where(users.c.id==uid))
        active = preferences.load_preferences(db,uid)["active_recipient"]
        mem["active_recipient_id"] = (active or {}).get("recipient_id")
    return dict(profile=profile,active_constraints=cart.get("limits"),cart=cart,
                recent_orders=[o.model_dump() for o in orders.history(uid,3)],
                saved_recipients=recipients,saved_spots=spots,**mem)


def public_context(ctx):
    # Keep private addresses, draft values, emails, exact coordinates and phones local.
    def clean(v):
        if isinstance(v,dict):
            return {k:clean(x) for k,x in v.items() if k not in
                    ("address","phone","email","delivery_address","user_id","lat","lng","draft_payload","incomplete_items","repair_notes","events")}
        if isinstance(v,list):
            return [clean(x) for x in v]
        return v
    return clean(ctx)




def offline_plan(msg,mem,ctx):
    from .intent import structural_reference
    scores=planner.action_scores(msg)
    idx=structural_reference(msg)
    pending = mem.get("pending_workflow")
    def plan(domain,*actions):
        return SemanticTurnPlan(detected_language="en-IN",detected_tone="direct",intent_domain=domain,
            preserve_pending_workflow=bool(pending),actions=list(actions))
    if pending and max(scores[5:7])>.54:
        return plan("workflow_control",Manage(operation="cancel_workflow" if scores[5]>=scores[6] else "remove_draft_item"))
    # Wanting to check out is a request for the order review, never a dish search. Same word rule
    # as the voice layer (voice_intent.wants_checkout), so both agree on what "order it" means.
    from .voice_intent import _words, decide_offline, wants_checkout
    if wants_checkout(_words(msg)):
        return plan("cart_checkout",CartAction(operation="confirm"))
    # App requests ("open my profile", "make it full screen", "repeat that", a bare greeting) are
    # decided by the same offline matcher the voice layer uses. It is conservative: anything it is
    # not sure about stays a food request and falls through to the grammar below.
    if not pending:
        said=decide_offline(msg)
        page={"cart":"open_cart","orders":"open_orders","profile":"open_profile","explore":"open_explore"}
        if said.kind=="navigate" and said.panel in page:
            return plan("workflow_control",Ui(command=page[said.panel]))
        if said.kind=="command" and said.cmd in ("maximize","minimize","restore","new_chat"):
            return plan("workflow_control",Ui(command=said.cmd))
        if said.kind=="command" and said.cmd=="set_language" and said.arg:
            return plan("workflow_control",Ui(command="set_language",value=said.arg))
        if said.kind=="command" and said.cmd in ("repeat","explain"):
            return plan("compare_explain",Say(topic=said.cmd))
        if said.kind=="chat":
            return plan("compare_explain",Say(topic="greeting"))
    if scores[1]>.30 and not scores[10]:
        return plan("compare_explain",Compare(index=idx if idx and idx<=5 else None))
    if idx and scores[10] and not scores[7]:
        op=("remove","add","set_qty")[scores[11:14].argmax()]
        return plan("cart_checkout",CartAction(operation=op,index=idx))
    if scores[0]>.56 and not scores[8]:
        return plan("order_status",Status())
    if scores[3]>.58 and not scores[10]:
        return plan("cart_checkout",CartAction(operation="view"))
    if scores[4]>.6:
        for key,typ in (("saved_recipients","recipient"),("saved_spots","spot")):
            for row in ctx.get(key,[]):
                for field in ("nickname","recipient_name","landmark_hint"):
                    if row.get(field) and row[field].casefold() in msg.casefold():
                        return plan("search",Distance(ref_type=typ,ref_query=row[field]))
        return plan("search",Distance(ref_type="current"))
    if scores[2] or (pending and pending["kind"]=="recipients" and (MOBILE.search(msg) or COORDS.search(msg))):
        count = re.search(r"\b([1-9]|1\d|2[0-5])\b",msg)
        items = []
        for record in re.split(r"[\n;]",msg):
            pieces = [p.strip() for p in record.split("|")]
            data = {}
            for p in pieces:
                if MOBILE.fullmatch(p):
                    data["phone"]=p
                elif EMAIL.fullmatch(p):
                    data["email"]=p
                elif (coords:=COORDS.fullmatch(p)):
                    data.update(lat=float(coords[1]),lng=float(coords[2]))
                elif p in ctx.get("cities",[]):
                    data["city"]=p
                elif len(pieces)>1 and p:
                    data["address" if "recipient_name" in data else "recipient_name"]=p
            if data:
                items.append(Person(**data))
        return plan("recipient_mgmt",Manage(operation="upsert_batch" if items else "start_add" if count else "list",
                    items=items,expected_count=int(count[1]) if count and not items else None))
    if scores[7] and scores[8] and scores[10]:
        from .intent import analyze_utterance
        limits = analyze_utterance(msg,datetime.now(timezone.utc))["limits"]
        return plan("profile_edit",Update(diet=limits.get("diet"),add_allergens=limits.get("allergens",[]),
            session_budget=limits.get("budget")),Search())
    if re.fullmatch(r"[^\W\d_]{6,}",msg) and not re.search("[aeiouAEIOU]",msg) and msg.isascii():
        return plan("unclear_audio",Clarify(question="Could you repeat that or type what you need?"))
    # Existing local catalogue, meal and cart grammar owns legacy requests.
    area = geo_spatial.extract_spatial_intent(msg)
    return plan("search",Search(area_query=area.get("place_query") if area["mode"] in ("area_fence","landmark") else None,
                                 area_mode="landmark" if area["mode"]=="landmark" else "user_current_area"))


async def plan_turn(user_msg, working_memory, context):
    provider = context.get("provider")
    if provider:
        from .brain_tools import PLANNER_PROMPT
        prompt = PLANNER_PROMPT
        try:
            result = await provider(prompt,context.get("planner_view") or public_context(context["snapshot"]),user_msg)
            if result is not None:
                return SemanticTurnPlan.model_validate_json(result)
        except (httpx.HTTPError,ValueError,KeyError,IndexError,TypeError) as exc:
            # Never silent: a planner that fails on every turn looks like "Genie is not intelligent".
            log.warning("planner_failed type=%s",type(exc).__name__)
            context["unavailable"] = True
            context["planner_error"] = type(exc).__name__
    context["offline"] = True
    return offline_plan(user_msg,working_memory,context["snapshot"])


DIETS=("nonveg","eggetarian","veg","jain")
CONFIRMABLE=("allergen_removal_confirm","profile_change_confirm","cross_city_confirm")
AVOID_ASK_AFTER=4          # searches that refuse the same ingredient before Genie offers to make it permanent
STAGED_TTL_S=600


def stage_change(state,kind,payload):
    """Park a change that loosens a safeguard until the user says yes. Only one can wait at a time."""
    draft=workflow(kind)
    draft["draft_payload"]=payload
    resume=state.get("pending_workflow")
    while resume and resume["kind"] in CONFIRMABLE:
        resume=resume.get("resume")
    draft["resume"]=resume
    state["pending_workflow"]=draft


def staged_question(payload):
    parts=[]
    if payload.get("diet"):
        parts.append(f'change your diet from {payload["diet_from"]} to {payload["diet"]}')
    if payload.get("budget"):
        parts.append(f'raise your saved budget from ₹{payload["budget_from"]} to ₹{payload["budget"]}')
    if payload.get("remove"):
        parts.append("remove "+", ".join(payload["remove"])+" from your allergies")
    if payload.get("add"):
        parts.append("always avoid "+", ".join(payload["add"])+" (I would add it to your allergies, so dishes with it are never suggested)")
    return "Should I "+" and ".join(parts)+"? Nothing has changed yet. Say yes to confirm or no to keep it as it is."


def current_profile(uid):
    with engine.connect() as db:
        return dict(db.scalar(select(users.c.profile).where(users.c.id==uid)))


def apply_update(uid,state,action,*,confirmed=None):
    """Tightening applies at once. Loosening (looser diet, higher budget, dropping an allergy) is staged.

    Returns (notes, question): what changed now, and the yes/no question for what is waiting.
    """
    if action.session_budget is not None and not 1<=action.session_budget<=100000:
        draft=workflow("profile")
        draft.update(draft_payload=action.model_dump(),missing_fields=["session_budget"])
        state["pending_workflow"]=draft
        return [],"Please correct just the budget."
    confirmed=confirmed or {}
    if not any((action.diet,action.add_allergens,action.add_dislikes,action.remove_dislikes,
                action.request_remove_allergens,action.profile_budget,confirmed)):
        return [],""
    for term in action.add_allergens+action.add_dislikes:
        if not normalize_custom_term(term) or len(term)>40:
            raise HTTPException(422,"Please clarify the exclusion.")
    notes,staged=[],{}
    with transaction() as db:
        profile=dict(db.scalar(select(users.c.profile).where(users.c.id==uid).with_for_update()))
        before=json.dumps(profile,sort_keys=True)
        if confirmed.get("diet"):
            profile["diet"]=confirmed["diet"]
            notes.append(f'Your diet is now {profile["diet"]}.')
        if confirmed.get("budget"):
            profile["budget"]=confirmed["budget"]
            notes.append(f'Your saved budget is now ₹{profile["budget"]}.')
        if confirmed.get("remove"):
            gone=set(confirmed["remove"])
            for key in ("allergens","custom_allergens"):
                profile[key]=sorted(set(profile.get(key,[]))-gone)
            notes.append("Removed "+", ".join(sorted(gone))+" from your allergies.")
        if action.diet:
            if action.diet==profile["diet"]:
                notes.append(f'Your diet is already {profile["diet"]}.')
            elif DIETS.index(action.diet)>DIETS.index(profile["diet"]):
                profile["diet"]=action.diet
                notes.append(f'Your diet is now {action.diet}.')
            else:
                staged.update(diet=action.diet,diet_from=profile["diet"])
        if action.profile_budget:
            if action.profile_budget==profile["budget"]:
                notes.append(f'Your saved budget is already ₹{profile["budget"]}.')
            elif action.profile_budget<profile["budget"]:
                profile["budget"]=action.profile_budget
                notes.append(f'Your saved budget is now ₹{action.profile_budget}.')
            else:
                staged.update(budget=action.profile_budget,budget_from=profile["budget"])
        core,custom=fold_allergen_terms(action.add_allergens)
        have=set(profile.get("allergens",[]))|set(profile.get("custom_allergens",[]))
        fresh=[t for t in core+custom if t not in have]
        if fresh:
            profile["allergens"]=sorted(set(profile.get("allergens",[]))|set(core))
            profile["custom_allergens"]=sorted(set(profile.get("custom_allergens",[]))|set(custom))
            if len(profile["allergens"])>24 or len(profile["custom_allergens"])>24:
                raise HTTPException(422,"Review your saved exclusions first.")
            notes.append("Added "+", ".join(fresh)+" to your allergies. Dishes with it are now excluded.")
        elif action.add_allergens:
            notes.append(", ".join(core+custom)+" is already in your allergies.")
        if action.request_remove_allergens:
            rcore,rcustom=fold_allergen_terms(action.request_remove_allergens)
            asked=set(rcore)|set(rcustom)|set(action.request_remove_allergens)
            removed=sorted(asked&(set(profile.get("allergens",[]))|set(profile.get("custom_allergens",[]))))
            if removed:
                staged["remove"]=removed
            else:
                notes.append(", ".join(action.request_remove_allergens)+" is not in your saved allergies.")
        if action.add_dislikes or action.remove_dislikes:
            prefs=preferences.ensure_preferences_writable(db,uid)
            dislikes={d["term"]:d for d in prefs["dietary_dislikes"]}
            for term in action.remove_dislikes:
                dislikes.pop(normalize_custom_term(term),None)
            for term in action.add_dislikes:
                t=normalize_custom_term(term)
                dislikes[t]=dict(term=t,enabled=True)
            db.execute(user_preferences.update().where(user_preferences.c.user_id==uid).values(
                dietary_dislikes=list(dislikes.values())))
            if action.add_dislikes:
                notes.append("I will avoid "+", ".join(action.add_dislikes)+".")
            if action.remove_dislikes:
                notes.append("I will stop avoiding "+", ".join(action.remove_dislikes)+".")
        if json.dumps(profile,sort_keys=True)!=before or action.add_dislikes or action.remove_dislikes:
            db.execute(users.update().where(users.c.id==uid).values(profile=profile))
            invalidate_reviews(db,uid)
            db.execute(carts.update().where(carts.c.user_id==uid).values(version=carts.c.version+1))
    if not staged:
        return notes,""
    only_allergy=set(staged)=={"remove"}
    stage_change(state,"allergen_removal_confirm" if only_allergy else "profile_change_confirm",staged)
    return notes,staged_question(staged)


def collect(draft,action):
    if action.expected_count:
        draft["expected_count"]=action.expected_count
    # Each incomplete record owns its validation errors. Correct only the head.
    queue=list(draft.get("incomplete_items",[]))
    if draft["draft_payload"]:
        queue.insert(0,dict(fields=draft["draft_payload"],missing=draft["missing_fields"]))
    if action.operation=="remove_draft_item":
        if queue:
            queue.pop(0)
        elif draft["collected_items"]:
            draft["collected_items"].pop()
    for person in action.items:
        fields=person.model_dump(exclude_unset=True,exclude_none=True)
        correcting=bool(queue and len(action.items)==1)
        if correcting and fields.get("recipient_name") and "recipient_name" not in queue[0]["missing"]:
            previous=queue[0]["fields"].get("recipient_name")
            correcting=bool(isinstance(previous,str) and previous.casefold()==fields["recipient_name"].casefold())
        base=queue.pop(0)["fields"] if correcting else {}
        raw={**base,**fields}
        row,moves,missing=repair_fields(raw)
        draft["repair_notes"].extend(moves)
        row["label"]=row.get("label") or row.get("nickname") or row.get("recipient_name")
        if isinstance(row.get("lat"),(float,int)) and isinstance(row.get("lng"),(float,int)):
            svc=ml_location.resolve_city_from_coordinates(row["lat"],row["lng"])
            if not svc["serviceable"]:
                missing.extend(["lat","lng"])
            else:
                row.setdefault("city",svc["canonical_city"])
                if str(row["city"]).casefold()!=svc["canonical_city"].casefold():
                    missing.append("city")
        try:
            parsed=preferences.RecipientCreate.model_validate(row)
            if not missing:
                valid=preferences._validate_recipient(parsed)
        except ValidationError as err:
            missing.extend(str(e["loc"][0]) for e in err.errors() if e["loc"][0]!="label" or row.get("recipient_name"))
        except HTTPException as exc:
            missing.append(exc.detail)
        if missing:
            item=dict(fields=row,missing=sorted(set(missing)))
            queue.insert(0 if correcting else len(queue),item)
            continue
        valid.pop("override_preferences",None)
        if valid not in draft["collected_items"]:
            draft["collected_items"].append(valid)
    draft["draft_payload"]=queue[0]["fields"] if queue else {}
    draft["missing_fields"]=queue[0]["missing"] if queue else []
    draft["incomplete_items"]=queue[1:]


def manage(state,action):
    draft=state.get("pending_workflow") or workflow("recipients")
    if action.operation=="cancel_workflow":
        state["pending_workflow"]=draft.get("resume")
        return "Cancelled the current workflow."
    if draft["kind"]!="recipients":
        return "Finish or cancel your current draft first."
    if action.operation=="suggest_nickname" and action.items and draft["collected_items"]:
        item=action.items[0]
        draft["collected_items"][-1].update(item.model_dump(include={"nickname","landmark_hint"},exclude_none=True))
    else:
        collect(draft,action)
    draft["id"]=uuid.uuid4().hex
    state["pending_workflow"]=draft
    k=len(draft["collected_items"])
    n=draft.get("expected_count",k)
    if draft["missing_fields"]:
        return f"{k} ready. Please correct "+", ".join(draft["missing_fields"])+"."
    if not k:
        return "Add recipient name, address, city and map coordinates. You can include a nickname and landmark."
    message=f"{k} of {max(n,k)} ready. "
    if any(not r.get("nickname") for r in draft["collected_items"]):
        message+="Add a short nickname and nearby landmark for easier recall. "
    return message+(f"Add the remaining {n-k} or proceed with {k}?" if n>k else "Review and save these recipients?")


def confirm_workflow(uid,state,command,identifier,nickname=None):
    draft=state.get("pending_workflow")
    if not draft or identifier!=draft["id"]:
        return "Refresh to review the current draft.",[]
    if command=="cancel":
        state["pending_workflow"]=draft.get("resume")
        return ("Okay, I left everything as it was." if draft["kind"] in CONFIRMABLE else "Draft cancelled."),[]
    if draft["kind"] in ("allergen_removal_confirm","profile_change_confirm") and command in ("remove_allergy","confirm"):
        state["pending_workflow"]=draft.get("resume")
        created=datetime.fromisoformat(draft["created_at"])
        if (datetime.now(timezone.utc)-created).total_seconds()>STAGED_TTL_S:
            return "That request expired, so nothing changed. Ask me again if you still want it.",[]
        payload=draft["draft_payload"]
        notes,_=apply_update(uid,state,Update(add_allergens=payload.get("add") or []),
                             confirmed={k:v for k,v in payload.items() if k!="add"})
        return " ".join(notes) or "Nothing needed changing.",["profile","cart","browse"]
    if draft["kind"]=="recipients":
        if command=="nickname" and nickname and nickname.strip() and draft["collected_items"]:
            draft["collected_items"][-1]["nickname"]=nickname.strip()
            draft["id"]=uuid.uuid4().hex
            return "Nickname added to your draft.",[]
        if command=="undo":
            return manage(state,Manage(operation="remove_draft_item")),[]
        if command=="remaining":
            return "Send the next name, address, city and coordinates.",[]
        if command=="repair":
            draft.update(repair_notes=[],id=uuid.uuid4().hex)
            return "Corrections accepted. Review the recipients before saving.",[]
        if command=="save" and draft["collected_items"] and not draft["repair_notes"] and not draft["missing_fields"]:
            with transaction() as db:
                for row in draft["collected_items"]:
                    db.execute(saved_recipients.insert().values(**row,id=uuid.uuid4().hex,user_id=uid,created_at=int(time.time())))
            state["pending_workflow"]=None
            return "Recipients saved.",["recipients"]
    return "Review the missing details first.",[]


def comparison(rows,index=None):
    chosen=[r for r in rows if index is None or r["index"]==index]
    if not chosen:
        return "Search first so I can compare verified suggestions."
    best=max(chosen,key=lambda r:(r["rating"],-r["price"],-r["eta_min"]))
    def details(r):
        band=r["eta_band"]
        return (f'#{r["index"]} {r["name"]} · ₹{r["price"]} · ★{r["rating"]} · '
                f'{band["eta_low"]}–{band["eta_high"]} min · spice {r["spice_level"]}')
    return (f'Highest rating, then lowest price and ETA: #{best["index"]}. '+
            " / ".join(map(details,chosen))+". "+best["taste_dna_reason"])


def status(uid,oid):
    order=next((o for o in orders.history(uid) if not oid or o.order_id==oid),None)
    if not order:
        return "No matching orders yet."
    cart=order.cart
    from .data import restaurants
    with engine.connect() as conn:
        restaurant=conn.scalar(select(restaurants.c.name).where(restaurants.c.id==cart.restaurant_id))
    items=", ".join(f"{d.quantity} × {d.name}" for d in cart.lines)
    band=cart.eta_band or {}
    return (f"Simulated order {order.order_id} · {order.status} · {restaurant or cart.restaurant_id} · {items} · "
            f"₹{cart.total} · {band.get('eta_low',cart.eta_min)}–{band.get('eta_high',cart.eta_min)} min")


def stage_allergies(state,terms):
    """The profile form uses the same staged confirmation as Genie."""
    stage_change(state,"allergen_removal_confirm",{"remove":sorted(terms)})


PHONE_DIGITS = 10          # an Indian mobile number, after a leading +91 or 0 is dropped
GROUP_SHOWN = 3            # suggestions listed per person
GROUP_NEEDS = dict(address="address or landmark",phone="phone",diet="diet",allergies="allergies (or say none)",
                   budget="price limit")


def clean_phone(raw):
    """Ten digits, or None. Spaces, dashes, a leading +91 or a trunk 0 are not part of the number."""
    digits="".join(ch for ch in str(raw or "") if ch.isdigit())
    if len(digits)==PHONE_DIGITS+2 and digits.startswith("91"):
        digits=digits[2:]
    elif len(digits)==PHONE_DIGITS+1 and digits.startswith("0"):
        digits=digits[1:]
    return digits if len(digits)==PHONE_DIGITS else None


def group_entry(group,ref):
    """The person in the current group order that a name or nickname refers to."""
    words=" ".join(str(ref or "").casefold().split())
    return next((p for p in group.get("people",[]) if words and words in
                 (p["name"].casefold(),(p.get("nickname") or "").casefold(),(p.get("relation") or "").casefold())),None)


def group_missing(entry,row):
    """What Genie still has to ask about one person before food can be suggested for them."""
    have=dict(address=not entry.get("address_pending"),phone=bool(row.get("phone")),diet=bool(row.get("diet")),
              allergies=bool(entry.get("allergies_known")),budget=bool(entry.get("budget")))
    return [k for k in GROUP_NEEDS if not have[k]]


def find_person(ref,people):
    """A saved person by close spelling, else by a first name or nickname that only one saved person has."""
    person=resolve_reference(ref,people)
    words=set(ref.casefold().split())
    if person or not words:
        return person
    hits=[p for p in people if words<=set(" ".join(str(p.get(k) or "") for k in ("recipient_name","nickname","label")).casefold().split())]
    return hits[0] if len(hits)==1 else None


def listing(picks,label=""):
    """Numbered suggestions, exactly as saved for follow-ups ("add the second one")."""
    def row(r):
        band=r.get("eta_band") or {}
        eta=f'{band["eta_low"]}–{band["eta_high"]}' if band else str(r["eta_min"])
        return f'#{r["index"]} {r["name"]} from {r["restaurant_name"]} · ₹{r["price"]} · {eta} min · ★{r["rating"]}'
    return f'Found {len(picks)} option{"s" if len(picks)!=1 else ""}{" for "+label if label else ""}: '+"; ".join(map(row,picks))+"."


def explanation(rows):
    if not rows:
        return "Ask me for something to eat first, then I can explain the options."
    def row(r):
        band=r.get("eta_band") or {}
        ontime=f', about {round(band["on_time_prob"]*100)}% likely on time' if band.get("on_time_prob") is not None else ""
        return (f'#{r["index"]} {r["name"]} is from {r["restaurant_name"]} ({r["locality_label"]}). It costs ₹{r["price"]}, '
                f'is rated {r["rating"]}, has spice level {r["spice_level"]} of 5 and should arrive in about {r["eta_min"]} min{ontime}.')
    best=max(rows,key=lambda r:(r["rating"],-r["price"],-r["eta_min"]))
    return (" ".join(map(row,rows[:3]))+f' I rank by rating, then price, then arrival time, so #{best["index"]} is my pick. '
            "Every option already passes your diet, allergy and budget rules. "+(best.get("taste_dna_reason") or ""))


def limits_line(cart):
    lim=cart.get("limits") or {}
    bits=[f'up to ₹{cart["budget"]}',cart["diet"]]
    if cart.get("allergens") or cart.get("custom_allergens"):
        bits.append("no "+", ".join(cart.get("allergens",[])+cart.get("custom_allergens",[])))
    if lim.get("max_eta_min"):
        bits.append(f'within {lim["max_eta_min"]} min')
    if lim.get("spice_min",0)>0 or lim.get("spice_max",5)<5:
        bits.append(f'spice {lim.get("spice_min",0)}–{lim.get("spice_max",5)}')
    return f'{cart["city"]} · '+" · ".join(bits)


def named_but_excluded(request,query):
    """Dishes in the user's city whose own name contains the words but which the server excludes, with its reasons.

    The search tool returns eligible dishes only, so on an empty result this is how Genie can say
    "the cheapest one costs ₹X" instead of "not on the menu". Same profile, limits and rules as the tool.
    """
    from . import auth, catalogue, commerce
    row=auth.resolve(auth.authorization(request))
    if not row or not query.strip():
        return []
    limits=commerce.Limits(**row.get("limits",{}))
    profile,dislikes,_=preferences.resolve_effective_context(row["profile"],preferences.normalize_prefs_row(row))
    paused=set(limits.paused_dislikes or [])
    menus=catalogue.read(profile,None,limits=limits,active_dislikes=[d for d in dislikes if d not in paused])
    words=query.strip().casefold()
    return [dict(name=d.name,price=d.price,restrictions=list(d.restrictions)) for m in menus for d in m.dishes
            if words in d.name.casefold() and d.restrictions]


def why_empty(results,cart,label):
    """Say truthfully why nothing matched, from the server's own exclusion reasons."""
    blocked=[d for found in results for d in found.get("excluded",[])]
    over=[d for d in blocked if all("budget" in r.casefold() for r in d["restrictions"])]
    what=label or "dishes"
    if over:
        cheapest=min(d["price"] for d in over)
        return (f'Nothing for {what} fits ₹{cart["budget"]} in {cart["city"]}. The cheapest match costs ₹{cheapest}. '
                f'Say a limit of ₹{cheapest} or more and I will show it.')
    if blocked:
        reasons=sorted({r for d in blocked for r in d["restrictions"]})[:3]
        return f'I found {what} in {cart["city"]}, but every match is excluded: '+", ".join(reasons)+". Your safety rules stay on."
    return f'I could not find {what} on the {cart["city"]} menu ({limits_line(cart)}). Try another dish or cuisine?'


def remember_search(results,uid,sort="relevance",exclude=(),prefer_diet=None):
    from .ml_bandit import Bandit
    from itertools import zip_longest
    with engine.connect() as db:
        reason = Bandit(db,uid).dna()["summary"]
    avoid=[t.casefold() for t in exclude]
    def rows_of(result):
        return [(m,d) for m in result["restaurants"] for d in m["dishes"] if not d["restrictions"]
                and not any(t in d["name"].casefold() for t in avoid)]
    groups=[rows_of(r) for r in (results if isinstance(results,list) else [results])]
    # Several searched dishes take turns so each one is represented in the top five.
    rows,seen=[],set()
    for pair in (p for tier in zip_longest(*groups) for p in tier if p):
        if pair[1]["id"] not in seen:
            seen.add(pair[1]["id"])
            rows.append(pair)
    if sort != "relevance":
        rows.sort(key=lambda pair: {"cheapest":pair[1]["price"],"top_rated":-pair[1]["rating"],
                                    "fastest_eta":pair[1]["eta_min"]}[sort])
    if prefer_diet == "nonveg":
        # Asymmetric diet ranking: non-veg diners see non-veg options first; veg/egg serve only as fallback.
        rows.sort(key=lambda pair: 0 if pair[1].get("veg_type") == "nonveg" else 1)
    saved=[]
    cities=geo_spatial.ensure_spatial_index()
    for menu,d in rows[:5]:
        rid=menu["restaurant_id"]
        city=cities[menu["city"]]
        store=city.stores[city.id_to_idx[rid]]
        saved.append(dict(index=len(saved)+1,dish_id=d["id"],restaurant_id=rid,restaurant_name=menu["name"],
            locality_label=geo_spatial.format_coord_fallback(menu["city"],store["lat"],store["lng"]),
            on_time_prob=(d.get("eta_band") or {}).get("on_time_prob"),taste_dna_reason=reason,
            **{k:d[k] for k in ("name","price","rating","spice_level","eta_min","eta_band","veg_type")}))
    return saved


async def execute(session,plan,ctx,request,turn):
    from .genie import frame
    from . import critic, ops, reorder_memory
    uid=session.user_id
    state=session.memory
    session.plan=critic.plan_for("browse",session.cart)
    original_lines=session.cart["lines"]

    async def refresh():
        async for event in session.invoke("view_cart",{}):
            yield event
        session.plan=critic.plan_for("browse",session.cart)

    async def set_limits(limits):
        """Replace this order's limits. When the server refuses them, says why and sets session.halted."""
        if limits.get("deadline") and limits["deadline"]<=time.time():
            limits["deadline"]=None
        if limits!=session.cart["limits"]:
            async for event in session.invoke("edit_cart",dict(action="limits",limits=limits,expected_version=session.cart["version"])):
                yield event
            if session.cart["limits"]!=limits:
                yield session.say(session.cart.get("message") or "Review your limits before continuing.")
                session.halted=True

    async def search(action):
        """Run the catalogue search for one Search action and remember the eligible picks."""
        results=[]
        for query in (action.queries or [action.query])[:4]:
            async for event in session.invoke("search_restaurants",dict(query=query,cuisine=action.cuisine,time_preference=True)):
                yield event
            found=session.result
            words=(query or "").strip().casefold()
            if words:
                # The tool also matches a kitchen's name and cuisine. When the words name a dish, only
                # that dish counts: "dosa" must not list desserts from a kitchen called "Dosa Junction".
                named=[{**m,"dishes":[d for d in m["dishes"] if words in d["name"].casefold()]} for m in found["restaurants"]]
                named=[m for m in named if m["dishes"]]
                if named:
                    found={**found,"restaurants":named}
                else:
                    excluded=await run_in_threadpool(named_but_excluded,request,query)
                    if excluded:
                        found={**found,"restaurants":[],"excluded":excluded}
            results.append(found)
        if action.shop_name:
            ids={s["id"] for s in geo_spatial.match_brand_or_shop(session.cart["city"],action.shop_name)["stores"]}
            results=[{**r,"restaurants":[m for m in r["restaurants"] if m["restaurant_id"] in ids]} for r in results]
        session.found=results
        eff_diet=session.cart.get("diet")
        prefer_diet="nonveg" if (eff_diet=="nonveg" and not action.diet_override) else None
        state["last_suggestions"]=remember_search(results,uid,action.sort_by,action.exclude_terms,prefer_diet=prefer_diet)
        state["last_search"]=action.model_dump(exclude={"max_budget","deadline_minutes","recipient_hint","area_query","area_mode"})

    async def switch_recipient(body,label,resume_payload):
        """Change who the order is for. A basket from another city is never emptied without a yes."""
        try:
            await preferences.switch_session_recipient(request,body)
        except HTTPException as exc:
            detail=exc.detail if isinstance(exc.detail,dict) else {}
            if exc.status_code!=409 or detail.get("code")!="CROSS_CITY_CART":
                raise
            stage_change(state,"cross_city_confirm",dict(resume_payload,target_city=detail["target_city"],
                                                         current_city=detail["current_city"],label=label))
            yield session.say(f'Your basket has items from {detail["current_city"]}. Should I empty it and switch delivery '
                              f'to {detail["target_city"]}? Say yes to switch or no to keep the basket.')
            session.halted=True
            return
        state["active_recipient_id"]=body.recipient_id if body.mode=="saved" else None
        state["last_suggestions"]=[]
        session.flags.update(("recipients","cart","browse"))
        async for event in refresh():
            yield event
        yield session.say(f'Back to delivering to you in {session.cart["city"]}.' if body.mode=="self"
                          else f'Ordering for {label} in {session.cart["city"]}.')

    def people_now():
        with engine.connect() as db:
            return [dict(r) for r in db.execute(select(saved_recipients).where(saved_recipients.c.user_id==uid)).mappings()]

    def group_refresh(group,rows):
        """Drop people deleted by hand, and recompute what is still missing for the rest."""
        by={r["id"]:r for r in rows}
        group["people"]=[p for p in group["people"] if p["id"] in by]
        for p in group["people"]:
            p.update(name=by[p["id"]]["recipient_name"],nickname=by[p["id"]].get("nickname"),city=by[p["id"]]["city"])
            p["missing"]=group_missing(p,by[p["id"]])
        return by

    async def intake(action):
        """Several people at once: save what is known now, say what was corrected, ask for the rest."""
        rows=ctx["saved_recipients"]
        group=state.get("group") or dict(created=int(time.time()),people=[])
        centroids=ml_location.get_city_centroids()
        served=", ".join(sorted(centroids))
        added,updated,corrected,swapped,problems,cityless=[],[],[],[],[],[]
        to_notify=[]       # people whose email is new on this turn: they are told once that they were saved
        for d in action.people:
            entry=group_entry(group,d.name) or (group_entry(group,d.nickname) if d.nickname else None)
            row=(next((r for r in rows if entry and r["id"]==entry["id"]),None) or find_person(d.name,rows)
                 or (find_person(d.nickname,rows) if d.nickname else None))
            # Speech recognition writes names in lower case: store "rahul" as "Rahul".
            who=row["recipient_name"] if row else (d.name.title() if d.name.islower() else d.name)
            change={}
            phone,email=d.phone,d.email
            if phone and "@" in phone and not (email and "@" in email):
                phone,email=email,phone
                swapped.append(who)
            elif email and "@" not in email and clean_phone(email) and not phone:
                phone,email=email,None
                swapped.append(who)
            if phone:
                good=clean_phone(phone)
                if good:
                    change["phone"]=good
                else:
                    n=sum(ch.isdigit() for ch in phone)
                    problems.append(f'{who}: a phone number needs {PHONE_DIGITS} digits, and "{phone}" has {n}. Say it again.')
            if email:
                if EMAIL.fullmatch(email.strip()):
                    change["email"]=email.strip()
                else:
                    problems.append(f'{who}: "{email}" does not look like an email address.')
            city=None
            if d.city:
                city=(await ml_location.resolve_city_name_async(d.city)).get("canonical_city")
                if not city:
                    problems.append(f'{who}: I do not deliver in {d.city} yet. I cover {served}. Which of these is {who} in, '
                                    f'or should I leave {who} out?')
                elif city.casefold()!=d.city.strip().casefold():
                    corrected.append(f'"{d.city}" as {city}')
            if not row and not city:
                if not d.city:
                    cityless.append(who)
                continue
            target=city or row["city"]
            moved=bool(row and city and city!=row["city"])
            pending=bool(entry.get("address_pending")) if entry else not row
            if d.area:
                spot=await geo_spatial.resolve_locality_in_city(d.area,target,uid=uid,is_landmark_hint=True,
                                                                allow_cross_city_fallback=False)
                if spot.get("lat") is not None and spot.get("relation") not in ("unresolved","unsupported"):
                    change.update(city=target,address=str(spot.get("label") or d.area)[:240],lat=float(spot["lat"]),
                                  lng=float(spot["lng"]),landmark_hint=d.area[:120])
                    pending=False
                else:
                    problems.append(f'{who}: I could not place "{d.area}" in {target}. Give a well-known landmark or area there.')
            if (not row or moved) and "lat" not in change:
                # No address yet: the person is saved at the centre of their city and marked as incomplete.
                change.update(city=target,address=f"{target} (address not given yet)",
                              lat=float(centroids[target]["centroid_lat"]),lng=float(centroids[target]["centroid_lng"]))
                pending=True
            if d.diet:
                change["diet"]=d.diet
            core,custom=fold_allergen_terms(d.allergens)
            if core or custom:
                change["allergens"]=sorted(set((row or {}).get("allergens") or [])|set(core))
                change["custom_allergens"]=sorted(set((row or {}).get("custom_allergens") or [])|set(custom))
            if d.nickname:
                change["nickname"]=(d.nickname.title() if d.nickname.islower() else d.nickname)[:60]
            if d.relation or not row:
                change["label"]=(d.relation or (row or {}).get("label") or d.nickname or d.name)[:40]
            full={**{k:(row or {}).get(k) for k in ("label","recipient_name","nickname","landmark_hint","phone","email","city",
                                                    "address","lat","lng","diet","allergens","custom_allergens")},
                  "recipient_name":who,**change}
            full["allergens"]=full.get("allergens") or []
            full["custom_allergens"]=full.get("custom_allergens") or []
            try:
                await run_in_threadpool(preferences._validate_recipient,preferences.RecipientCreate.model_validate(full))
            except (ValidationError,HTTPException) as exc:
                detail=exc.detail if isinstance(exc,HTTPException) else "check the name and details"
                problems.append(f'{who}: {detail}')
                continue
            rid=row["id"] if row else uuid.uuid4().hex
            def write(rid=rid,row=row,full=full,change=change):
                with transaction() as db:
                    if row:
                        db.execute(saved_recipients.update().where(saved_recipients.c.id==rid,saved_recipients.c.user_id==uid).values(**change))
                    else:
                        db.execute(saved_recipients.insert().values(**full,id=rid,user_id=uid,created_at=int(time.time())))
                    invalidate_reviews(db,uid)
            if change or not row:
                await run_in_threadpool(write)
                (updated if row else added).append(who)
                if change.get("email") and change["email"]!=(row or {}).get("email"):
                    to_notify.append((who,change["email"],full.get("label") if full.get("label")!=who else "",target))
            if not entry:
                entry=dict(id=rid,name=who,suggestions=[])
                group["people"].append(entry)
            entry.update(address_pending=pending,relation=d.relation or entry.get("relation"),
                         allergies_known=bool(entry.get("allergies_known") or d.no_allergies or core or custom
                                              or (row and (row.get("allergens") or row.get("custom_allergens")))),
                         budget=d.budget or entry.get("budget"))
            rows=await run_in_threadpool(people_now)
        left=[]
        for ref in action.drop:
            gone=group_entry(group,ref)
            if gone:
                group["people"].remove(gone)
                left.append(gone["name"])
        rows=await run_in_threadpool(people_now)
        by=group_refresh(group,rows)
        state["group"]=group if group["people"] else None
        session.flags.add("recipients")
        def named(name):
            r=next((x for x in rows if x["recipient_name"]==name),{})
            return f'{name}{" ("+r["nickname"]+")" if r.get("nickname") else ""} in {r.get("city","")}'
        parts=[]
        if added:
            parts.append(f'Saved {len(added)} {"person" if len(added)==1 else "people"}: '+", ".join(map(named,added))+".")
            # The screen writes these rows in one by one, so the user sees what was saved.
            yield frame("people_saved",people=[dict(id=r["id"],name=r["recipient_name"]) for r in rows if r["recipient_name"] in added])
            yield frame("ui_command",command="open_recipients",value="")
        if to_notify:
            from . import sharing
            me=await run_in_threadpool(sharing.owner_email,uid)
            results={who:await run_in_threadpool(sharing.send_mail,email,"You were saved as a recipient on Twiggy Genie",
                                                 sharing.saved_notice_text(who,me,relation,city)) for who,email,relation,city in to_notify}
            told=[w for w,r in results.items() if r=="sent"]
            if told:
                parts.append("I emailed "+", ".join(told)+" to say you saved them.")
                if me:
                    await run_in_threadpool(sharing.send_mail,me,"People you saved on Twiggy Genie",
                                            "You saved these people as recipients:\n"+"\n".join("  "+named(w) for w in told)+"\n")
            if any(r=="not_configured" for r in results.values()):
                parts.append("Email is not set up on this server, so nobody was notified by mail.")
            if any(r=="failed" for r in results.values()):
                parts.append("I could not send the email to "+", ".join(w for w,r in results.items() if r=="failed")+".")
        if updated:
            parts.append("Updated "+", ".join(dict.fromkeys(updated))+".")
        if corrected:
            parts.append("I read "+" and ".join(corrected)+"; tell me if that is wrong.")
        if swapped:
            parts.append("A phone number and an email were swapped for "+", ".join(swapped)+"; I put them in the right places.")
        if left:
            parts.append("Left "+", ".join(left)+" out of this order; they stay in your saved people.")
        parts+=problems
        if cityless:
            parts.append("Which city is "+", ".join(cityless)+" in? I need a city before I can save them.")
        waiting=[p for p in group["people"] if p["missing"]]
        if waiting:
            # People who lack the same things are named together, so a spoken reply stays short.
            same={}
            for p in waiting:
                same.setdefault(tuple(p["missing"]),[]).append(p["name"])
            parts.append("Still needed: "+" ".join(", ".join(names)+": "+", ".join(GROUP_NEEDS[k] for k in need)+"."
                                                   for need,names in same.items())+" Tell me in any order.")
        elif group["people"] and not problems and not cityless:
            parts.append("Everyone is ready: "+", ".join(p["name"] for p in group["people"])+". Shall I suggest food for each of them? "
                         "I will keep to each person's own city, diet, allergies and price limit.")
        yield session.say(" ".join(parts) or "Tell me who the order is for: their names and cities.")

    async def group_suggest(action):
        """Search once per person under that person's own city, diet, allergies and price limit."""
        group=state.get("group") or {}
        rows=await run_in_threadpool(people_now)
        by=group_refresh(group,rows) if group.get("people") else {}
        chosen=[p for p in group.get("people",[]) if not action.people or any(group_entry(dict(people=[p]),ref) for ref in action.people)]
        if not chosen:
            yield session.say("There is nobody in a group order yet. Tell me who to order for: their names and cities.")
            return
        if session.cart["lines"]:
            yield session.say("Your basket still has items. Place that order or empty the basket first, then I will "
                              "suggest for each person.")
            return
        home_limits=dict(session.cart["limits"])
        parts,later=[],[]
        for p in chosen:
            row=by[p["id"]]
            need=[k for k in p["missing"] if k in ("diet","budget")]
            if need:
                later.append(f'{p["name"]}: I need '+" and ".join(GROUP_NEEDS[k] for k in need)+" first.")
                continue
            await preferences.switch_session_recipient(request,preferences.SessionRecipientRequest(mode="saved",recipient_id=p["id"]))
            async for event in refresh():
                yield event
            limits=dict(session.cart["limits"])
            limits["budget"]=min(p["budget"],current_profile(uid)["budget"])
            async for event in set_limits(limits):
                yield event
            if session.halted:
                return
            async for event in search(Search(query=(action.wants or "")[:90])):
                yield event
            # "Butter Chicken (Combo)" and "Butter Chicken (Regular)" are one idea: show different dishes
            # first, and fill up with other sizes only when the menu has nothing else.
            seen,first,rest=set(),[],[]
            for d in state["last_suggestions"]:
                base=d["name"].split(" (")[0].casefold()
                (rest if base in seen else first).append(d)
                seen.add(base)
            picks=[{**d,"index":i+1,"city":row["city"]} for i,d in enumerate((first+rest)[:GROUP_SHOWN])]
            p["suggestions"]=picks
            head=f'{p["name"]} ({row["city"]}, {session.cart["diet"]}, up to ₹{limits["budget"]}): '
            parts.append(head+("; ".join(f'#{d["index"]} {d["name"]} from {d["restaurant_name"]} ₹{d["price"]}' for d in picks)
                               if picks else "nothing fits these rules.")+".")
        # Back to the account holder, with the limits the order had before.
        await preferences.switch_session_recipient(request,preferences.SessionRecipientRequest(mode="self"))
        async for event in refresh():
            yield event
        async for event in set_limits({**home_limits,"deadline":session.cart["limits"].get("deadline")}):
            yield event
        state["active_recipient_id"]=None
        state["last_suggestions"]=[]
        state["group"]=group
        session.flags.update(("recipients","cart","browse"))
        tail=('Say a person and a number, for example "the first one for '+chosen[0]["name"]+'". I order one person at a '
              "time, because each kitchen is in that person's city.") if parts else ""
        yield session.say(" ".join(parts+later+[tail]).strip())

    async def group_pick(action):
        group=state.get("group") or {}
        p=group_entry(group,action.person)
        if not p or not p.get("suggestions"):
            yield session.say(f'I have no suggestions for {action.person} yet. Ask me to suggest food for them first.')
            return
        if action.item_number>len(p["suggestions"]):
            yield session.say(f'{p["name"]} has {len(p["suggestions"])} suggestions. Which number?')
            return
        dish=p["suggestions"][action.item_number-1]
        async for event in switch_recipient(preferences.SessionRecipientRequest(mode="saved",recipient_id=p["id"]),p["name"],
                                            dict(request=dict(mode="saved",recipient_id=p["id"]))):
            yield event
        if session.halted:
            return
        limits=dict(session.cart["limits"])
        limits["budget"]=min(p["budget"],current_profile(uid)["budget"]) if p.get("budget") else limits.get("budget")
        async for event in set_limits(limits):
            yield event
        if session.halted:
            return
        async for event in session.invoke("add_to_cart",dict(dish_id=dish["dish_id"],quantity=1,expected_version=session.cart["version"])):
            yield event
        if session.result.get("code","OK")!="OK":
            yield session.say(session.result.get("message") or "I could not add that dish.")
            return
        p["picked"]=dict(name=dish["name"],price=dish["price"])
        state["group"]=group
        waiting=[x["name"] for x in group["people"] if x is not p and not x.get("picked")]
        yield session.say(f'Added {dish["name"]} (₹{dish["price"]}) for {p["name"]}. Say "place the order" to review it. '
                          'Once it is placed, "send the slips" emails the tracking link.'
                          +(f' After that I will go on to {", ".join(waiting)}.' if waiting else ""))

    async def named_combo(action):
        """A combo that holds every named item, all from one kitchen, inside the order's limits.

        Each item is searched with the real catalogue tool, so diet, allergens and budget are the server's
        own. An item the menu does not have is named, and the rest is still offered."""
        avoid=[t.casefold() for t in action.exclude_terms]
        limits=dict(session.cart["limits"])
        if action.max_budget:
            limits["budget"]=min(action.max_budget,current_profile(uid)["budget"])
            async for event in set_limits(limits):
                yield event
            if session.halted:
                return
        budget=session.cart["budget"]
        found,results={},{}
        for term in action.must_have:
            async for event in session.invoke("search_restaurants",dict(query=term,cuisine=action.cuisine,time_preference=True)):
                yield event
            results[term]=session.result
            for m in session.result["restaurants"]:
                hits=[d for d in m["dishes"] if not d["restrictions"] and term.casefold() in d["name"].casefold()
                      and not any(t in d["name"].casefold() for t in avoid)]
                if hits:
                    found.setdefault(term,{})[m["restaurant_id"]]=(m,max(hits,key=lambda d:(d["rating"],-d["price"])))
        missing=[t for t in action.must_have if t not in found]
        have=[t for t in action.must_have if t in found]
        without=f' without {", ".join(action.exclude_terms)}' if action.exclude_terms else ""
        state["named_combos"]=[]
        if missing or len(have)<2:
            # Not a combo any more: say which item is absent and show what there is of the others.
            note=(f'{" and ".join(missing)} {"is" if len(missing)==1 else "are"} not on the {session.cart["city"]} menu within '
                  f'your limits, so I cannot build that combo. ' if missing else "")
            if not have:
                yield session.say(note+"Tell me another dish and I will look.")
                return
            session.found=[results[t] for t in have]
            state["last_suggestions"]=remember_search(session.found,uid,"relevance",action.exclude_terms)
            state["last_search"]=Search(queries=have,exclude_terms=action.exclude_terms).model_dump(
                exclude={"max_budget","deadline_minutes","recipient_hint","area_query","area_mode"})
            picks=state["last_suggestions"]
            yield session.say(note+(listing(picks[:5]," or ".join(have)+without)+f' ({limits_line(session.cart)})' if picks
                                    else why_empty(session.found,session.cart," or ".join(have))))
            return
        shared=set.intersection(*(set(found[t]) for t in have))
        combos=[]
        for rid in shared:
            dishes=[found[t][rid][1] for t in have]
            if len({d["id"] for d in dishes})<len(dishes):
                continue                      # one dish matched two of the named items: that is not a combo
            total=sum(d["price"] for d in dishes)
            if total<=budget:
                kitchen=found[have[0]][rid][0]
                combos.append(dict(restaurant_id=rid,restaurant_name=kitchen.get("name") or rid,total=total,
                                   rating=sum(d["rating"] for d in dishes)/len(dishes),
                                   dishes=[dict(dish_id=d["id"],name=d["name"],price=d["price"]) for d in dishes]))
        combos.sort(key=lambda c:(-c["rating"],c["total"]))
        combos=[dict(c,index=i+1) for i,c in enumerate(combos[:3])]
        state["named_combos"]=combos
        state["last_suggestions"]=[]
        if not combos:
            yield session.say(f'No single kitchen in {session.cart["city"]} has {" and ".join(have)}{without} together within '
                              f'₹{budget}. Raise the limit, or ask for them one at a time.')
            return
        yield session.say(f'{len(combos)} combo{"s" if len(combos)!=1 else ""} with {" and ".join(have)}{without}: '
                          +"; ".join(f'combo {c["index"]}: '+" + ".join(f'{d["name"]} ₹{d["price"]}' for d in c["dishes"])
                                     +f' from {c["restaurant_name"]}, total ₹{c["total"]}' for c in combos)
                          +f'. ({limits_line(session.cart)}) Say "add combo 1" to put one in the basket.')

    async def group_share():
        """Email each person their slip with a tracking link, and the account holder the split bill."""
        from . import sharing
        group=state.get("group") or {}
        if not group.get("people"):
            return "There is no group order yet."
        placed=[o for o in await run_in_threadpool(orders.history,uid,25) if o.created>=group["created"] and o.status!="cancelled"]
        me=await run_in_threadpool(sharing.owner_email,uid)
        sent,by_hand,bill,total=[],[],[],0
        for p in group["people"]:
            mine=[o for o in placed if (o.recipient_name or "").casefold()==p["name"].casefold()]
            email=await run_in_threadpool(sharing.recipient_email,uid,p["name"]) if mine else None
            for o in mine:
                link=sharing.track_link(request,o.order_id)
                total+=o.cart.total
                bill.append(f'{p["name"]}: Rs {o.cart.total}, order {o.order_id}, {o.status}\n  {link}')
                outcome=(await run_in_threadpool(sharing.send_mail,email,"Food is on its way to you (Twiggy Genie)",
                                                 sharing.slip_text(o,link,me)) if email else "no_email")
                (sent if outcome=="sent" else by_hand).append((p["name"],link))
        if not bill:
            return ("No order has been placed for anyone in this group yet. Pick a dish for a person, place that order, "
                    "then ask me to send the slips.")
        billed=(await run_in_threadpool(sharing.send_mail,me,"Your Twiggy Genie group bill",
                                        "Group bill (simulated orders)\n\n"+"\n".join(bill)+f"\n\nTotal Rs {total}\n")
                if me else "no_email")
        parts=[]
        if sent:
            parts.append("Sent the slip and tracking link to "+", ".join(dict.fromkeys(n for n,_ in sent))+".")
        if billed=="sent":
            parts.append(f"Sent the group bill (total ₹{total}) to your account email.")
        if not sharing.mail_configured():
            parts.append("Email is not set up on this server, so nothing was mailed.")
        elif billed=="failed" or any(True for _ in by_hand):
            parts.append("Some mail could not be sent (no email saved for that person, or the mail server refused).")
        if by_hand:
            parts.append("Tracking links to pass on yourself: "+" ".join(f"{n}: {link}" for n,link in by_hand))
        return " ".join(parts)

    def group_bill():
        group=state.get("group") or {}
        if not group.get("people"):
            return "There is no group order yet."
        placed=[o for o in orders.history(uid,25) if o.created>=group["created"]]
        lines,total=[],0
        for p in group["people"]:
            mine=[o for o in placed if (o.recipient_name or "").casefold()==p["name"].casefold() and o.status!="cancelled"]
            if mine:
                share=sum(o.cart.total for o in mine)
                total+=share
                lines.append(f'{p["name"]}: ₹{share} ('+", ".join(f'{o.order_id} {o.status}' for o in mine)+")")
            elif p.get("picked"):
                lines.append(f'{p["name"]}: {p["picked"]["name"]} ₹{p["picked"]["price"]} chosen, not ordered yet')
            else:
                lines.append(f'{p["name"]}: nothing chosen yet')
        return "Group bill (simulated orders). "+". ".join(lines)+f'. Total placed so far: ₹{total}.'

    pending=state.get("pending_workflow") or {}
    answer=next((a for a in plan.actions if isinstance(a,Answer)),None)
    command,identifier=turn.workflow_action,turn.workflow_id
    if answer and not command:
        if pending.get("kind") not in CONFIRMABLE:
            yield session.say("Nothing is waiting for a yes or no right now. Tell me what you would like.")
            return
        command,identifier=("confirm" if answer.decision=="yes" else "cancel"),pending["id"]
    if command:
        if pending.get("kind")=="cross_city_confirm" and command=="confirm" and identifier==pending["id"]:
            payload=pending["draft_payload"]
            state["pending_workflow"]=pending.get("resume")
            body=preferences.SessionRecipientRequest.model_validate({**payload["request"],"clear_cross_city_cart":True})
            async for event in switch_recipient(body,payload["label"],{}):
                yield event
            return
        reply,flags=confirm_workflow(uid,state,command,identifier,turn.nickname)
        session.flags.update(flags)
        yield session.say(reply)
        return

    session.halted=False
    shown=3 if turn.source=="voice" else 5   # spoken replies stay short; all five stay numbered for follow-ups
    for action in sorted(plan.actions,key=priority):
        session.executed.append(action)
        if isinstance(action,Update) and pending.get("kind")=="profile":
            if pending["missing_fields"]==["session_budget"] and action.session_budget:
                action=Update.model_validate({**pending["draft_payload"],**action.model_dump(exclude_unset=True)})
                state["pending_workflow"]=None
        if isinstance(action,Clarify):
            yield session.say(action.question if critic.safe_question(action.question) else "What should I look for?")
            return
        if isinstance(action,Update):
            notes,question=apply_update(uid,state,action)
            state["last_suggestions"]=[]
            if (state.get("pending_workflow") or {}).get("kind")=="profile":
                yield frame("notice",message=question)
                yield session.say(question)
                return
            if question:
                yield frame("notice",message=question)
            session.flags.update(("profile","cart","browse"))
            if action.save_spot_nickname:
                home=ctx["profile"]
                if "lat" not in home:
                    yield session.say("Set your delivery pin first.")
                    return
                await geo_spatial.create_spot(request,dict(nickname=action.save_spot_nickname,city=home["city"],
                    lat=home["lat"],lng=home["lng"],address=action.landmark_hint or home["address"]))
                session.flags.add("spots")
                notes.append(f"Saved this spot as {action.save_spot_nickname}.")
            async for event in refresh():
                yield event
            limits=dict(session.cart["limits"])
            saved_budget=current_profile(uid)["budget"]
            for key in action.clear:
                if key=="spice":
                    limits.update(spice_min=0,spice_max=5)
                    state.pop("search_spice",None)
                else:
                    limits["max_eta_min" if key=="max_eta" else key]=None
            if action.clear:
                notes.append("Cleared "+", ".join(k.replace("max_eta","arrival time") for k in action.clear)+" for this order.")
            if action.session_budget is not None:
                limits["budget"]=min(action.session_budget,saved_budget)
                notes.append(f'This order is capped at ₹{limits["budget"]}.'+(
                    f' Your saved budget is ₹{saved_budget}; ask me to raise it if you want more.'
                    if action.session_budget>saved_budget else ""))
            if action.session_max_eta:
                limits["max_eta_min"]=action.session_max_eta
                notes.append(f"I will only show food that arrives within {action.session_max_eta} minutes.")
            if action.session_deadline_minutes:
                limits["deadline"]=int(time.time())+60*action.session_deadline_minutes
                notes.append(f"Deadline set: {action.session_deadline_minutes} minutes from now.")
            if action.spice_level is not None:
                state.pop("search_spice",None)     # a standing rule: later searches keep it
                limits.update(spice_min=action.spice_level,spice_max=action.spice_level)
                notes.append(f"Spice level set to {action.spice_level} of 5.")
            async for event in set_limits(limits):
                yield event
            if session.halted:
                return
            c=session.cart
            yield frame("constraints",language=plan.detected_language,deadline=c["limits"]["deadline"],
                        max_eta_min=c["limits"].get("max_eta_min"),session_budget=c["limits"].get("budget"),
                        **{k:c[k] for k in ("city","budget","diet","allergens","custom_allergens")})
            if (state.get("last_search") and not question and not any(isinstance(a,(Search,MealPlan)) for a in plan.actions)
                    and (action.clear or any(v is not None for v in (action.session_budget,action.session_max_eta,action.spice_level)))):
                # The limits changed while browsing: show the same search again under the new limits.
                async for event in search(Search.model_validate(state["last_search"])):
                    yield event
                picks=state["last_suggestions"]
                notes.append(listing(picks[:shown]) if picks else why_empty(session.found,session.cart,""))
            yield session.say(" ".join(notes+[question]).strip() or f"Nothing to change. You are set to {limits_line(c)}.")
            if question:
                return
        elif isinstance(action,Manage):
            people=ctx["saved_recipients"]
            names=", ".join(f'{p.get("nickname") or p["recipient_name"]} ({p["city"]})' for p in people)
            if action.operation=="list":
                yield session.say(("Saved people: "+names+". Who is this order for?") if people else
                                  "You have no saved people yet. Tell me their name, city and area, or add them in Recipients.")
            elif action.operation=="select_self":
                async for event in switch_recipient(preferences.SessionRecipientRequest(mode="self"),"you",
                                                    dict(request=dict(mode="self"))):
                    yield event
            elif action.operation in ("select_for_order","one_time"):
                person=find_person(action.ref_query or "",people) if action.operation=="select_for_order" else None
                if person:
                    async for event in switch_recipient(
                            preferences.SessionRecipientRequest(mode="saved",recipient_id=person["id"]),person["recipient_name"],
                            dict(request=dict(mode="saved",recipient_id=person["id"]))):
                        yield event
                else:
                    given=action.items[0] if action.items else Person()
                    who=given.recipient_name or action.ref_query or "them"
                    city=(await ml_location.resolve_city_name_async(given.city)).get("canonical_city") if given.city else None
                    if given.city and not city:
                        yield session.say(f'I do not deliver in {given.city} yet. I cover '+", ".join(sorted(ml_location.get_city_centroids()))+".")
                        return
                    spot=None
                    if city and given.address:
                        found=await geo_spatial.resolve_locality_in_city(
                            given.address,city,uid=uid,is_landmark_hint=True,allow_cross_city_fallback=False)
                        if found.get("lat") is not None and found.get("relation") not in ("unresolved","unsupported"):
                            spot=found
                    if spot:
                        has_pref=bool(given.diet or given.allergens)
                        one=dict(label=(given.nickname or who)[:40],recipient_name=who,nickname=given.nickname,
                                 landmark_hint=given.address[:120] if given.address else None,
                                 city=city,address=str(spot.get("label") or given.address)[:240],
                                 lat=float(spot["lat"]),lng=float(spot["lng"]),
                                 diet=given.diet,allergens=list(given.allergens or []),
                                 override_preferences=has_pref)
                        if given.nickname:
                            try:
                                saved_res=await preferences.create_recipient(request,one)
                                saved_id=saved_res["recipient"]["id"]
                                async for event in switch_recipient(preferences.SessionRecipientRequest(
                                        mode="saved",recipient_id=saved_id),f"{who} ({given.nickname})",
                                        dict(request=dict(mode="saved",recipient_id=saved_id))):
                                    yield event
                            except Exception:
                                async for event in switch_recipient(preferences.SessionRecipientRequest(
                                        mode="one_time",recipient=preferences.RecipientCreate(**one)),who,
                                        dict(request=dict(mode="one_time",recipient=one))):
                                    yield event
                        else:
                            async for event in switch_recipient(preferences.SessionRecipientRequest(
                                    mode="one_time",recipient=preferences.RecipientCreate(**one)),who,
                                    dict(request=dict(mode="one_time",recipient=one))):
                                yield event
                        if not session.halted and not has_pref and not any(isinstance(a,Search) for a in plan.actions):
                            yield session.say(f"Before I suggest food for {who}, what is their diet (veg/non-veg), any allergies, and max budget or delivery time?")
                    else:
                        yield frame("recipient_prompt",name=who,nickname=given.nickname or "",city=city,area=given.address,
                                    diet=given.diet or "",allergens=list(given.allergens or []),
                                    saved=[dict(id=p["id"],name=p["recipient_name"],nickname=p.get("nickname"),city=p["city"]) for p in people])
                        home=current_profile(uid)["city"]
                        there=[p.get("nickname") or p["recipient_name"] for p in people if p["city"]==city]
                        if city and city!=home and not given.recipient_name and action.operation=="one_time":
                            # A city that is not the user's own, and nobody named: do not guess, ask who it is for.
                            yield session.say(f'{city} is not your delivery city; you are in {home}. Are you ordering for someone else '
                                              f'in {city}? '+(f'Saved there: {", ".join(there)}. Say a name, or tell ' if there else 'Tell ')
                                              +f'me who it is for and a landmark or area in {city}.')
                            return
                        where=f'Where in {city} should it go?' if city else f'Which city and area is {who} in?'
                        known=f' I do not have {who} saved'+(f' (saved: {names})' if people else '')+'.' if action.operation=="select_for_order" else ""
                        yield session.say((known+" "+where+" Tell me a famous landmark or area ? you can also set their nickname, diet and allergies right on screen, or drop a pin on the map.").strip())
                        return
            else:
                yield session.say(manage(state,action))
                session.repairs=(state.get("pending_workflow") or {}).get("repair_notes",[])
            if session.halted:
                return
        elif isinstance(action,Distance):
            rows=ctx["saved_recipients" if action.ref_type=="recipient" else "saved_spots"]
            matched=resolve_reference(action.ref_query or "",rows) if action.ref_type!="current" else None
            if action.ref_type!="current" and not matched:
                yield session.say("Which saved pin should I measure from?")
                return
            session.distance_ref=dict(ref_type=action.ref_type,ref_id=matched["id"] if matched else None)
            session.flags.update(("distanceRef","browse"))
            yield session.say("Distances updated in Explore.")
        elif isinstance(action,Search):
            if action.recipient_hint:
                selected=resolve_reference(action.recipient_hint,ctx["saved_recipients"])
                if not selected or selected["id"]!=state["active_recipient_id"]:
                    yield session.say("Select a recipient before searching for them.")
                    return
            notes=[]
            limits=dict(session.cart["limits"])
            profile=current_profile(uid)
            if action.max_budget is not None:
                # A price the user just said replaces the earlier one; the saved budget stays the ceiling.
                limits["budget"]=min(action.max_budget,profile["budget"])
                if action.max_budget>profile["budget"]:
                    notes.append(f'Your saved budget is ₹{profile["budget"]}, so I stayed within it. Ask me to raise it if you like.')
            if action.max_eta_min:
                limits["max_eta_min"]=action.max_eta_min
            if action.min_spice is not None or action.max_spice is not None:
                low=action.min_spice if action.min_spice is not None else 0
                high=action.max_spice if action.max_spice is not None else 5
                limits.update(spice_min=min(low,high),spice_max=max(low,high))
                state["search_spice"]=True
            elif state.get("search_spice") and (action.queries or action.cuisine):
                # "Something spicy" described that search. A new dish or cuisine starts from the full
                # range again, or a later "show me desserts" would be searched at spice 4 to 5.
                limits.update(spice_min=0,spice_max=5)
                state.pop("search_spice",None)
            if action.diet_override:
                limits["diet"]=max(limits.get("diet") or profile["diet"],action.diet_override,key=DIETS.index)
            if action.deadline_minutes:
                limits["deadline"]=int(time.time())+action.deadline_minutes*60
            async for event in set_limits(limits):
                yield event
            if session.halted:
                return
            if action.area_query:
                result=await geo_spatial.manage_area_fence(request,geo_spatial.AreaFenceRequest(
                    action="set",query=action.area_query,mode="landmark" if action.area_mode=="landmark" else "area_fence"))
                session.active_area_fence=result["active_area_fence"]
                session.flags.add("browse")
                yield frame("area_fence",area_fence=session.active_area_fence,**result)
            async for event in search(action):
                yield event
            picks=state["last_suggestions"]
            label=" or ".join(action.queries or ([action.query] if action.query else []))+(" "+action.cuisine if action.cuisine else "")
            label=(label.strip()+(" without "+", ".join(action.exclude_terms) if action.exclude_terms else "")).strip()
            if picks and session.cart.get("diet")=="nonveg" and not action.diet_override and not any(p.get("veg_type")=="nonveg" for p in picks):
                notes.append("No non-veg options matched those limits, so here are the best veg/egg picks within your budget and ETA.")
            body=listing(picks[:shown],label)+f' ({limits_line(session.cart)})' if picks else why_empty(session.found,session.cart,label)
            # The same ingredient refused search after search: offer, once, to make it a permanent rule.
            refused=[t for t in map(normalize_custom_term,action.exclude_terms) if t]
            if refused and (state.get("pending_workflow") or {}).get("kind") not in CONFIRMABLE:
                counts=state.setdefault("avoided",{})
                for term in refused:
                    counts[term]=counts.get(term,0)+1
                me=current_profile(uid)
                core,custom=fold_allergen_terms(refused)
                known=set(me.get("allergens",[]))|set(me.get("custom_allergens",[]))
                due=[t for t in refused if counts[t]>=AVOID_ASK_AFTER and t not in state.get("avoid_asked",[])
                     and not (set(fold_allergen_terms([t])[0])|set(fold_allergen_terms([t])[1]))<=known]
                if due:
                    state["avoid_asked"]=list(state.get("avoid_asked",[]))+due
                    stage_change(state,"profile_change_confirm",{"add":due})
                    body+=f' You have asked for no {", ".join(due)} {AVOID_ASK_AFTER} times. '+staged_question({"add":due})
            fence=session.active_area_fence
            if not picks and fence and fence.get("city")==session.cart["city"]:
                # The search was limited to an area; without this line the reply reads as if the whole city was searched.
                body+=(f' I only looked within {fence["radius_km"]:g} km near {fence["label"]}. '
                       f'Say "clear the area" to search all of {session.cart["city"]}.')
            yield session.say(" ".join(notes+[body]))
        elif isinstance(action,ComboAdd):
            combos=state.get("named_combos") or []
            if action.number>len(combos):
                yield session.say(f"I have {len(combos)} combos listed. Which number?" if combos else
                                  "I have not listed a combo yet. Tell me what it should contain.")
                return
            combo=combos[action.number-1]
            for d in combo["dishes"]:
                async for event in session.invoke("add_to_cart",dict(dish_id=d["dish_id"],quantity=1,expected_version=session.cart["version"])):
                    yield event
                if session.result.get("code","OK")!="OK":
                    yield session.say(session.result.get("message") or f'I could not add {d["name"]}.')
                    return
            yield session.say("Added "+" and ".join(f'{d["name"]} (₹{d["price"]})' for d in combo["dishes"])
                              +f' from {combo["restaurant_name"]}, total ₹{combo["total"]}. Say "place the order" to review it.')
        elif isinstance(action,MealPlan) and action.must_have:
            async for event in named_combo(action):
                yield event
            if session.halted:
                return
        elif isinstance(action,MealPlan):
            profile=current_profile(uid)
            changes=dict(budget=min(action.max_budget,profile["budget"])) if action.max_budget else {}
            session.plan=critic.plan_for("meal_composition",session.cart,action.count)
            async for event in session.invoke("meal_options",{"request":dict(
                    count=action.count,limits=changes,cuisine=action.cuisine,
                    draft_id=session.state.get("meal_draft") if action.count else None)}):
                yield event
            data=session.result
            if data.get("code") in ("STALE","INVALID_LIMITS"):
                session.state.pop("meal_draft",None)
                yield session.say(data["message"])
                return
            session.plan.soft_constraints.update(data["soft_constraints"])
            session.plan.hard_constraints.update(data["hard_constraints"])
            session.taste=True
            if not action.count:
                session.state["meal_draft"]=data["draft_id"]
                yield frame("meal_clarifier",**data)
                yield session.say(f'A combo is several different dishes from one kitchen, with the total within ₹{data["budget"]}. '
                                  "How many different dishes would you like: 1, 2, 3 or 4?")
                return
            combos=data["proposals"]
            if combos:
                session.verdict=combos[0]["critic_verdict"]
                yield frame("combo_proposals",**data)
                best=combos[0]
                yield session.say(f'Found {len(combos)} verified combo{"s" if len(combos)!=1 else ""} of {action.count} dishes within '
                                  f'₹{data["budget"]}. The best one totals ₹{best["total_price"]}. Tap one to load it into your cart.')
            else:
                reason=data["options"][action.count-1]["reason_if_infeasible"] or f'No {action.count}-dish combo fits ₹{data["budget"]}.'
                async for event in search(Search(cuisine=action.cuisine,sort_by="cheapest")):
                    yield event
                picks=state["last_suggestions"]
                yield session.say(reason+" "+("Here are single dishes instead. "+listing(picks) if picks else
                                              "I also found no single dishes within your limits."))
            if data.get("counterfactual_cards"):
                yield frame("counterfactual_cards",cards=data["counterfactual_cards"])
        elif isinstance(action,Status):
            yield frame("ui_command",command="track_order",value="")
            yield session.say(status(uid,action.order_id))
        elif isinstance(action,Compare):
            yield session.say(comparison(state["last_suggestions"],action.index))
        elif isinstance(action,Say):
            said=[d["text"] for d in session.state.get("dialogue",[]) if d["role"]=="assistant"]
            if action.topic=="repeat":
                yield session.say(said[-1] if said else "I have not said anything yet. What would you like to eat?")
            elif action.topic=="explain":
                yield session.say(explanation(state["last_suggestions"]))
            elif action.topic=="help":
                yield session.say("I can find dishes by name, taste, price or arrival time, build a combo, order for a saved "
                                  "friend or a group, change your diet, allergies and budget, manage your cart, open the "
                                  "checkout review and track your order. Just say it in your own words.")
            else:
                # Small talk carries no food facts: digits, prices and pasted instructions are not allowed in it.
                clean=action.text and critic.safe_text(action.text)
                hello=f'Hi {state["call_me"]}!' if state.get("call_me") else "Hi!"
                yield session.say(action.text if clean else hello+" Tell me what you feel like eating and I will find it.")
        elif isinstance(action,Intake):
            async for event in intake(action):
                yield event
        elif isinstance(action,GroupSuggest):
            async for event in group_suggest(action):
                yield event
            if session.halted:
                return
        elif isinstance(action,GroupPick):
            async for event in group_pick(action):
                yield event
            if session.halted:
                return
        elif isinstance(action,GroupBill):
            yield session.say(group_bill())
        elif isinstance(action,GroupShare):
            yield session.say(await group_share())
        elif isinstance(action,Remember):
            nick=" ".join(action.nickname.split())
            if not name_ok(nick):
                yield session.say("That does not look like a name I can remember. Give me a short name of up to four words.")
            elif action.what=="me":
                state["call_me"]=nick      # kept with the person, not with one chat; see docs/GENIE_BRAIN_V2.md
                yield session.say(f"Got it. I will call you {nick}.")
            elif action.what=="place":
                active=next((r for r in ctx["saved_recipients"] if r["id"]==state.get("active_recipient_id")),None)
                place=active or current_profile(uid)
                if place.get("lat") is None or place.get("lng") is None:
                    yield session.say("I do not have a delivery pin for you yet. Set your address in Profile, then name it.")
                else:
                    spot,again=await run_in_threadpool(geo_spatial.remember_spot,uid,nick,place["city"],
                                                       place.get("address") or "",place["lat"],place["lng"])
                    where=spot["address"] or "your delivery pin"
                    yield session.say((f'"{spot["nickname"]}" now points to {where} in {spot["city"]}. ' if again else
                                       f'Saved "{spot["nickname"]}" as a name for {where} in {spot["city"]}. ')+
                                      f'Say "near {spot["nickname"]}" and I will search around it. It is in your saved spots.')
            else:
                people=ctx["saved_recipients"]
                found=resolve_reference(action.person,people) if action.person else None
                if not found:
                    names=", ".join(r["recipient_name"] for r in people[:6])
                    yield session.say((f"I do not have {action.person or 'that person'} saved. Saved people: {names}. " if names else
                                       "You have no saved people yet. ")+"Add them in Recipients, then tell me the nickname.")
                else:
                    def rename():
                        with transaction() as db:
                            db.execute(saved_recipients.update().where(saved_recipients.c.id==found["id"],
                                       saved_recipients.c.user_id==uid).values(nickname=nick))
                    await run_in_threadpool(rename)
                    yield session.say(f'Done. I will know {found["recipient_name"]} as {nick}.')
        elif isinstance(action,Ui):
            if action.command=="set_language":
                state["language"]=action.value
            yield frame("ui_command",command=action.command,value=action.value)
            if len(plan.actions)==1:
                yield session.say("Done.")
        elif isinstance(action,CartAction):
            if action.operation in ("preview","confirm"):
                if not session.cart["lines"]:
                    yield session.say("Your cart is empty, so there is nothing to order yet. Tell me what you would like and I will add it.")
                    return
                for event in session.open_cart(action.payment_mode):
                    yield event
                async for event in session.preview():
                    yield event
                return
            if action.operation=="clear":
                if session.cart["lines"]:
                    async for event in session.invoke("edit_cart",dict(action="clear",expected_version=session.cart["version"])):
                        yield event
                session.flags.add("cart")
                yield session.say("Your cart is empty now.")
                continue
            if action.operation!="view":
                adding=action.operation=="add"
                lines=state["last_suggestions"] if adding else original_lines
                ref=(action.dish_ref or "").casefold()
                if action.index:
                    lines=lines[action.index-1:action.index]
                elif ref:
                    exact=[d for d in lines if ref in (d["name"].casefold(),d.get("id",d.get("dish_id","")).casefold())]
                    lines=exact or [d for d in lines if ref in d["name"].casefold()]
                    if adding and not lines:
                        async for event in search(Search(query=action.dish_ref)):
                            yield event
                        lines=state["last_suggestions"]
                        if len(lines)>1:
                            yield session.say(listing(lines,action.dish_ref)+" Which number should I add?")
                            return
                if len(lines)!=1:
                    yield session.say((f'I could not find {action.dish_ref} to add. ' if adding and ref else "")+
                                      ("Which number should I add?" if adding else "Which cart item do you mean?"))
                    return
                args=dict(dish_id=lines[0]["dish_id" if adding else "id"],quantity=action.quantity,expected_version=session.cart["version"])
                if not adding:
                    args["action"]="set" if action.operation=="set_qty" else "remove"
                async for event in session.invoke("add_to_cart" if adding else "edit_cart",args):
                    yield event
                session.flags.add("cart")
                if session.cart["code"]!="OK":
                    yield session.say(session.cart["message"])
                    return
                done=f'Added {action.quantity} × {lines[0]["name"]}. ' if adding else "Updated your cart. "
            else:
                done=""
            if any(isinstance(a,CartAction) and a.operation in ("preview","confirm") for a in plan.actions):
                yield session.say(done.strip())   # the review that follows states the total
                continue
            items=", ".join(f'{d["quantity"]} × {d["name"]}' for d in session.cart["lines"])
            yield session.say(done+(f'Your cart has {items}. Total ₹{session.cart["total"]}, about {session.cart["eta_min"]} min. '
                                    'Say "place my order" when you are ready.' if items else "Your cart is empty."))
        elif isinstance(action,Delegate):
            if action.feature=="beat_last_order":
                result=reorder_memory.beat_last_order(uid,query=turn.text)
                yield frame("beat_last_order",**result)
                yield session.say(result["message"])
            elif action.feature=="corridor" and action.start:
                result=await geo_spatial.run_corridor_search_for_user(uid,geo_spatial.GeoPointInput(label=action.start),
                    geo_spatial.GeoPointInput(label=action.end) if action.end else None,geo_spatial.DEFAULT_CORRIDOR_WIDTH_KM)
                yield frame("corridor_results",**result)
                yield session.say("Review your route matches.")
            elif action.feature=="inspect_ops":
                yield frame("ops_metrics",metrics=ops.get_ops_metrics_payload(uid))
                yield session.say("Open Inspect Genie to review the checks.")
            elif action.feature=="squad_feast" and action.squad:
                async for event in session.invoke("squad_options",{"request":action.squad.model_dump()}):
                    yield event
                yield frame("squad_options",result=session.result)
                who=", ".join(d.diner_name for d in action.squad.diners)
                yield session.say(f"I planned for {who}, each with their own diet and exclusions. Review the group proposal before loading it.")
            else:
                yield session.say("Please add the missing details.")
