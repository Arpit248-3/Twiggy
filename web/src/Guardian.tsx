import {useEffect,useState} from "react";
import {tool,type Shop,type Cart} from "./Shop";
import {tr,useT} from "./i18n";
import {DeadlineRiskAdvisoryCard,EtaBandBadge,type DeadlineRiskAdvisory,type EtaBand,type SaferSwap} from "./EtaBadge";
type Alternative={replace_id:string,replacement:Cart["lines"][number],fingerprint:string,
  total:number,eta_min:number,saving:number,minutes_saved:number};
type Plan={action:string,cart:Cart,arrival:number,checked_at:number,latest_checkout:number|null,alternatives:Alternative[],
  eta_band?:EtaBand|null,deadline_risk_advisory?:DeadlineRiskAdvisory|null};
const local=(n:number)=>new Date(n*1000).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit"});
const dateInput=(n:number)=>new Date((n+19800)*1000).toISOString().slice(0,16);
const parseDeadline=(value:FormDataEntryValue|null)=>{
  if(typeof value!=="string"||!value)return null;
  const iso=value.length===16?value+":00+05:30":value+"+05:30";
  const ms=Date.parse(iso);
  return Number.isFinite(ms)?Math.round(ms/1000):null;
};
const deltaText=(alt:Alternative,t:ReturnType<typeof useT>)=>{
  const money=alt.saving>0?t("guardian.save","save ₹{amount}",{amount:alt.saving}):t("guardian.same_price","same ₹{amount}",{amount:alt.total});
  const mins=alt.minutes_saved>0?t("guardian.faster","{n} min faster",{n:alt.minutes_saved}):alt.minutes_saved<0?t("guardian.slower","{n} min slower",{n:-alt.minutes_saved}):t("guardian.same_eta","same ETA");
  return t("guardian.one_change","One change · {money} · {mins}",{money,mins});
};

export function Guardian({shop,onAccepted}:{shop:Shop,onAccepted:()=>void}){
  const t=useT();
  const cart=shop.cart!;
  const limit=cart.limits.deadline?Number(cart.limits.deadline):0;
  const [plan,setPlan]=useState<Plan>();
  const [error,setError]=useState("");
  const [dismissed,dismiss]=useState(false);
  const [retry,refresh]=useState(0);
  useEffect(()=>{
    let live=true;
    const check=()=>tool<Plan>("deadline_plan").then(p=>{
      if(!live)return;
      setPlan(p);setError("");
      if(JSON.stringify(p.cart)!==JSON.stringify(cart))shop.setCart(p.cart);
    }).catch(()=>{if(live)setError(tr("error.eta_check","Unable to check the latest ETA."))});
    dismiss(false);
    void check();
    const timer=limit?setInterval(check,15000):undefined;
    return ()=>{live=false;clearInterval(timer)}
  },[cart.version,cart.code,retry]);
  useEffect(()=>{
    if(!limit||cart.code!=="OK"||!plan?.latest_checkout)return;
    const ms=(plan.latest_checkout+1)*1000-Date.now();
    if(ms<=0||ms>3600_000)return;
    const due=setTimeout(()=>refresh(x=>x+1),ms);
    return ()=>clearTimeout(due);
  },[limit,cart.code,plan?.latest_checkout]);
  async function accept(fingerprint:string){
    let accepted=false;
    await shop.run(async()=>{
      const result=await tool<Cart>("accept_swap",{fingerprint});
      await shop.refresh();
      if(result.code!=="OK")throw Error(result.message);
      accepted=true
    });
    if(accepted)onAccepted()
  }
  async function swapToSafer(sw:SaferSwap){
    let accepted=false;
    await shop.run(async()=>{
      if(cart.lines.some(l=>l.locked))throw Error(tr("error.unlock_before_switch","Unlock pinned cart items before switching kitchens."));
      let ver=cart.version;
      if(cart.lines.length){
        const cleared=await tool<Cart>("edit_cart",{action:"clear",expected_version:ver});
        ver=cleared.version;
      }
      const next=await tool<Cart>("add_to_cart",{dish_id:sw.dish_id,quantity:1,expected_version:ver});
      await shop.refresh();
      if(next.code!=="OK")throw Error(next.message);
      accepted=true;
    });
    if(accepted)onAccepted();
  }
  const alt=plan?.alternatives[0];
  const more=plan?.alternatives.slice(1)||[];
  const old=cart.lines.find(x=>x.id===alt?.replace_id);
  const current=plan?.cart.version===cart.version;
  return <section>
    <details>
      <summary>{t("guardian.title","Deadline Guardian · {value}",{value:limit?t("chip.time_ist","{time} IST",{time:local(limit)}):t("guardian.set_target","Set a target")})}</summary>
      <form key={cart.version} onSubmit={e=>{
        e.preventDefault();
        const fields=new FormData(e.currentTarget);
        const cap=fields.get("cap"),eta=fields.get("eta");
        shop.edit({action:"limits",limits:{...cart.limits,budget:cap?Number(cap):null,
          max_eta_min:eta?Number(eta):null,deadline:parseDeadline(fields.get("deadline"))}})
      }}>
        <label>{t("guardian.arrive_by","Arrive by · IST")}<input name="deadline" type="datetime-local" defaultValue={limit?dateInput(limit):""}/></label>
        <div className="pair"><label>{t("guardian.cart_cap","Cart cap ₹")}<input type="number" min={0} name="cap" defaultValue={String(cart.limits.budget??"")}/></label>
          <label>{t("guardian.max_minutes","Max minutes")}<input name="eta" type="number" min={0} defaultValue={String(cart.limits.max_eta_min??"")}/></label></div>
        <button disabled={shop.busy}>{t("guardian.apply","Apply targets")}</button>
      </form>
      <small>{t("guardian.note","Pin a line with the lock to keep it. Clear a target field to remove that target. Saved restrictions still apply.")}</small>
    </details>
    {error&&<p role="alert">{error} <button onClick={()=>refresh(x=>x+1)}>{t("guardian.recheck","Recheck")}</button></p>}
    {current&&plan&&limit>0&&<p>{t("guardian.arrival","Estimated arrival {time} IST",{time:local(plan.arrival)})}<br/>{t("guardian.latest_checkout","Latest checkout {time} IST",{time:local(plan.latest_checkout!)})}</p>}
    {current&&(plan?.eta_band||cart.eta_band)&&<div style={{marginBlock:"4px 8px"}}><EtaBandBadge band={plan?.eta_band||cart.eta_band}/></div>}
    {current&&plan?.deadline_risk_advisory&&!dismissed&&<DeadlineRiskAdvisoryCard
      advisory={plan.deadline_risk_advisory}
      busy={shop.busy}
      hasLockedLines={cart.lines.some(l=>l.locked)}
      onSwap={sw=>void swapToSafer(sw)}
    />}
    {current&&plan?.action==="NO_SINGLE_SWAP"&&<p>{t("guardian.no_swap","No matching one-item change. Check your targets or another kitchen.")}</p>}
    {current&&alt&&old&&!dismissed&&<article>
      <b>{deltaText(alt,t)}</b>
      <p>{old.name} · {old.id} · ★ {old.rating}<br/>→ {alt.replacement.name} · {alt.replacement.id} · ★ {alt.replacement.rating}</p>
      <small>{t("guardian.allergens_portion","Listed allergens · {list}. Portion label may change.",{list:alt.replacement.allergens?.join(", ")||t("kitchen.none_listed","none listed")})}</small>
      <p>{t("guardian.new_basket","New basket ₹{total} · {n} min",{total:alt.total,n:alt.eta_min})}</p>
      <div className="pair"><button className="solid" disabled={shop.busy} onClick={()=>accept(alt.fingerprint)}>{t("guardian.accept","Accept and review")}</button>
        <button onClick={()=>dismiss(true)}>{t("guardian.keep","Keep original")}</button></div>
      {more.length>0&&<details><summary>{t("guardian.other_options","Other compatible options ({n})",{n:more.length})}</summary>
        {more.map(opt=>{
          const prev=cart.lines.find(x=>x.id===opt.replace_id);
          return <div key={opt.fingerprint}>
            <small>{deltaText(opt,t)} · {prev?.id} → {opt.replacement.name} · {opt.replacement.id} · ★ {opt.replacement.rating} · ₹{opt.total} · {t("unit.min","{n} min",{n:opt.eta_min})}</small>
            <button disabled={shop.busy} onClick={()=>accept(opt.fingerprint)}>{t("guardian.choose","Choose {id}",{id:opt.replacement.id})}</button>
          </div>;
        })}
      </details>}
    </article>}
  </section>
}
