import {useEffect,useState} from "react";
import {CheckCircle2, Dna, ShieldAlert, Users, ArrowUpRight, Plus} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import {api,type Shop,type Cart} from "./Shop";
import {ThemedSelect} from "./ThemedSelect";
import {EtaBandBadge,type EtaBand} from "./EtaBadge";
import {SplitBillCard,type SplitBill} from "./SplitBillCard";
import "./decisions.css";

export type Trace={verified:boolean,self_corrected:boolean,correction_reason:string,plan:{goal_summary:string},
  tool_steps:{name:string,code:string}[],taste_dna_used:boolean,slack_minutes:number|null,
  critic_checks:{name:string,passed:boolean}[],unverified_custom_allergens:string[],injection_warnings:string[]};
type Item={id:string,name:string,price:number,diner_name?:string};
type Proposal={proposal_id:string,restaurant:string,items:Item[],total_price:number,eta_min:number,eta_band?:EtaBand|null,avg_rating:number,
  budget_remaining:number,critic_verdict:Trace};
export type Meal={draft_id:string,budget:number,options:{count:number,feasible:boolean,min_price:number|null,
  budget_delta?:number,best_rating:number|null,sample_preview:string[],reason_if_infeasible:string}[],proposals?:Proposal[],message?:string};
type Patch={budget?:number,minutes?:number,spice_min?:number};
export type Trade={proposal_id:string,delta_label:string,unlock_summary:string,top_dish_preview:Item&{eta_min:number}};
type DNA={weights:Record<string,number>,summary:string,interactions_count:number};
type Person={diner_name:string,diet:string,allergies:string[],dislikes:string[],preference_query:string,max_share:number|null};

export function Scorecard({data}:{data?:Trace}){
  if(!data)return null;
  const checks=data.critic_checks.filter(c=>c.passed).length;
  return <details className={"decision audit "+(data.verified&&!data.self_corrected?"good":"attention")}>
    <summary>{data.verified?<CheckCircle2 size={16}/>:<ShieldAlert size={16}/>} Glass-box critic · {checks}/{data.critic_checks.length} {data.self_corrected?"· corrected":""}</summary>
    <p>Plan · {data.plan.goal_summary}</p>
    <small>Tools · {data.tool_steps.map(s=>s.name+" ("+s.code+")").join(" → ")||"No tools used"}</small>
    <small>ML &amp; Taste DNA · {data.taste_dna_used?"Personal ranking applied":"No personal ranking"}</small>
    <ul>{data.critic_checks.map(c=><li key={c.name}>{c.passed?"✓":"!"} {c.name.replaceAll("_"," ")}</li>)}</ul>
    {data.slack_minutes!==null&&<small>Time remaining after arrival · {data.slack_minutes} min</small>}
    {data.correction_reason&&<p>{data.correction_reason}</p>}
    {!!data.unverified_custom_allergens.length&&<p>Unverified ingredients · {data.unverified_custom_allergens.join(", ")}</p>}
    {data.injection_warnings.map((w,i)=><small key={i}>{w}</small>)}
  </details>
}

export function TasteDNA({shop,compact=false}:{shop:Shop,compact?:boolean}){
  const [dna,set]=useState<DNA>();
  const reduce=useReducedMotion();
  useEffect(()=>{
    let live=true;
    api<DNA>("ml/taste-dna").then(d=>{if(live)set(d)}).catch(()=>{if(live)set(undefined)});
    return ()=>{live=false}
  },[shop.cart?.version,shop.account?.email]);
  if(!dna)return null;
  const title=<><Dna size={16}/> Your Taste DNA · {dna.interactions_count} interactions</>;
  if(compact)return <small className="tasteBadge">{title}</small>;
  return <section className="decision dna" aria-label="Your Taste DNA"><b>{title}</b><p>{dna.summary}</p>
    {Object.entries(dna.weights).map(([key,n],i)=><div className="dnaRow" key={key}>
      <span>{["Value","Speed","Rating","Spice","Timing"][i]}</span>
      <span className="dnaScale"><motion.i initial={false} animate={{width:Math.abs(n)*50+"%"}}
        style={{[n<0?"right":"left"]:"50%"}} transition={{duration:reduce||document.documentElement.dataset.motion==="off"?0:.32}}/></span>
      <span>{Math.round(n*100)}%</span></div>)}
  </section>
}

async function apply(shop:Shop,id:string){
  const r=await api<{code:string,cart:Cart,message:string,apply_patch?:Patch}>("proposals/load",{proposal_id:id});
  if(r.code!=="OK")throw Error(r.message);
  shop.setCart(r.cart);
  return r.apply_patch;
}

export function Tradeoffs({cards,shop,onApply}:{cards?:Trade[],shop:Shop,onApply?:(p:Patch)=>void}){
  const [used,setUsed]=useState("");
  if(!cards?.length||cards.some(c=>c.proposal_id===used))return null;
  return <section className="decision trades"><b>What if?</b><small>Change one target. Keep your dietary rules.</small>
    {cards.map(c=><button type="button" key={c.proposal_id} disabled={shop.busy} onClick={()=>shop.run(async()=>{
      const p=await apply(shop,c.proposal_id);setUsed(c.proposal_id);if(p)onApply?.(p)
    })}><span>{c.delta_label} <ArrowUpRight size={14}/></span>
      <small>{c.unlock_summary} · {c.top_dish_preview.name} · ₹{c.top_dish_preview.price}</small></button>)}
  </section>
}

function BasketOffer({p,shop,group=false}:{p:Proposal,shop:Shop,group?:boolean}){
  return <article className="decision proposal"><b>{p.restaurant}</b>
    <div className="pair" style={{marginBlock:"2px 4px",justifyContent:"space-between"}}>
      <small>{p.avg_rating.toFixed(1)} ★ average · {p.eta_min} min</small>
      {p.eta_band&&<EtaBandBadge band={p.eta_band} compact/>}
    </div>
    {p.items.map((d,i)=><div className="splitRow" key={i}><span>{d.diner_name&&<strong>{d.diner_name} · </strong>}{d.name}</span><b>₹{d.price}</b></div>)}
    <p><b>₹{p.total_price} total</b> · ₹{p.budget_remaining} left</p>
    <Scorecard data={p.critic_verdict}/>
    {shop.cart?.lines.length?<small>Clear your current cart before loading a proposal.</small>:
      <button className="solid" disabled={shop.busy} onClick={()=>shop.run(async()=>{
        await apply(shop,p.proposal_id);shop.open("Cart")
      })}>{group?"Approve & Load Squad Basket":"Add Combo to Cart"}</button>}
  </article>
}

export function MealChoices({meal,shop}:{meal:Meal,shop:Shop}){
  const [selection,setSelection]=useState<Meal>();
  const active=selection??meal;
  return <section className="decision mealChoice"><b>Build a meal · ₹{active.budget??meal.budget} limit</b>
    <div className="mealGrid">{meal.options.map(o=><button key={o.count} type="button" disabled={shop.busy||(!o.feasible&&!o.budget_delta)}
      onClick={()=>shop.run(async()=>setSelection(await api<Meal>("meal/solve",{draft_id:meal.draft_id,count:o.count,accept_budget_delta:o.budget_delta})))}>
      <span>{["Single Hearty Dish","2-Item Combo","3-Item Combo","4-Item Feast Combo"][o.count-1]}</span>
      <small>{o.feasible?"From ₹"+o.min_price+" · up to "+o.best_rating?.toFixed(1)+"★":o.reason_if_infeasible}</small>
      {o.budget_delta&&<small>What if? Try +₹{o.budget_delta} for this meal</small>}
      {o.count===1&&<small>{o.sample_preview[0]}</small>}
    </button>)}</div>
    {active.message&&<p role="status">{active.message}</p>}
    {active.proposals?.length===0&&<p role="status">No verified combination fits. Check your limits or try a different size.</p>}
    {active.proposals?.map(p=><BasketOffer key={p.proposal_id} p={p} shop={shop}/>)}
  </section>
}

const empty=():Person=>({diner_name:"",diet:"nonveg",allergies:[],dislikes:[],preference_query:"",max_share:null});
type Result=Proposal&{conflict:boolean,message?:string,bottlenecks?:{diner_name:string,reason:string}[],split_bill?:SplitBill|null};
export function SquadFeast({shop}:{shop:Shop}){
  const [open,toggle]=useState(false);
  const [people,set]=useState<Person[]>([empty(),empty()]);
  const [paste,setPaste]=useState("");
  const [origin,setOrigin]=useState<string>();
  const [warnings,warn]=useState<string[]>([]);
  const [result,show]=useState<Result>();
  const [cap,limit]=useState("");
  const [error,fail]=useState("");
  function update(i:number,patch:Partial<Person>){
    show(undefined);set(people.map((p,k)=>i===k?{...p,...patch}:p))
  }
  return <section className="squad"><button type="button" aria-expanded={open} onClick={()=>toggle(!open)}><Users size={16}/> Squad Feast</button>
    {open&&<div className="decision"><b>One kitchen for everyone</b>
      <label>Paste WhatsApp chat<textarea value={paste} maxLength={4000} rows={3} onChange={e=>{setPaste(e.target.value);show(undefined)}}/></label>
      <button type="button" disabled={shop.busy||!paste.trim()} onClick={()=>shop.run(async()=>{
        const data=await api<{diners:Person[],injection_warnings:string[],paste_id:string}>("squad/parse",{text:paste});
        warn(data.injection_warnings);setOrigin(data.paste_id);show(undefined);
        fail(data.diners.length>6?"Choose up to six diners.":!data.diners.length?"Use a name and a preference for each diner.":"");
        set(data.diners.length?data.diners:[empty(),empty()])
      })}>Review paste</button>
      {!!warnings.length&&<p role="alert" className="attention"><ShieldAlert size={16}/> {warnings[0]}</p>}
      {error&&<small>{error}</small>}
      {people.map((p,i)=><div key={i} className="diner">
        <label>Diner {i+1}<input maxLength={50} value={p.diner_name} onChange={e=>update(i,{diner_name:e.target.value})}/></label>
        <ThemedSelect label={"Diet for diner "+(i+1)} value={p.diet} onChange={diet=>update(i,{diet})}
          options={["nonveg","veg","eggetarian","jain"].map(value=>({value,label:value==="nonveg"?"All diets":value}))}/>
        <label>Preferences<input value={p.preference_query} onChange={e=>update(i,{preference_query:e.target.value})}/></label>
        {(["allergies","dislikes"] as const).map(field=><label key={field}>{field} · comma separated
          <input value={p[field].join(",")} onChange={e=>update(i,{[field]:e.target.value.split(",")})}/></label>)}
        <label>Max share ₹<input type="number" min="0" value={p.max_share??""} onChange={e=>update(i,{max_share:e.target.value?Number(e.target.value):null})}/></label>
        {people.length>2&&<button type="button" onClick={()=>{set(people.filter((_,k)=>k!==i));show(undefined)}}>Remove diner</button>}
      </div>)}
      {people.length<6&&<button type="button" onClick={()=>{set([...people,empty()]);show(undefined)}}><Plus size={14}/> Add diner</button>}
      <label>Group budget ₹<input type="number" min={0} placeholder={String(shop.cart?.budget??"")} value={cap} onChange={e=>{limit(e.target.value);show(undefined)}}/></label>
      <button type="button" className="solid" disabled={shop.busy||people.length<2||people.length>6||people.some(p=>!p.diner_name.trim())}
        onClick={()=>shop.run(async()=>show(await api<Result>("squad/solve",{diners:people.map(p=>({...p,
          allergies:p.allergies.map(s=>s.trim()).filter(Boolean),dislikes:p.dislikes.map(s=>s.trim()).filter(Boolean)})),
          paste_id:origin,group_budget:cap?Number(cap):null})))}>Find a shared kitchen</button>
      {result&&(result.conflict?<p role="status">{result.message} {result.bottlenecks?.map(d=>d.diner_name+" · "+d.reason).join(", ")}</p>:
        <><BasketOffer p={result} shop={shop} group/>
        {result.split_bill&&<SplitBillCard
          initialSplit={result.split_bill}
          dinerItems={result.items.map(it=>({diner_name:it.diner_name||"Diner",dish_name:it.name,price:it.price}))}
        />}</>)}
    </div>}
  </section>
}
