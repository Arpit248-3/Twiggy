import {MealChoices,Scorecard,SquadFeast,TasteDNA,Tradeoffs,type Meal,type Trace,type Trade} from "./Decisions";
import {Guardian} from "./Guardian";
import {EtaBandBadge} from "./EtaBadge";
import {BeatLastButton,BeatLastCard,type BeatLastOrderResult} from "./BeatLastCard";
import {SplitBillCard} from "./SplitBillCard";
import {useState,useEffect,useRef} from "react";
import {motion} from "motion/react";
import {AlertTriangle,Clock3,Flame,Globe,IndianRupee,Leaf,Lock,MapPin,Mic,Navigation,Radar,ReceiptText,Route,ShieldAlert,ShieldCheck,SlidersHorizontal,Sparkles,Store,Users,Volume2,VolumeX,X} from "lucide-react";
import {api,RecipientBanner,tool,type Shop,type Cart,type Options,type AreaFence,type SelectedOutlet,type BranchDisambiguation,type WrongLocalityGuard,type VoiceConfirmation,type CorridorSearchResult} from "./Shop";
import {styles,type Theme} from "./themes";
import {ThemedSelect} from "./ThemedSelect";
import {AnimatedScooter,ChefSteam,GenieAvatar,ThemeAmbience,VoiceEqualizer} from "./ThemeAccents";
import {FoodImage} from "./Kitchen";
import {useVoiceGenie} from "./useVoiceGenie";
import {analyzeTranscript,applyCorrection,extractVoiceGeoCandidates,type TranscriptCorrection} from "./voiceNormalize";
import {MapLocationPicker} from "./MapLocationPicker";
import {CorridorPanel} from "./CorridorPanel";

type Review={id:string,kind:"second"|"quote"|"swap",expires:number,cart:Cart};
type Chat={role:string,content:string};
type TranslationInfo={configured:boolean,provider:string,languages:Record<string,string>};
type Workflow={id:string,kind:string,expected_count?:number,collected_items:{recipient_name:string,nickname?:string}[],missing_fields:string[],repair_notes:{from:string,to:string}[],draft_payload:{remove?:string[]}};
type Status={pending_workflow?:Workflow|null,glass_box_trace?:Trace,language?:string,configured:boolean,review:Review|null,history:Chat[],translation?:TranslationInfo,active_area_fence?:AreaFence|null,selected_outlet?:SelectedOutlet|null,voice_retry_count?:number};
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
    {cart.eta_band&&<div style={{marginBlock:"4px"}}><EtaBandBadge band={cart.eta_band} compact/></div>}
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
  const [splitOrderId,setSplitOrderId]=useState<string|null>(null);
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
        <div className="pair" style={{marginBlock:"6px 0"}}>
          {o.can_cancel&&<button disabled={shop.busy} onClick={()=>shop.run(async()=>{
            const result=await tool<{code:string,message:string}>("cancel_order",{order_id:o.order_id});
            await refresh();if(result.code!=="OK")throw Error(result.message)
          })}>Cancel simulated order</button>}
          {history&&<button type="button" className="chipBtn" aria-expanded={splitOrderId===o.order_id}
            onClick={()=>setSplitOrderId(prev=>prev===o.order_id?null:o.order_id)}>
            <ReceiptText size={13}/> Split Bill &amp; UPI QR
          </button>}
        </div>
        {history&&splitOrderId===o.order_id&&<SplitBillCard orderId={o.order_id}/>}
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
  const [branchDisambig,setBranchDisambig]=useState<BranchDisambiguation|null>(null);
  const [wrongLocality,setWrongLocality]=useState<WrongLocalityGuard|null>(null);
  const [voiceConfirm,setVoiceConfirm]=useState<VoiceConfirmation|null>(null);
  const [voicePickMap,setVoicePickMap]=useState(false);
  const [corridorResult,setCorridorResult]=useState<CorridorSearchResult|null>(null);
  const [showCorridor,setShowCorridor]=useState(false);
  const [showFenceMap,setShowFenceMap]=useState(false);
  const [fenceSuggestedRadius,setFenceSuggestedRadius]=useState<number|null>(null);
  const [lastVoiceQuery,setLastVoiceQuery]=useState("");
  const [beatLast,setBeatLast]=useState<BeatLastOrderResult|null>(null);
  const controller=useRef<AbortController|null>(null);
  const langTriggerRef=useRef<HTMLDivElement>(null);
  const askInputRef=useRef<HTMLInputElement>(null);
  // Voice agent signals (see Shop.tsx): a barge-in silences the reply of the turn in flight.
  const muteTurn=useRef(false);
  const seenInterrupt=useRef(shop.voiceInterruptSeq);
  const seenDecision=useRef(shop.voiceDecision.seq);
  const seenFocus=useRef(shop.voiceFocusSeq);
  const [workflow,setWorkflow]=useState<Workflow|null>(null);
  const [draftNickname,setDraftNickname]=useState("");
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
    // Voice autopilot FOCUS_TEXT_INPUT lands on the Genie ask field (voiceFocusSeq bumps per request).
    if(shop.voiceFocusSeq===seenFocus.current||shop.panel!=="Genie")return;
    seenFocus.current=shop.voiceFocusSeq;
    askInputRef.current?.focus();
    askInputRef.current?.scrollIntoView({block:"nearest",behavior:"smooth"});
  },[shop.voiceFocusSeq,shop.panel]);
  useEffect(()=>{
    let live=true;
    api<Status>("genie").then(x=>{
      if(live){
        setWorkflow(x.pending_workflow??null);
        setAudit(x.glass_box_trace);setEnabled(x.configured);setDetected(x.language||"");setMessages(x.history);setReview(x.review);setTranslation(x.translation);
        if(x.active_area_fence!==undefined)shop.setAreaFence(x.active_area_fence||null);
        if(x.selected_outlet!==undefined)shop.setSelectedOutlet(x.selected_outlet||null);
      }
    }).catch(()=>setNotice("Review unavailable. Reopen this panel to try again."));
    return ()=>{live=false;controller.current?.abort()}
  },[]);
  useEffect(()=>{
    if(!review)return;
    const timer=setInterval(()=>setNow(Date.now()/1000),1000);
    return ()=>clearInterval(timer)
  },[review]);
  function send(action:string,overrideText?:string,sourceOverride?:"text"|"voice",workflowAction?:string){
    const text=action==="message"?(overrideText??draft).trim():"";
    const sendSource:"voice"|"text"=sourceOverride??(action==="message"&&voice.fromVoice?"voice":"text");
    if(text&&sendSource==="voice")setLastVoiceQuery(text);
    if(voice.listening)voice.stopListening();
    void shop.run(async()=>{
      const abort=new AbortController();controller.current=abort;
      muteTurn.current=false;
      setMeal(undefined);setAudit(undefined);setCards([]);
      setTrace([]);setNotice("");setReview(null);setIgnoredRaws([]);setPreferencePrompt(null);setRecipientPrompt(null);
      setBranchDisambig(null);setWrongLocality(null);setVoiceConfirm(null);setVoicePickMap(false);setCorridorResult(null);setBeatLast(null);
      voice.clearVoiceState();
      if(text){setMessages(m=>[...m,{role:"user",content:text}]);setDraft("")}
      let finished=false,ordered=false,reply="",outcome="",sync=false;
      let latestReview:Review|null=null;
      try{
        const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({request_id:crypto.randomUUID(),action,text,review_id:review?.id||"",lang,source:sendSource,
            workflow_action:workflowAction,workflow_id:workflowAction?workflow?.id:undefined,
            nickname:workflowAction==="nickname"?draftNickname:undefined}),signal:abort.signal});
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
              case "branch_disambiguation":
                setBranchDisambig(event);
                break;
              case "selected_outlet":
                if(event.outlet)shop.setSelectedOutlet(event.outlet);
                break;
              case "area_fence":
                shop.setAreaFence(event.area_fence||null);
                setFenceSuggestedRadius(typeof event.suggested_radius_km==="number"?event.suggested_radius_km:null);
                if(!event.area_fence)setShowFenceMap(false);
                break;
              case "wrong_locality_guard":
                setWrongLocality(event);
                break;
              case "voice_confirmation":
                setVoiceConfirm(event);
                setVoicePickMap(false);
                if(event.suggest_typing){
                  requestAnimationFrame(()=>{
                    askInputRef.current?.focus();
                    askInputRef.current?.scrollIntoView({block:"nearest",behavior:"smooth"});
                  });
                }
                break;
              case "corridor_results":
                setCorridorResult(event);
                setShowCorridor(true);
                break;
              case "beat_last_order":
                setBeatLast(event);
                break;
              case "notice":outcome=event.message;setNotice(outcome);break;
              case "error":outcome=event.message;setNotice(outcome);if(text)setDraft(text);break;
              case "done":
                finished=true;
                if(event.pending_workflow!==undefined)setWorkflow(event.pending_workflow);
                if(workflowAction==="nickname")setDraftNickname("");
                sync=Boolean(event.mutation_flags?.length);
                if(event.distance_ref){
                  const r=event.distance_ref;
                  shop.setDistanceRef(r.ref_id?r.ref_type+":"+r.ref_id:"current");
                }
                break;
            }
          }
        }
        if(!finished)throw Error("Stream interrupted. Review the saved basket before retrying.");
        if(muteTurn.current){
          muteTurn.current=false;   // the user interrupted this turn: show the reply, do not read it
        }else if(latestReview){
          const rc=latestReview.cart;
          // Nothing is ordered until the user approves on screen or says the exact phrase.
          const q=latestReview.kind==="second"
            ?"Above 2000 rupees, second confirmation required. Approve or decline on screen, or say: approve high value order."
            :latestReview.kind==="swap"
              ?"Review proposed swap on screen and approve or decline, or say: approve swap."
              :"Approve or decline this simulated order on screen, or say: confirm order.";
          voice.speak(`${reply?reply+" ":""}Total ₹${rc.total}, about ${rc.eta_min} minutes. ${q}`);
        }else if(reply){
          voice.speak(reply);
        }
      }finally{
        controller.current=null;
        if(sync){await shop.sync();shop.setRevision(v=>v+1)}
        else await shop.refresh();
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
    // A spoken request is always sent (hands-free), including in local filter mode.
    if(enabled||prompt.source==="voice")send("message",prompt.text,prompt.source);
  },[chat,shop.pendingPrompt,enabled]);
  const expired=review&&(now>=review.expires||cart?.version!==review.cart.version||cart?.total!==review.cart.total||
    (review.kind!=="swap"&&(cart?.code!=="OK"||(!!cart?.limits.deadline&&now+cart.eta_min*60>Number(cart.limits.deadline)))));
  // ── voice agent bridge ──
  // Tell the orb when Genie is reading a reply, when its own mic is in use, and which review (if
  // any) is waiting, so the orb can close its microphone and offer spoken confirmation. This runs
  // for both places this component is mounted (Genie chat and the cart's review); only one of them
  // exists at a time.
  const reviewKind=review&&!expired?review.kind:null;
  const setGenieVoice=shop.setGenieVoice;
  useEffect(()=>{
    setGenieVoice({speaking:voice.speaking,mic:voice.listening,review:reviewKind});
  },[setGenieVoice,voice.speaking,voice.listening,reviewKind]);
  useEffect(()=>()=>{setGenieVoice({speaking:false,mic:false,review:null})},[]);
  useEffect(()=>{voice.setMuted(shop.voiceMuted)},[shop.voiceMuted]);
  useEffect(()=>{
    // Barge-in: stop reading now; if a turn is still running, its reply will not be read either.
    if(shop.voiceInterruptSeq===seenInterrupt.current)return;
    seenInterrupt.current=shop.voiceInterruptSeq;
    voice.stopSpeaking();
    if(shop.busy)muteTurn.current=true;
  },[shop.voiceInterruptSeq]);
  useEffect(()=>{
    // "confirm order" / "decline order": the server matched the exact phrase for the review on
    // screen. It goes through the same approve/decline call as the buttons.
    if(shop.voiceDecision.seq===seenDecision.current)return;
    seenDecision.current=shop.voiceDecision.seq;
    if(review&&!expired&&!shop.busy)send(shop.voiceDecision.kind);
  },[shop.voiceDecision.seq]);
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
          {shop.selectedOutlet&&<button type="button" className="chipBtn" data-chip="selected-outlet" onClick={()=>shop.setSelectedOutlet(null)}>
            <Store size={12}/>Outlet · {shop.selectedOutlet.name}<X size={12}/>
          </button>}
          {shop.areaFence&&<div className="areaFencePill" data-chip="area-fence" role="group" aria-label="Active area filter">
            <button type="button" className="areaFenceMainBtn" onClick={()=>setShowFenceMap(x=>!x)}>
              <Radar size={12}/>{shop.areaFence.mode==="landmark"?"Near":"Area"} · {shop.areaFence.label} ({shop.areaFence.radius_km} km)
            </button>
            <div className="radiusSwitchGroup" role="group" aria-label="Radius options">
              {Array.from(new Set([2.5,...(shop.areaFence.mode==="landmark"||fenceSuggestedRadius===3.5?[3.5]:[]),4,6])).map(r=><button key={r} type="button"
                className={"radiusBtn"+(Math.abs(shop.areaFence!.radius_km-r)<0.05?" active":"")}
                aria-pressed={Math.abs(shop.areaFence!.radius_km-r)<0.05}
                onClick={()=>void shop.setOrResizeAreaFence({action:"resize",radius_km:r}).then(res=>{if(res)setFenceSuggestedRadius(res.suggested_radius_km??null)})}>
                {r} km
              </button>)}
            </div>
            <button type="button" className="radiusBtn" aria-label="Toggle area fence map preview" aria-pressed={showFenceMap} onClick={()=>setShowFenceMap(x=>!x)}>
              {showFenceMap?"Hide map":"Map"}
            </button>
            <button type="button" className="areaFenceClearBtn" aria-label="Clear area fence" onClick={()=>{
              setShowFenceMap(false);
              setFenceSuggestedRadius(null);
              void shop.setOrResizeAreaFence({action:"clear"});
            }}><X size={12}/></button>
          </div>}
        </div>
        {showFenceMap&&shop.areaFence&&<div className="fenceMapDrawer">
          <MapLocationPicker
            compact
            hideSearch
            city={shop.areaFence.city||activeCity}
            address={shop.areaFence.label}
            lat={shop.areaFence.lat}
            lng={shop.areaFence.lng}
            areaFence={shop.areaFence}
            onPick={pick=>{
              void shop.setOrResizeAreaFence({
                action:"set",
                label:pick.address||shop.areaFence?.label||"Pinned Area",
                lat:pick.lat,
                lng:pick.lng,
                radius_km:shop.areaFence?.radius_km||2.5,
                mode:shop.areaFence?.mode||"area_fence",
              });
            }}
          />
        </div>}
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
      <div className="decisionTools">
        <SquadFeast shop={shop}/>
        <BeatLastButton shop={shop} onResult={setBeatLast}/>
        <TasteDNA shop={shop} compact/>
        <button type="button" className={"corridorToggleBtn"+(showCorridor?" active":"")} aria-expanded={showCorridor}
          onClick={()=>setShowCorridor(x=>!x)}>
          <Route size={15}/> On My Way
        </button>
      </div>
      {showCorridor&&<CorridorPanel shop={shop} compact initialResult={corridorResult}
        onInspectRestaurant={rid=>{
          setShowCorridor(false);
          void shop.selectOutlet(rid).then(()=>send("message","Show eligible menu for selected outlet","text"));
        }}/>}
      <div className="chatLog" aria-live="polite">{messages.map((m,i)=><motion.p key={i}
        className={m.role==="user"?"chatUser":"chatBot"}
        initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={{duration:0.18}}
        ref={i===messages.length-1?lastReply:null}><b>{m.role==="user"?"You":"Genie"} · </b>{m.content}</motion.p>)}</div>
      {branchDisambig&&<article className="branchDisambigCard" role="region" aria-label="Multi-branch outlet disambiguation">
        <div className="branchDisambigHead">
          <div>
            <b><Store size={15}/> Which {branchDisambig.brand_root} outlet?</b>
            <small>{branchDisambig.outlets.length} matching outlets in {activeCity}</small>
          </div>
          {branchDisambig.deadline_min!==null&&<span className={"mlGuardBadge"+(branchDisambig.all_miss_deadline?" warnChip":"")}>
            <Clock3 size={12}/> {branchDisambig.all_miss_deadline?`All miss by +${branchDisambig.shortfall_min}m`:`Target ≤ ${branchDisambig.deadline_min}m`}
          </span>}
        </div>
        <div className="branchOutletList">
          {branchDisambig.outlets.map(o=><div key={o.restaurant_id} className={"outletCard"+(o.badges.includes("Deadline Pick")?" deadlinePickCard":"")}>
            <div className="outletCardTop">
              <div>
                <strong>{o.name}</strong>
                <small>{o.locality_label} · {o.distance_km} km away · ~{o.eta_min} min · ★ {o.rating.toFixed(1)} · {o.eligible_dish_count} eligible</small>
              </div>
              <div className="outletBadges">
                {o.badges.map(b=><span key={b} className={"outletBadge"+(b==="Deadline Pick"?" deadlineBadge":"")}>{b}</span>)}
              </div>
            </div>
            {o.recommended_reason&&<p className="outletReason">{o.recommended_reason}</p>}
            <div className="outletCardActions">
              <button type="button" className="solid" disabled={shop.busy} onClick={()=>{
                const chosenName=o.name;
                setBranchDisambig(null);
                void shop.selectOutlet(o.restaurant_id).then(()=>send("message",`Order from ${chosenName}`,"text"));
              }}>Use this outlet</button>
            </div>
          </div>)}
        </div>
      </article>}
      {wrongLocality&&<article className="wrongLocalityCard" role="region" aria-label="Wrong locality guard">
        <div className="branchDisambigHead">
          <b><AlertTriangle size={15}/> {wrongLocality.shop_exists?`${wrongLocality.shop_name} is in ${wrongLocality.actual_locality}`:`"${wrongLocality.shop_query}" not found in ${wrongLocality.requested_locality}`}</b>
          <span className="mlGuardBadge">Requested: {wrongLocality.requested_locality}</span>
        </div>
        {wrongLocality.shop_exists&&wrongLocality.distance_km!==null&&<p className="wrongLocalityMeta">
          <Navigation size={13}/> {wrongLocality.distance_km} km from {wrongLocality.requested_locality} · ~{wrongLocality.eta_min} min delivery
        </p>}
        <div className="wrongLocalityActions">
          {wrongLocality.actions.map(act=><button key={act.id} type="button"
            className={act.id==="see_locality_spots"?"solid":""}
            disabled={shop.busy}
            onClick={()=>{
              if(act.id==="order_actual"&&act.restaurant_id){
                const targetName=wrongLocality.shop_name||wrongLocality.shop_query;
                setWrongLocality(null);
                void shop.selectOutlet(act.restaurant_id).then(()=>send("message",`Order from ${targetName}`,"text"));
              }else if(act.id==="see_locality_spots"&&act.lat!==undefined&&act.lng!==undefined){
                const locLabel=act.locality||wrongLocality.requested_locality;
                setWrongLocality(null);
                void shop.setOrResizeAreaFence({
                  action:"set",label:locLabel,lat:act.lat,lng:act.lng,radius_km:act.radius_km||2.5,mode:"area_fence",
                }).then(()=>{
                  setNotice(`Area-Fence active: eligible spots inside ${locLabel}.`);
                });
              }
            }}>{act.label}</button>)}
        </div>
        {wrongLocality.alternatives_in_locality.length>0&&<div className="wrongLocalityAlts">
          <small>Eligible spots inside {wrongLocality.requested_locality}:</small>
          <div className="wrongLocalityAltGrid">
            {wrongLocality.alternatives_in_locality.map(alt=><button key={alt.restaurant_id} type="button" className="chipBtn"
              onClick={()=>{
                setWrongLocality(null);
                void shop.selectOutlet(alt.restaurant_id).then(()=>send("message",`Show dishes from ${alt.name}`,"text"));
              }}>
              <Store size={12}/> {alt.name} · {alt.distance_km} km · ~{alt.eta_min}m · ★{alt.rating.toFixed(1)}
            </button>)}
          </div>
        </div>}
      </article>}
      {beatLast&&<BeatLastCard shop={shop} data={beatLast} onClose={()=>setBeatLast(null)}/>}
      {meal&&<MealChoices key={meal.draft_id} meal={meal} shop={shop}/>}
      <Tradeoffs cards={cards} shop={shop}/>
      {!review&&<Scorecard data={audit}/>}
      {enabled===false&&<p role="status">Local filter mode active — Genie updates targets &amp; checks verified catalogue matches; connect a model key for open-ended chat.</p>}
      <form className="chatDock" onSubmit={e=>{e.preventDefault();if(enabled!==undefined)send("message")}}>
        {voiceConfirm&&<div className="voiceRescueStrip" role="region" aria-label="Voice disambiguation rescue">
          <div className="voiceRescueHead">
            <b><Mic size={14}/> Voice heard “{voiceConfirm.raw_heard}” · Did you mean?</b>
            <small>Try {Math.min(voiceConfirm.retry_count,2)}/2</small>
          </div>
          <div className="voiceRescueChips">
            {voiceConfirm.candidates.map((cand,idx)=><button key={`${cand.kind}:${cand.canonical}:${idx}`} type="button"
              className={idx===0?"chipBtn solid":"chipBtn"}
              onClick={()=>{
                const raw=voiceConfirm.raw_heard;
                const esc=raw.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
                const re=new RegExp(`\\b${esc}\\b`,"i");
                const base=lastVoiceQuery||raw;
                const nextQuery=re.test(base)?base.replace(re,cand.canonical):`${cand.canonical}`;
                setVoiceConfirm(null);
                setVoicePickMap(false);
                send("message",nextQuery,"text");
              }}>
              {idx===0?`Yes, use ${cand.canonical}`:cand.canonical} ({Math.round(cand.score*100)}%)
            </button>)}
            {voiceConfirm.actions.includes("pick_map")&&<button type="button" className="chipBtn" aria-pressed={voicePickMap}
              onClick={()=>setVoicePickMap(x=>!x)}>
              <MapPin size={12}/> Pick on Map
            </button>}
            <button type="button" className="chipBtn" onClick={()=>{
              setVoiceConfirm(null);
              setVoicePickMap(false);
              voice.stopListening();
              askInputRef.current?.focus();
            }}>Type instead</button>
          </div>
          {voiceConfirm.suggest_typing&&<p className="voiceRetryHint" role="status">
            Voice stayed ambiguous after 2 tries — tap a match above or type directly below. (Awaaz clear nahi aayi — neeche type karein.)
          </p>}
          {voicePickMap&&<div className="voiceMapBox">
            <MapLocationPicker
              compact
              hideSearch
              city={activeCity}
              address={shop.account?.profile.address||""}
              lat={shop.areaFence?.lat??shop.account?.profile.lat??12.9716}
              lng={shop.areaFence?.lng??shop.account?.profile.lng??77.5946}
              onPick={pick=>{
                if(!pick.serviceable)return;
                setVoicePickMap(false);
                setVoiceConfirm(null);
                void shop.setOrResizeAreaFence({
                  action:"set",label:pick.address||"Map Pin",lat:pick.lat,lng:pick.lng,radius_km:2.5,mode:"area_fence",
                }).then(()=>setNotice("Map pin applied as Area-Fence (2.5 km)."));
              }}
            />
          </div>}
        </div>}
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
        <label>Ask Genie<input ref={askInputRef} value={draft} onChange={e=>{setDraft(e.target.value);voice.syncTranscriptCheck(e.target.value)}} maxLength={1000} placeholder="What would you like to eat?"/></label>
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
    {chat&&workflow&&<article className="profileCard workflowCard" aria-label="Pending workflow">
      {workflow.kind==="allergen_removal_confirm"?<>
        <strong>Remove {workflow.draft_payload.remove?.join(", ")} from permanent exclusions?</strong>
        <p>These stay excluded until you confirm.</p>
        <button disabled={shop.busy} onClick={()=>send("message","Confirm Allergy Removal","text","remove_allergy")}>Confirm Allergy Removal</button>
      </>:<>
        <strong>{workflow.kind==="recipients"?workflow.collected_items.length+" of "+(workflow.expected_count??workflow.collected_items.length)+" recipients ready":"Review details"}</strong>
        <p>{workflow.collected_items.map(r=>r.nickname||r.recipient_name).join(" · ")}</p>
        {!!workflow.missing_fields.length&&<p>Check {workflow.missing_fields.join(", ")}</p>}
        {workflow.repair_notes.map((r,i)=><p key={i}>{r.from} → {r.to}</p>)}
        {workflow.kind==="recipients"&&<div className="pair">
          {!!workflow.collected_items.length&&<>
            <label>Nickname for {workflow.collected_items.at(-1)?.recipient_name}<input maxLength={60} value={draftNickname} onChange={e=>setDraftNickname(e.target.value)}/></label>
            <button disabled={shop.busy||!draftNickname.trim()} onClick={()=>send("message","Save Nickname","text","nickname")}>Save Nickname</button>
          </>}
          {workflow.repair_notes.length>0?<button disabled={shop.busy} onClick={()=>send("message","Confirm Auto-Fix","text","repair")}>Confirm Auto-Fix</button>:
            !!workflow.collected_items.length&&<button className="solid" disabled={shop.busy} onClick={()=>send("message","Save recipients","text","save")}>Proceed with {workflow.collected_items.length} {workflow.collected_items.length===1?"Friend":"Friends"}</button>}
          <button disabled={shop.busy} onClick={()=>send("message","Add Remaining","text","remaining")}>Add Remaining</button>
          <button disabled={shop.busy} onClick={()=>send("message","Undo","text","undo")}>Undo</button>
        </div>}
      </>}
      <button disabled={shop.busy} onClick={()=>send("message","Cancel Workflow","text","cancel")}>Cancel Workflow</button>
    </article>}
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
