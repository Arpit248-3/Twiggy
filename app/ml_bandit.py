"""Owner-scoped LinUCB. Writers must hold the same owner lock as basket edits."""
import json
from datetime import datetime, timedelta, timezone
from typing import Literal

import numpy as np
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from .migrations import user_bandit_state as state

IST=timezone(timedelta(hours=5,minutes=30))
FEATURES=("budget_sensitivity","speed_priority","rating_priority","spice_affinity","meal_timing_fit")


class Feedback(BaseModel):
    model_config=ConfigDict(extra="forbid")
    dish_id: str=Field(min_length=1,max_length=64)
    event: Literal["view","dismiss"]


def context(d,cap,hour):
    target=.35 if 5<=hour<11 or 16<=hour<19 else .75
    return (max(0,1-d.price/max(1,cap)),max(0,1-d.eta_min/60),
            max(0,min(1,(d.rating-3)/2)),d.spice_level/5,
            1-abs(min(1,d.prep_minutes/40)-target))


class Bandit:
    def __init__(self,db,uid):
        row=db.execute(select(state).where(state.c.user_id==uid)).mappings().first() if uid else None
        self.A=np.array(json.loads(row.a_matrix_json),np.float32) if row else np.eye(5,dtype=np.float32)
        self.b=np.array(json.loads(row.b_vector_json),np.float32) if row else np.zeros(5,np.float32)
        self.n=row.interactions_count if row else 0
        self.uid=uid
        self.inv=np.linalg.inv(self.A)
        self.theta=self.inv @ self.b

    def scores(self,items,cap,hour=None):
        if not items:
            return {}
        if hour is None:
            hour=datetime.now(IST).hour
        x=np.asarray([context(d,cap,hour) for d in items],np.float32)
        scores=x @ self.theta + .6/np.sqrt(1+self.n/20)*np.sqrt(np.maximum(0,((x @ self.inv)*x).sum(1)))
        return {d.id:float(v) for d,v in zip(items,scores)}

    def dna(self):
        norm=self.theta/max(1e-7,float(abs(self.theta).sum()))
        keys=norm.argsort()[::-1]
        labels=("value","speed","ratings","spice","meal timing")
        return dict(weights=dict(zip(FEATURES,norm.tolist())),theta=self.theta.tolist(),
                    interactions_count=self.n,summary=("Strongest preference for "+labels[keys[0]]
                    if norm.max()>0 else "Learning from your choices" if self.n else "No interactions yet"))


def learn(basket,items,reward,cap):
    if not items:
        return
    db=basket.conn
    model=Bandit(db,basket.uid)
    now=datetime.now(IST)
    for d in items:
        x=np.asarray(context(d,cap,now.hour),np.float32)
        model.A+=np.outer(x,x)
        model.b+=reward*x
    data=dict(a_matrix_json=json.dumps(model.A.tolist()),b_vector_json=json.dumps(model.b.tolist()),
              interactions_count=model.n+len(items),updated_at=now.isoformat())
    if model.n:
        db.execute(state.update().where(state.c.user_id==basket.uid).values(**data))
    else:
        db.execute(state.insert().values(user_id=basket.uid,**data))


def feedback(uid,body):
    from .commerce import locked
    with locked(uid) as b:
        candidate=b.calculate({body.dish_id:(1,False)})
        if candidate.code!="OK":
            return {"code":candidate.code,"message":"Choose an eligible dish."}
        learn(b,candidate.lines,.25 if body.event=="view" else -.35,candidate.budget)
        return {"code":"OK",**Bandit(b.conn,uid).dna()}
