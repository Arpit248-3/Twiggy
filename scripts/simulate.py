"""Read-only local clock demonstration. No credentials, quotes or purchases."""
from pathlib import Path
import argparse
import os
import sys
from tempfile import TemporaryDirectory
from evaluate_deadlines import seconds,hhmm,ROOT


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--city",required=True)
    parser.add_argument("--pin",required=True,nargs=2,type=float)
    parser.add_argument("--budget",required=True,type=int)
    parser.add_argument("--diet",required=True)
    parser.add_argument("--exclude",nargs="*",default=[])
    parser.add_argument("--dishes",nargs="+",required=True)
    parser.add_argument("--lock",nargs="*",default=[])
    parser.add_argument("--at",required=True,nargs="+")
    parser.add_argument("--by",required=True)
    args=parser.parse_args()
    if "app.data" in sys.modules:
        raise RuntimeError("Start a fresh process.")
    if not set(args.lock)<=set(args.dishes):
        parser.error("A lock must refer to a selected dish.")
    with TemporaryDirectory() as temp:
        os.environ["DATABASE_URL"]="sqlite:///"+str(Path(temp)/"clock.db")
        from app.data import Delivery,engine,seed,normalize,resolve
        from app.auth import create
        from app.commerce import Limits,locked
        from app.guardian import plan
        seed()
        try:
            user=normalize(Delivery(city=args.city,diet=args.diet,allergens=args.exclude,budget=args.budget,
                                    lat=args.pin[0],lng=args.pin[1],address="Isolated demo"))
            uid=resolve("Bearer "+create(user)).id
            print("SIMULATION ONLY | IST test clock | checkout disabled")
            with locked(uid) as b:
                b.items={d:(args.dishes.count(d),d in args.lock) for d in args.dishes}
                b.limits=Limits(deadline=seconds(args.by))
                for clock in args.at:
                    result=plan(b,seconds(clock))
                    c=result.cart
                    print(clock,result.action,c.code,c.total,"INR",c.eta_min,"min",
                          "arrival",hhmm(result.arrival),"latest checkout",hhmm(result.latest_checkout))
                    for item in c.lines:
                        print("  ",item.id,item.name,item.quantity,"locked" if item.locked else "editable")
                    for alt in result.alternatives:
                        print("  proposal",alt.replace_id,"->",alt.replacement.id,alt.replacement.name,
                              "save",alt.saving,"INR and",alt.minutes_saved,"min", "rating",alt.replacement.rating)
        finally:
            engine.dispose()


if __name__=="__main__":
    main()
