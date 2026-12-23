"""Exercise the production planner on an isolated clock. No network or model calls."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def seconds(value):
    h,m=map(int,value.split(":"))
    return 3600*h+60*m


def hhmm(value):
    return f"{value//3600:02d}:{value%3600//60:02d}"


def run(output):
    if "app.data" in sys.modules:
        raise RuntimeError("Use a separate process.")
    with TemporaryDirectory() as folder:
        os.environ["DATABASE_URL"]="sqlite:///"+str(Path(folder)/"clock.db")
        from app.data import seed,engine,Delivery,resolve
        from app.auth import create
        from app.commerce import locked,Limits
        from app.guardian import plan
        seed()
        book=json.loads((ROOT/"tests/Twiggy-Deadline-Tests.json").read_text(encoding="utf8"))
        model=book["model"]
        p=Delivery(**model["profile"],**model["pin"],address="Isolated simulator")
        uid=resolve("Bearer "+create(p)).id
        clock=model["test_clock"]
        preview=seconds(clock["preview"])
        recheck=seconds(clock["recheck"])
        limit=seconds(clock["deliver_by_inclusive"])
        def compute(ids):
            with locked(uid) as b:
                b.items={k:(1,False) for k in ids}
                b.limits=Limits(deadline=limit)
                before=plan(b,preview)
                now=plan(b,recheck)
                observed=dict(original_total_inr=before.cart.total,original_eta_minutes=before.cart.eta_min,
                    original_latest_checkout=hhmm(before.latest_checkout),arrival_at_preview=hhmm(before.arrival),
                    arrival_at_recheck=hhmm(now.arrival),decision_at_recheck=now.action,eligible_swaps=[])
                for alt in now.alternatives:
                    observed["eligible_swaps"].append(dict(replace_id=alt.replace_id,with_id=alt.replacement.id,
                        unchanged_id=next(x for x in ids if x!=alt.replace_id),total_inr=alt.total,
                        eta_minutes=alt.eta_min,arrival_if_accepted_at_recheck=hhmm(recheck+60*alt.eta_min),
                        new_latest_checkout=hhmm(limit-60*alt.eta_min),saving_inr=alt.saving,minutes_saved=alt.minutes_saved))
                return before.action,before.cart.restaurant_id,observed
        results=[]
        counts=Counter()
        try:
            for case in book["cases"]:
                before,kitchen,observed=compute(case["cart_dish_ids"])
                counts[observed["decision_at_recheck"]]+=1
                passed=before=="KEEP_CART" and kitchen==case["restaurant_id"] and observed==case["expected"]
                results.append({"case":case["case_id"],"passed":passed,"observed":observed})
        finally:
            engine.dispose()
    failed=[x["case"] for x in results if not x["passed"]]
    output.parent.mkdir(exist_ok=True,parents=True)
    output.write_text(json.dumps({"environment":"Synthetic, isolated test clock (IST)","counts":counts,"failed":failed,
                                  "results":results},indent=2),encoding="utf8")
    print("Synthetic clock only",dict(counts),"failures",failed)
    return int(bool(failed) or counts!=book["counts"]["at_recheck"] or len(results)!=59)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,default=ROOT/"evidence/deadlines.json")
    raise SystemExit(run(parser.parse_args().output))
