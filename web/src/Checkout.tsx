import {MealChoices,Scorecard,SquadFeast,TasteDNA,Tradeoffs,type Meal,type Trace,type Trade} from "./Decisions";
import {Guardian} from "./Guardian";
import {useState,useEffect,useRef} from "react";
import {motion} from "motion/react";
import {Clock3,Flame,Globe,IndianRupee,Leaf,Lock,MapPin,Mic,ShieldAlert,ShieldCheck,SlidersHorizontal,Sparkles,Users,Volume2,VolumeX,X} from "lucide-react";
import {api,RecipientBanner,tool,type Shop,type Cart,type Options} from "./Shop";
import {styles,type Theme} from "./themes";
import {ThemedSelect} from "./ThemedSelect";
import {AnimatedScooter,ChefSteam,GenieAvatar,ThemeAmbience,VoiceEqualizer} from "./ThemeAccents";
import {FoodImage} from "./Kitchen";
import {useVoiceGenie} from "./useVoiceGenie";
import {analyzeTranscript,applyCorrection,extractVoiceGeoCandidates,type TranscriptCorrection} from "./voiceNormalize";
import {MapLocationPicker} from "./MapLocationPicker";

type Review={id:string,kind:"second"|"quote"|"swap",expires:number,cart:Cart};
type Chat={role:string,content:string};
type TranslationInfo={configured:boolean,provider:string,languages:Record<string,string>};
type Status={glass_box_trace?:Trace,language?:string,configured:boolean,review:Review|null,history:Chat[],translation?:TranslationInfo};
type Order={order_id:string,status:string,created:number,cart:Cart,can_cancel:boolean,
  recipient_name?:string|null,recipient_label?:string|null,delivery_city?:string|null,delivery_address?:string|null,
  events:{id:number,status:string,at:number}[]};
type PreferencePrompt={term:string,count:number,inferred_matches:string[],engine:string};
type RecipientSwitchPrompt={
  requested_city:string,current_city:string,cart_count:number,
  saved_matches:{id:string,label:string,recipient_name:string,city:string,diet?:string|null}[]
};
type Memory={enabled:boolean,cart?:Cart,previous?:number,fingerprint?:string};
const clock=(at:number)=>new Date(at*1000).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",second:"2-digit"});
const dateInput=(n:number)=>new Date((n+19800)*1000).toISOString().slice(0,16);
const parseDeadline=(value:FormDataEntryValue|null)=>{
  if(typeof value!=="string"||!value)return null;
  const iso=value.length===16?value+":00+05:30":value+"+05:30";
  const ms=Date.parse(iso);
  return Number.isFinite(ms)?Math.round(ms/1000):null;
};
const statusName=(s:string)=>s.replaceAll("_"," ").toLowerCase();

function Receipt({cart}:{cart:Cart}){
  return <div className="receipt">
    {cart.lines.map(l=><p key={l.id}>{l.quantity} × {l.name} · ₹{l.price*l.quantity}</p>)}
    <b>₹{cart.total} · about {cart.eta_min} min · {cart.city}</b>
    <small>Basket limit ₹{cart.budget} · No fees</small>
  </div>
}

const ORDER_STEPS=[
  {key:"PLACED",label:"Placed"},
  {key:"ACCEPTED",label:"Accepted"},
  {key:"PREPARING",label:"Preparing"},
  {key:"OUT_FOR_DELIVERY",label:"On the way"},
  {key:"DELIVERED",label:"Delivered"},
];

export function Live({shop,history=false}:{shop:Shop,history?:boolean}){
  const [orders,setOrders]=useState<Order[]>([]);
  const [online,setOnline]=useState(false);
  const [failed,setFailed]=useState(false);
  const refresh=()=>api<Order[]>("orders").then(o=>{setOrders(o);setFailed(false)}).catch(()=>setFailed(true));
  useEffect(()=>{
    void refresh();
    const source=new EventSource("/api/events");
    let cursor=0;
    let timer=0;
    source.onopen=()=>setOnline(true);
    source.onerror=()=>setOnline(false);
    source.onmessage=e=>{
      if(Number(e.lastEventId)<=cursor)return;
      cursor=Number(e.lastEventId);
      clearTimeout(timer);timer=window.setTimeout(refresh,80)
    };
    return ()=>{source.close();clearTimeout(timer)}
  },[]);
  const visible=history?orders:orders.slice(0,1);
  return <section className="timeline">
    <small>Simulated delivery · {online&&!failed?"Live updates":"Reconnecting…"}</small>
    {(failed||!online)&&<button onClick={refresh}>Refresh history</button>}
    {history&&!failed&&!orders.length&&<p>No recent orders.</p>}
    {visible.map(o=>{
      const cancelled=o.status==="CANCELLED";
      const stepIdx=Math.max(0,ORDER_STEPS.findIndex(s=>s.key===o.status));
      const pct=cancelled?0:Math.round((stepIdx/4)*100);
      return <article key={o.order_id} className="orderCard">
        <div className="pair" style={{marginBlock:0,justifyContent:"space-between"}}>
          <b>#{o.order_id.slice(0,8)} · {statusName(o.status)}</b>
          <div className="pair" style={{marginBlock:0}}>
            {o.recipient_name&&<span className="orderRecipientTag"><Users size={12}/>For {o.recipient_name} ({o.recipient_label}) · {o.delivery_city||o.cart.city}</span>}
            {!o.can_cancel&&!cancelled&&o.status!=="DELIVERED"&&<span className="genieStatusPill"><Lock size={12}/>Kitchen active</span>}
          </div>
        </div>
        {o.delivery_address&&history&&<small style={{display:"block",marginTop:"4px"}}>Delivered to: {o.delivery_address}</small>}
        {!cancelled&&<div className="orderStepper" aria-hidden="true">
          <div className="stepperTrackWrap">
            <div className="stepperBar"><div className="stepperFill" style={{width:Math.max(8,pct)+"%"}}/></div>
            <div className="stepperRider" style={{left:Math.min(93,Math.max(9,7+pct*0.85))+"%"}}><AnimatedScooter compact/></div>
          </div>
          <div className="stepperNodes">
            {ORDER_STEPS.map((st,i)=><span key={st.key} className={"stepNode"+(i<stepIdx?" done":i===stepIdx?" current":"")}>
              <i/><span>{st.label}</span>
            </span>)}
          </div>
        </div>}
        {history&&<Receipt cart={o.cart}/>}
        <ol>{o.events.map(e=><li key={e.id}>{clock(e.at)} IST · {statusName(e.status)}</li>)}</ol>
        {o.can_cancel&&<button disabled={shop.busy} onClick={()=>shop.run(async()=>{
          const result=await tool<{code:string,message:string}>("cancel_order",{order_id:o.order_id});
          await refresh();if(result.code!=="OK")throw Error(result.message)
        })}>Cancel simulated order</button>}
      </article>;
    })}
  </section>
}

export function Usual({shop}:{shop:Shop}){
  const [memory,set]=useState<Memory>();
  useEffect(()=>{api<Memory>("usual").then(set).catch(()=>set(undefined))},[]);
  if(!memory)return null;
  const thumbDish=memory.cart?.lines?.[0];
  return <section className="usualCard">
    <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
      <h3 style={{margin:0}}>Your usual</h3>
      {memory.enabled&&memory.cart&&<span className="genieStatusPill">Today ₹{memory.cart.total}</span>}
    </div>
    {memory.enabled?<>{memory.cart?<>
        <div className="pair" style={{alignItems:"flex-start"}}>
          {thumbDish&&<FoodImage small dish={thumbDish} className="cartThumb"/>}
          <div style={{flex:1,minWidth:0}}><Receipt cart={memory.cart}/></div>
        </div>
        <small>Last time ₹{memory.previous} · {memory.cart.message||"Rechecked for your current profile."}</small>
        <button disabled={shop.busy||memory.cart.code!=="OK"||!!shop.cart?.lines.length} onClick={()=>shop.run(async()=>{
          await api("usual",{fingerprint:memory.fingerprint});await shop.refresh();shop.open("Cart")
        })}>Load into empty cart</button></>:<p>No remembered completed deliveries yet.</p>}</>:
      <small>Opt in to suggest your last delivered meal at today's prices.</small>}
    <button disabled={shop.busy} onClick={()=>shop.run(async()=>set(await api<Memory>("memory",{enabled:!memory.enabled})))}>
      {memory.enabled?"Forget usual and turn off":"Remember my usual"}</button>
    <small>Forgetting removes suggestions from earlier orders. Order history stays available.</small>
  </section>
}

export function Checkout({shop,opts,chat=false,theme="ember"}:{shop:Shop,opts?:Options,chat?:boolean,theme?:Theme}){
  const [enabled,setEnabled]=useState<boolean>();
  const [translation,setTranslation]=useState<TranslationInfo>();
  const [lang,setLang]=useState("auto");
  const [detected,setDetected]=useState("");
  const feedback=useRef<HTMLDivElement>(null);
  const lastReply=useRef<HTMLParagraphElement>(null);
  const reveal=(node:HTMLElement|null)=>requestAnimationFrame(()=>node?.scrollIntoView({block:"nearest",behavior:"instant"}));
  const [review,setReview]=useState<Review|null>(null);
  const [meal,setMeal]=useState<Meal>();
  const [audit,setAudit]=useState<Trace>();
  const [cards,setCards]=useState<Trade[]>([]);
  const [trace,setTrace]=useState<string[]>([]);
  const [messages,setMessages]=useState<Chat[]>([]);
  const [draft,setDraft]=useState("");
  const [notice,setNotice]=useState("");
  const [now,setNow]=useState(Date.now()/1000);
  const [editingConstraints,setEditingConstraints]=useState(false);
  const [ignoredRaws,setIgnoredRaws]=useState<string[]>([]);
  const [editDiet,setEditDiet]=useState<string>("");
  const [preferencePrompt,setPreferencePrompt]=useState<PreferencePrompt|null>(null);
  const [recipientPrompt,setRecipientPrompt]=useState<RecipientSwitchPrompt|null>(null);
  const [showOneTimeForm,setShowOneTimeForm]=useState(false);
  const [recipName,setRecipName]=useState("");
  const [recipLabel,setRecipLabel]=useState("Friend");
  const [recipAddress,setRecipAddress]=useState("");
  const [recipLat,setRecipLat]=useState("18.5204");
  const [recipLng,setRecipLng]=useState("73.8567");
  const [recipOverridePref,setRecipOverridePref]=useState(false);
  const [recipDiet,setRecipDiet]=useState("");
  const [recipAllergens,setRecipAllergens]=useState<string[]>([]);
  const [recipClearCart,setRecipClearCart]=useState(false);
  const [recipServiceable,setRecipServiceable]=useState(true);
  const [geoCorrections,setGeoCorrections]=useState<TranscriptCorrection[]>([]);
  const controller=useRef<AbortController|null>(null);
  const langTriggerRef=useRef<HTMLDivElement>(null);
  const cart=shop.cart;
  const cityPins=opts?.city_pins||{};
  useEffect(()=>{
    setEditDiet(cart?.limits?.diet?String(cart.limits.diet):"");
  },[cart?.limits?.diet,editingConstraints]);
  const voice=useVoiceGenie({
    lang,
    bhashiniConfigured:Boolean(translation?.configured),
    onTranscript:(text)=>setDraft(text),
  });
  useEffect(()=>{
    let live=true;
    api<Status>("genie").then(x=>{
      if(live){setAudit(x.glass_box_trace);setEnabled(x.configured);setDetected(x.language||"");setMessages(x.history);setReview(x.review);setTranslation(x.translation)}
    }).catch(()=>setNotice("Review unavailable. Reopen this panel to try again."));
    return ()=>{live=false;controller.current?.abort()}
  },[]);
  useEffect(()=>{
    if(!review)return;
    const timer=setInterval(()=>setNow(Date.now()/1000),1000);
    return ()=>clearInterval(timer)
  },[review]);
  function send(action:string,overrideText?:string){
    const text=action==="message"?(overrideText??draft).trim():"";
    if(voice.listening)voice.stopListening();
    void shop.run(async()=>{
      const abort=new AbortController();controller.current=abort;
      setMeal(undefined);setAudit(undefined);setCards([]);
      setTrace([]);setNotice("");setReview(null);setIgnoredRaws([]);setPreferencePrompt(null);setRecipientPrompt(null);voice.clearVoiceState();
      if(text){setMessages(m=>[...m,{role:"user",content:text}]);setDraft("")}
      let finished=false,ordered=false,reply="",outcome="";
      let latestReview:Review|null=null;
      try{
        const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({request_id:crypto.randomUUID(),action,text,review_id:review?.id||"",lang}),signal:abort.signal});
        if(!response.ok||!response.body)throw Error(response.status===401?"Session expired":"Check cart and history, then try again.");
        const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer="";
        while(true){
          const chunk=await reader.read();if(chunk.done)break;
          const lines=(buffer+chunk.value).split("\n");buffer=lines.pop()!;
          for(const line of lines){
            const event=JSON.parse(line);
            switch(event.type){
              case "meal_clarifier":case "combo_proposals":setMeal(event);break;
              case "glass_box_trace":setAudit(event);break;
              case "counterfactual_cards":setCards(event.cards);break;
              case "text":
                const continuing=!!reply;reply+=event.delta;
                const content=reply;
                setMessages(m=>[...(continuing&&m.at(-1)?.role==="assistant"?m.slice(0,-1):m),{role:"assistant",content}]);break;
              case "start":setTrace(t=>[...t,event.name+" …"]);break;
              case "finish":setTrace(t=>[...t.slice(0,-1),event.name+" · "+event.code+" · "+event.ms+" ms"]);break;
              case "swap":setNotice("Replace "+event.original+" with "+event.replacement.name+" · ₹"+event.replacement.price+" each?");break;
              case "review":latestReview=event;setReview(event);setNow(Date.now()/1000);break;
              case "order":ordered=true;break;
              case "cart":shop.setCart(event.cart);break;
              case "constraints":
                setDetected(event.language);
                shop.setCart(prev=>prev?{
                  ...prev,
                  city:event.city??prev.city,
                  diet:event.diet??prev.diet,
                  allergens:Array.isArray(event.allergens)?event.allergens:prev.allergens,
                  custom_allergens:Array.isArray(event.custom_allergens)?event.custom_allergens:prev.custom_allergens,
                  unverified_custom_allergens:Array.isArray(event.unverified_custom_allergens)?event.unverified_custom_allergens:prev.unverified_custom_allergens,
                  budget:typeof event.budget==="number"?event.budget:prev.budget,
                  limits:{
                    ...prev.limits,
                    budget:typeof event.budget==="number"?event.budget:prev.limits.budget,
                    custom_allergens:Array.isArray(event.custom_allergens)?event.custom_allergens:prev.limits.custom_allergens,
                    deadline:event.deadline!==undefined?event.deadline:prev.limits.deadline,
                    spice_min:typeof event.spice_min==="number"?event.spice_min:prev.limits.spice_min,
                    spice_max:typeof event.spice_max==="number"?event.spice_max:prev.limits.spice_max,
                  },
                }:prev);
                break;
              case "translated":if(event.direction==="in")setTrace(t=>[...t,`Bhashini ${event.source_lang}→en`]);break;
              case "preference_prompt":
                setPreferencePrompt({term:event.term,count:event.count,inferred_matches:event.inferred_matches||[],engine:event.engine||"ml_semantic"});
                break;
              case "recipient_switch_prompt":
                setRecipientPrompt({requested_city:event.requested_city,current_city:event.current_city,saved_matches:event.saved_matches||[],cart_count:event.cart_count||0});
                setShowOneTimeForm(false);
                setRecipClearCart((event.cart_count||0)>0);
                {
                  const pin=cityPins[event.requested_city];
                  if(pin){setRecipLat(String(pin[0]));setRecipLng(String(pin[1]))}
                  setRecipServiceable(true);
                }
                break;
              case "notice":outcome=event.message;setNotice(outcome);break;
              case "error":outcome=event.message;setNotice(outcome);if(text)setDraft(text);break;
              case "done":finished=true;break;
            }
          }
        }
        if(!finished)throw Error("Stream interrupted. Review the saved basket before retrying.");
        if(latestReview){
          const rc=latestReview.cart;
          const q=latestReview.kind==="second"
            ?"Above 2000 rupees, second confirmation required. Approve or decline on screen."
            :latestReview.kind==="swap"
              ?"Review proposed swap on screen and approve or decline."
              :"Approve or decline this simulated order on screen.";
          voice.speak(`${reply?reply+" ":""}Total ₹${rc.total}, about ${rc.eta_min} minutes. ${q}`);
        }else if(reply){
          voice.speak(reply);
        }
      }finally{
        controller.current=null;
        await shop.refresh();
        if(ordered)shop.open("Orders")
        else requestAnimationFrame(()=>reveal(outcome?feedback.current:lastReply.current));
      }
    })
  }
  useEffect(()=>{
    if(!chat||!shop.pendingPrompt||enabled===undefined)return;
    const prompt=shop.pendingPrompt;
    shop.clearPrompt();
    if(!prompt.text)return;
    setDraft(prompt.text);
    if(enabled)send("message",prompt.text);
  },[chat,shop.pendingPrompt,enabled]);
  const expired=review&&(now>=review.expires||cart?.version!==review.cart.version||cart?.total!==review.cart.total||
    (review.kind!=="swap"&&(cart?.code!=="OK"||(!!cart?.limits.deadline&&now+cart.eta_min*60>Number(cart.limits.deadline)))));
  const activeCity=cart?.city||shop.account?.profile.city||"";
  const activeDiet=String(cart?.diet||shop.account?.profile.diet||"");
  const profileAllergens=shop.account?.profile.allergens||[];
  const extraAllergens=Array.isArray(cart?.limits?.allergens)?cart.limits.allergens.map(String):[];
  const activeAllergens=cart?.allergens??profileAllergens;
  const activeCustom=cart?.custom_allergens??shop.account?.profile.custom_allergens??[];
  const activeUnverified=cart?.unverified_custom_allergens??[];
  const combinedExclusions=[...activeAllergens,...activeCustom];
  const activeBudget=cart?.budget??shop.account?.profile.budget??500;
  const activeDeadline=cart?.limits?.deadline?Number(cart.limits.deadline):0;
  const deadlineExpired=activeDeadline>0&&activeDeadline*1000<=now*1000;
  const activeMaxEta=cart?.limits?.max_eta_min?Number(cart.limits.max_eta_min):0;
  const activeSpiceMin=cart?.limits?.spice_min!==undefined?Number(cart.limits.spice_min):0;
  const activeSpiceMax=cart?.limits?.spice_max!==undefined?Number(cart.limits.spice_max):5;
  const spiceLabel=activeSpiceMin>0&&activeSpiceMax<5?`${activeSpiceMin}-${activeSpiceMax}/5`:activeSpiceMin>0?`≥${activeSpiceMin}/5`:activeSpiceMax<5?`≤${activeSpiceMax}/5`:"";
  const activeLangLabel=lang==="auto"?(detected?translation?.languages?.[detected]||detected:"Auto"):translation?.languages?.[lang]||lang;
  const genieStatus:("ready"|"searching"|"listening"|"local")=voice.listening?"listening":shop.busy?"searching":enabled===false?"local":"ready";
  const statusLabel=genieStatus==="listening"?"Listening":genieStatus==="searching"?"Searching":genieStatus==="local"?"Constraint filters":"Ready";
  const voiceAnalysis=voice.fromVoice&&draft.trim()
    ?analyzeTranscript(draft,{cities:opts?.cities,allergens:opts?.allergens,ignoredRaws:new Set(ignoredRaws)})
    :null;
  useEffect(()=>{
    if(!voice.fromVoice||!draft.trim()){setGeoCorrections([]);return}
    const cands=extractVoiceGeoCandidates(draft,{cities:opts?.cities,ignoredRaws:new Set(ignoredRaws)});
    const localRaws=new Set((voiceAnalysis?.corrections||[]).map(c=>c.raw.toLowerCase()));
    const pendingCands=cands.filter(c=>!localRaws.has(c.raw.toLowerCase()));
    if(!pendingCands.length){setGeoCorrections([]);return}
    const abort=new AbortController();
    const timer=window.setTimeout(async()=>{
      const next:TranscriptCorrection[]=[];
      for(const cand of pendingCands){
        try{
          const resp=await fetch(`/api/location/resolve?q=${encodeURIComponent(cand.raw)}`,{signal:abort.signal});
          if(!resp.ok)continue;
          const res=await resp.json();
          if(res?.canonical_city&&String(res.canonical_city).toLowerCase()!==cand.raw.toLowerCase()){
            next.push({
              id:`city:${cand.raw}:${res.canonical_city}:${cand.start}`,
              raw:cand.raw,
              canonical:String(res.canonical_city),
              kind:"city",
              start:cand.start,
              end:cand.end,
            });
          }
        }catch{
          // Abort or offline
        }
      }
      setGeoCorrections(next);
    },250);
    return ()=>{window.clearTimeout(timer);abort.abort()};
  },[voice.fromVoice,draft,ignoredRaws.join("|")]);
  const allVoiceCorrections=(()=>{
    const base=voiceAnalysis?.corrections||[];
    if(!geoCorrections.length)return base;
    const seen=new Set(base.map(c=>`${c.start}:${c.end}`));
    return [...base,...geoCorrections.filter(c=>!seen.has(`${c.start}:${c.end}`))];
  })();
  const summaryParts=voiceAnalysis?[
    voiceAnalysis.summary.cities.length?`City ${voiceAnalysis.summary.cities.join("/")}`:"",
    voiceAnalysis.summary.diets.length?`Diet ${voiceAnalysis.summary.diets.join("/")}`:"",
    voiceAnalysis.summary.allergens.length?`Allergens ${voiceAnalysis.summary.allergens.join(", ")}`:"",
    voiceAnalysis.summary.budgets.length?`Budget ${voiceAnalysis.summary.budgets.join(", ")}`:"",
    voiceAnalysis.summary.quantities.length?`Qty ${voiceAnalysis.summary.quantities.join(", ")}`:"",
  ].filter(Boolean):[];
  return <section>
    {chat&&<>
      <div className="genieTopCard">
        <ThemeAmbience theme={theme}/>
        <GenieAvatar theme={theme} status={genieStatus}/>
        <div className="genieTopInfo">
          <div className="genieTopRow">
            <b>{styles[theme].name} Genie</b>
            <span className="genieStatusPill"><i className="genieStatusDot"/>{statusLabel}</span>
          </div>
          {cart&&<div className="miniBasket" style={{padding:0,marginTop:"2px"}}>
            <small style={{margin:0}}>{cart.lines.map(l=>l.quantity+" × "+l.name).join(", ")||"Empty basket"} · <button type="button" style={{padding:"2px 8px",minHeight:"24px",fontSize:"11.5px"}} onClick={()=>shop.open("Cart")}>Cart · ₹{cart.total}</button></small>
          </div>}
        </div>
      </div>
      <RecipientBanner shop={shop}/>
      {shop.account&&<section className="constraintsBar" aria-label="Interpreted constraints">
        <div className="constraintsHead">
          <small>Interpreted constraints</small>
          <button type="button" className="chipEditBtn" onClick={()=>setEditingConstraints(x=>!x)}>
            {editingConstraints?"Done":"Edit targets"}
          </button>
        </div>
        <div className="constraintsChips">
          <button type="button" className="chipBtn" data-chip="city" onClick={()=>shop.open("Profile")}><MapPin size={12}/>City · {activeCity}</button>
          <button type="button" className="chipBtn" data-chip="diet" onClick={()=>setEditingConstraints(x=>!x)}><Leaf size={12}/>Diet · {activeDiet}</button>
          <button type="button" className="chipBtn" data-chip="allergens" onClick={()=>setEditingConstraints(x=>!x)}>
            <ShieldCheck size={12}/>Allergens · {combinedExclusions.length?combinedExclusions.join(", "):"none"} <span className="mlMicroTag">ML+Semantic</span>
          </button>
          <button type="button" className="chipBtn" data-chip="budget" onClick={()=>setEditingConstraints(x=>!x)}><IndianRupee size={12}/>Budget · ₹{activeBudget}</button>
          {spiceLabel&&<button type="button" className="chipBtn" data-chip="spice" onClick={()=>setEditingConstraints(x=>!x)}><Flame size={12}/>Spice · {spiceLabel}</button>}
          <button type="button" className={"chipBtn"+(deadlineExpired?" warnChip":"")} data-chip="deadline" onClick={()=>setEditingConstraints(x=>!x)}>
            <Clock3 size={12}/>Deadline · {deadlineExpired?"Expired "+dateInput(activeDeadline).slice(11,16)+" IST":activeDeadline?dateInput(activeDeadline).slice(11,16)+" IST":activeMaxEta?activeMaxEta+" min":"Any time"}
          </button>
          {deadlineExpired&&<button type="button" className="chipBtn warnChip" onClick={()=>shop.edit({action:"limits",limits:{...cart?.limits,deadline:null}})}>
            <X size={12}/>Clear expired deadline
          </button>}
          <button type="button" className="chipBtn" data-chip="language" onClick={()=>(langTriggerRef.current?.querySelector("button") as HTMLButtonElement|null)?.focus()}>
            <Globe size={12}/>Language · {activeLangLabel}
          </button>
        </div>
        {shop.dislikes.length>0&&<div className="dislikeStrip" aria-label="Toggleable dietary dislikes">
          <small style={{margin:"0 6px 0 0",display:"inline-flex",alignItems:"center",gap:"4px"}}><SlidersHorizontal size={12}/>Dislikes:</small>
          {shop.dislikes.map(d=><button key={d.term} type="button" className={"dislikeToggleBtn compact"+(d.enabled&&!d.paused?" active":"")}
            aria-pressed={d.enabled&&!d.paused} data-dislike={d.term} disabled={shop.busy}
            onClick={()=>void shop.toggleDislike(d.term,!d.enabled)}>
            {d.term} · {d.paused?"paused":d.enabled?"ON":"OFF"}
          </button>)}
        </div>}
        {activeUnverified.length>0&&<div className="unverifiedBanner" role="status">
          <ShieldAlert size={15}/>
          <span>Custom exclusions ({activeUnverified.join(", ")}) check dish &amp; store names only — catalogue verifies the 7 core allergens; cross-contact is unverified.</span>
        </div>}
        {editingConstraints&&cart&&<form className="constraintsEdit" key={`${cart.version}-${editingConstraints}`} onSubmit={e=>{
          e.preventDefault();
          const fd=new FormData(e.currentTarget);
          const cap=fd.get("cap"),eta=fd.get("eta");
          const pickedAllergens=opts?.allergens.length?fd.getAll("extra_allergen").map(String):extraAllergens;
          shop.edit({action:"limits",limits:{...cart.limits,
            budget:cap?Number(cap):null,
            max_eta_min:eta?Number(eta):null,
            deadline:parseDeadline(fd.get("deadline")),
            diet:editDiet||null,
            allergens:pickedAllergens}});
          setEditingConstraints(false);
        }}>
          <div className="pair">
            <label>Session budget ₹<input type="number" min={0} name="cap" defaultValue={String(cart.limits.budget??"")}/></label>
            <label>Target minutes<input type="number" min={0} name="eta" defaultValue={String(cart.limits.max_eta_min??"")}/></label>
          </div>
          <div className="pair">
            <label>Deliver by · IST<input name="deadline" type="datetime-local" defaultValue={activeDeadline?dateInput(activeDeadline):""}/></label>
            <label>Stricter diet
              <ThemedSelect label="Stricter diet" value={editDiet} onChange={setEditDiet}
                options={[{value:"",label:`Profile (${shop.account.profile.diet})`},
                  ...(opts?.diets||["veg","jain","eggetarian","nonveg"]).map(d=>({value:d,label:d,icon:<Leaf size={13}/>}))]}/>
            </label>
          </div>
          {opts?.allergens&&opts.allergens.length>0&&<fieldset>
            <legend>Additional session allergens</legend>
            {opts.allergens.map(a=>{
              const fromProfile=profileAllergens.includes(a);
              return <label key={a}>
                <input type="checkbox" name="extra_allergen" value={a} disabled={fromProfile}
                  defaultChecked={fromProfile||extraAllergens.includes(a)}/>{a.replaceAll("_"," ")}
              </label>;
            })}
          </fieldset>}
          <div className="pair">
            <button className="solid" disabled={shop.busy}>Save constraints</button>
            <button type="button" disabled={shop.busy} onClick={()=>{
              shop.edit({action:"limits",limits:{budget:null,max_eta_min:null,deadline:null,diet:null,allergens:[],custom_allergens:[],spice_min:0,spice_max:5}});
              setEditingConstraints(false);
            }}>Clear targets</button>
            <button type="button" onClick={()=>shop.open("Profile")}>City / Profile</button>
          </div>
        </form>}
      </section>}
      {messages.length===0&&<div className="genieWelcome">
        <ChefSteam/>
        <p>Ask naturally in English, Hinglish, or Indian scripts — set budgets, allergies, custom exclusions, or deadlines anytime.</p>
        <div className="starterGrid">
          {(opts?.cuisines??[]).slice(0,3).map(cuisine=>"Show me "+cuisine).map(promptText=><button key={promptText} type="button" className="starterBtn"
            onClick={()=>{setDraft(promptText);send("message",promptText)}}>{promptText}</button>)}
        </div>
      </div>}
      <div className="decisionTools"><SquadFeast shop={shop}/><TasteDNA shop={shop} compact/></div>
      <div className="chatLog" aria-live="polite">{messages.map((m,i)=><motion.p key={i}
        className={m.role==="user"?"chatUser":"chatBot"}
        initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={{duration:0.18}}
        ref={i===messages.length-1?lastReply:null}><b>{m.role==="user"?"You":"Genie"} · </b>{m.content}</motion.p>)}</div>
      {meal&&<MealChoices key={meal.draft_id} meal={meal} shop={shop}/>}
      <Tradeoffs cards={cards} shop={shop}/>
      {!review&&<Scorecard data={audit}/>}
      {enabled===false&&<p role="status">Local filter mode active — Genie updates targets &amp; checks verified catalogue matches; connect a model key for open-ended chat.</p>}
      <form className="chatDock" onSubmit={e=>{e.preventDefault();if(enabled!==undefined)send("message")}}>
        <div ref={langTriggerRef}>
          <label>Language
            <ThemedSelect label="Language" value={lang} onChange={setLang}
              options={[{value:"auto",label:"Auto (English / Hinglish / Indic script)",icon:<Globe size={14}/>},
                ...Object.entries(translation?.languages||{en:"English",hi:"हिन्दी (Hindi)"}).map(([code,label])=>({value:code,label}))]}/>
          </label>
        </div>
        <div className="pair voiceTools">
          <button type="button" className={voice.listening?"micBtn listening":"micBtn"}
            aria-label={voice.listening?"Stop voice input":"Start voice input"}
            aria-pressed={voice.listening}
            onClick={voice.listening?voice.stopListening:voice.startListening}>
            {voice.listening?<VoiceEqualizer active/>:<Mic size={16}/>}{voice.listening?"Stop listening":"Voice input"}
          </button>
          <button type="button" aria-pressed={voice.muted} onClick={()=>voice.setMuted(!voice.muted)}>
            {voice.muted?<VolumeX size={16}/>:<Volume2 size={16}/>}{voice.muted?"Unmute voice":"Mute voice"}
          </button>
          {voice.speaking&&<button type="button" onClick={voice.stopSpeaking}>Stop speaking</button>}
          {voice.listening&&<small className="recBadge" role="status">Recording…</small>}
        </div>
        <label>Ask Genie<input value={draft} onChange={e=>{setDraft(e.target.value);voice.syncTranscriptCheck(e.target.value)}} maxLength={1000} placeholder="What would you like to eat?"/></label>
        {allVoiceCorrections.length>0&&<div className="voiceCorrections" role="region" aria-label="Voice transcript suggestions">
          {allVoiceCorrections.map(c=><div className="voiceCorrectionRow" key={c.id}>
            <span>Did you mean <b>{c.canonical}</b> instead of “{c.raw}”?</span>
            <div className="voiceCorrectionActions">
              <button type="button" className="chipBtn solid" onClick={()=>{
                const next=applyCorrection(draft,c);
                setDraft(next);
                voice.syncTranscriptCheck(next);
              }}>Use {c.canonical}</button>
              <button type="button" className="chipBtn" onClick={()=>setIgnoredRaws(prev=>[...prev,c.raw.toLowerCase()])}>
                Keep “{c.raw}”
              </button>
            </div>
          </div>)}
        </div>}
        {summaryParts.length>0&&<div className="voiceSummary" role="status"><small>Voice check: {summaryParts.join(" · ")}</small></div>}
        {voice.safetyWarning&&<p role="status" className="voiceReview">{voice.safetyWarning}</p>}
        {voice.voiceNote&&<small role="status">{voice.voiceNote}</small>}
        <small>{translation?.configured?"Bhashini Indic translation active. ":""}Keep addresses and payment details out of chat.</small>
        <div className="pair">
          <button className="solid" disabled={enabled===undefined||shop.busy||!draft.trim()}>Send</button>
          {controller.current&&<button type="button" onClick={()=>controller.current?.abort()}>Stop</button>}
        </div>
      </form>
    </>}
    {!!cart?.lines.length&&<Guardian shop={shop} onAccepted={()=>send("review")}/>}
    {trace.length>0&&<details open className="traceCard"><summary>Tool activity</summary>
      <ul className="traceList">{trace.map((x,i)=><li key={i}><i className="traceDot"/><span>{x}</span></li>)}</ul>
    </details>}
    {notice&&<div ref={feedback} className="genieNotice" role="status">{notice}</div>}
    {chat&&preferencePrompt&&<article className="preferencePromptCard" role="region" aria-label="Habit confirmation">
      <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
        <b><Sparkles size={15}/> Save preference for “{preferencePrompt.term}”?</b>
        <span className="mlGuardBadge">Excluded {preferencePrompt.count}×</span>
      </div>
      {preferencePrompt.inferred_matches.length>0&&<small style={{display:"block",marginBottom:"8px"}}>
        ML / Semantic engine guards dishes like: {preferencePrompt.inferred_matches.join(", ")}
      </small>}
      <div className="pair">
        <button type="button" className="solid" disabled={shop.busy} onClick={()=>{
          const t=preferencePrompt.term;
          setPreferencePrompt(null);
          void shop.decidePreference(t,"allergy").then(()=>setNotice(`Saved "${t}" as a permanent allergy with ML + semantic guard.`));
        }}>Save as Allergy (Always Block)</button>
        <button type="button" disabled={shop.busy} onClick={()=>{
          const t=preferencePrompt.term;
          setPreferencePrompt(null);
          void shop.decidePreference(t,"dislike").then(()=>setNotice(`Saved "${t}" as a toggleable dietary dislike.`));
        }}>Save as Dietary Dislike (Toggleable)</button>
        <button type="button" disabled={shop.busy} onClick={()=>{
          const t=preferencePrompt.term;
          setPreferencePrompt(null);
          void shop.decidePreference(t,"dismiss");
        }}>Not now</button>
      </div>
    </article>}
    {chat&&recipientPrompt&&<article className="recipientSwitchCard" role="region" aria-label="Cross-city recipient switch">
      <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
        <b><Users size={15}/> Order for someone in {recipientPrompt.requested_city}?</b>
        <span className="mlGuardBadge">Active: {recipientPrompt.current_city}</span>
      </div>
      {recipientPrompt.saved_matches.length>0&&<div className="recipientMatchList">
        {recipientPrompt.saved_matches.map(m=><div key={m.id} className="recipientMatchRow">
          <span><b>{m.recipient_name}</b> ({m.label}) · {m.city}</span>
          <button type="button" className="solid" disabled={shop.busy} onClick={()=>{
            setRecipientPrompt(null);
            void shop.switchRecipient({mode:"saved",recipient_id:m.id,clear_cross_city_cart:true});
          }}>Order for {m.recipient_name}</button>
        </div>)}
      </div>}
      <div className="pair">
        <button type="button" className="solid" disabled={shop.busy} onClick={()=>setShowOneTimeForm(x=>!x)}>
          Order for someone in {recipientPrompt.requested_city} (this order only)
        </button>
        <button type="button" disabled={shop.busy} onClick={()=>setRecipientPrompt(null)}>
          Stay in {recipientPrompt.current_city}
        </button>
      </div>
      {showOneTimeForm&&<form className="recipientForm" onSubmit={e=>{
        e.preventDefault();
        const reqCity=recipientPrompt.requested_city;
        void shop.switchRecipient({
          mode:"one_time",
          clear_cross_city_cart:recipClearCart,
          recipient:{
            recipient_name:recipName.trim(),
            label:recipLabel,
            city:reqCity,
            address:recipAddress.trim(),
            lat:Number(recipLat),
            lng:Number(recipLng),
            diet:recipOverridePref?(recipDiet||null):null,
            allergens:recipOverridePref?recipAllergens:[],
            custom_allergens:[],
            override_preferences:recipOverridePref,
          },
        }).then(()=>{setRecipientPrompt(null);setShowOneTimeForm(false);setNotice(`Switched delivery to ${recipName.trim()} in ${reqCity}. Home profile untouched.`)});
      }}>
        <div className="pair">
          <label>Name<input required value={recipName} onChange={e=>setRecipName(e.target.value)} maxLength={80} placeholder="e.g. Aarav"/></label>
          <label>Tag
            <ThemedSelect label="Recipient relationship" value={recipLabel} onChange={setRecipLabel}
              options={["Friend","Family","Colleague","Partner","Other"].map(x=>({value:x,label:x}))}/>
          </label>
        </div>
        <MapLocationPicker
          compact
          address={recipAddress}
          city={recipientPrompt.requested_city}
          lat={Number(recipLat)}
          lng={Number(recipLng)}
          onServiceableChange={setRecipServiceable}
          onPick={pick=>{
            if(pick.address)setRecipAddress(pick.address);
            setRecipLat(String(pick.lat));
            setRecipLng(String(pick.lng));
            setRecipServiceable(pick.serviceable);
          }}
        />
        <label>Address in {recipientPrompt.requested_city}<input required minLength={3} maxLength={240} value={recipAddress} onChange={e=>setRecipAddress(e.target.value)} placeholder="Street / landmark"/></label>
        <div className="pair">
          <label>Lat<input type="number" step="any" required value={recipLat} onChange={e=>{setRecipLat(e.target.value);setRecipServiceable(true)}}/></label>
          <label>Lng<input type="number" step="any" required value={recipLng} onChange={e=>{setRecipLng(e.target.value);setRecipServiceable(true)}}/></label>
        </div>
        <label className="checkInline"><input type="checkbox" checked={recipOverridePref} onChange={e=>setRecipOverridePref(e.target.checked)}/> Use recipient diet and additional allergies</label>
        {recipOverridePref&&<>
          <label>Recipient diet
            <ThemedSelect label="One-time recipient diet" value={recipDiet} onChange={setRecipDiet}
              options={[{value:"",label:"Same as my diet"},...(opts?.diets||["veg","jain","eggetarian","nonveg"]).map(d=>({value:d,label:d}))]}/>
          </label>
          {opts?.allergens&&<fieldset><legend>Recipient allergens</legend>{opts.allergens.map(a=><label key={a}>
            <input type="checkbox" checked={recipAllergens.includes(a)} onChange={e=>setRecipAllergens(prev=>e.target.checked?[...prev,a]:prev.filter(x=>x!==a))}/>
            {a.replaceAll("_"," ")}</label>)}</fieldset>}
        </>}
        {recipientPrompt.cart_count>0&&<label className="checkInline"><input required type="checkbox" checked={recipClearCart} onChange={e=>setRecipClearCart(e.target.checked)}/>
          Clear existing {recipientPrompt.current_city} basket ({recipientPrompt.cart_count} items) to switch to {recipientPrompt.requested_city}</label>}
        <button className="solid" disabled={shop.busy||!recipServiceable}>Switch delivery to {recipientPrompt.requested_city}</button>
      </form>}
    </article>}
    {review&&!expired?<article className="reviewCard">
      <Scorecard data={audit}/>
      <h3>{review.kind==="second"?"Second approval":review.kind==="swap"?"Proposed swap":"Review your order"}</h3>
      <RecipientBanner shop={shop}/>
      {review.kind==="swap"&&<small>Current basket before the proposed swap</small>}
      {(review.cart.unverified_custom_allergens?.length??0)>0&&<div className="unverifiedBanner" role="status">
        <ShieldAlert size={15}/>
        <span>Custom exclusions ({review.cart.unverified_custom_allergens?.join(", ")}): catalogue checks dish/kitchen names only; cross-contact unverified.</span>
      </div>}
      <Receipt cart={review.cart}/>
      <small>Expires at {clock(review.expires)} IST · Simulation only · No payment</small>
      {review.cart.total>2000&&<p>Above ₹2,000. Two separate approvals are required.</p>}
      <div className="pair">
        <button className="solid" disabled={shop.busy} onClick={()=>send("approve")}>
          {review.kind==="swap"?"Accept swap and review":(review.kind==="second"?"Confirm again":"Approve")+" · ₹"+review.cart.total}</button>
        <button disabled={shop.busy} onClick={()=>send("decline")}>Decline</button>
      </div>
    </article>:<>
      {expired&&<p role="alert">Review expired or basket changed. Check the current total and arrival time.</p>}
      {!!cart?.lines.length&&<button className="solid" disabled={shop.busy||cart.code!=="OK"||enabled===undefined}
        onClick={()=>send("review")}>Preview simulated order</button>}
    </>}
    {chat&&!!cart?.lines.length&&<details className="manageLines">
      <summary>Manage cart · {cart.lines.length} {cart.lines.length===1?"line":"lines"}</summary>
      {cart.lines.map(line=><div className="pair" key={line.id}><span>{line.quantity} × {line.name}</span>
        <button disabled={shop.busy} onClick={()=>shop.edit({action:"remove",dish_id:line.id})}>Remove {line.id}</button></div>)}
      <button disabled={shop.busy} onClick={()=>shop.edit({action:"clear"})}>Clear cart</button>
    </details>}
    {chat&&<Live shop={shop}/>}
  </section>
}
