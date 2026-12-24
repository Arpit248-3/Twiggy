"""Time only the solver kernels on SQL snapshots of all seed cities, without live credentials."""
from pathlib import Path
import os
import sys
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))


def benchmark():
    from app import data,ml_allergens
    from app.auth import create,resolve
    from app.commerce import locked
    from app.decisions import pool
    from app.solvers import compute_counterfactual_tradeoffs,solve_meal_combo,solve_squad_feast
    data.seed()
    ml_allergens.ensure_trained()
    try:
        for city in data.choices()["cities"]:
            p=data.Profile(city=city,diet="nonveg",allergens=[],budget=800)
            uid=resolve("Bearer "+create(p)).id
            with locked(uid) as basket:
                menus=pool(basket,basket.limits)
            items=[d for ds in menus.values() for d in ds]
            guests=[dict(diner_name=str(i),preference_query="",max_share=None) for i in range(6)]
            context=dict(budget=70,ceiling=p.budget,minutes=60,spice_min=0)
            timings=[]
            for solve in (lambda:compute_counterfactual_tradeoffs(context,items),
                          lambda:solve_meal_combo(menus,800,4),
                          lambda:solve_squad_feast([menus]*6,guests,800)):
                samples=[]
                for _ in range(11):
                    start=perf_counter()
                    solve()
                    samples.append((perf_counter()-start)*1000)
                timings.append(round(median(samples),3))
            print(city,len(items),"median ms (frontier, combo, squad)",timings)
    finally:
        data.engine.dispose()


if __name__=="__main__":
    with TemporaryDirectory() as temp:
        os.environ["DATABASE_URL"]="sqlite:///"+str(Path(temp)/"bench.db")
        benchmark()
