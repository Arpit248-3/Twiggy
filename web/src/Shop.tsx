import {TasteDNA} from "./Decisions";
import {Checkout,Live,Usual} from "./Checkout";
import {AgentOpsDrawer} from "./AgentOpsDrawer";
import {BeatLastButton,BeatLastCard,type BeatLastOrderResult} from "./BeatLastCard";
import {EtaBandBadge,type EtaBand} from "./EtaBadge";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Activity, ShoppingBag, UserRound, X, Lock, Unlock, MapPin, ShieldAlert, ShieldCheck, Leaf, ArrowRightLeft, Users, Trash2, Sparkles, SlidersHorizontal } from "lucide-react";
import type { Dish, Menu } from "./main";
import type { Theme } from "./themes";
import { ThemedSelect } from "./ThemedSelect";
import { AnimatedScooter } from "./ThemeAccents";
import { FoodImage } from "./Kitchen";
import { MapLocationPicker } from "./MapLocationPicker";
import type { VoiceActionHandlers, Panel } from "./voiceActions";
import "./shop.css";

export type Options = {cuisines?:string[],cities:string[],diets:string[],allergens:string[],city_pins?:Record<string,[number,number]>};
export type DislikeItem = {term:string,enabled:boolean,paused?:boolean};
export type Recipient = {
  id?:string,mode?:"self"|"saved"|"one_time",recipient_id?:string|null,
  label:string,recipient_name:string,city:string,address:string,lat:number,lng:number,nickname?:string|null,landmark_hint?:string|null,
  diet?:string|null,allergens?:string[],custom_allergens?:string[],override_preferences?:boolean
};
export type Profile = {city:string,diet:string,allergens:string[],custom_allergens?:string[],budget:number,address:string,lat:number,lng:number};
export type AreaFence = {
  label:string,lat:number,lng:number,radius_km:number,mode:"area_fence"|"landmark",city:string,source?:string
};
export type SavedSpot = {
  id:string,user_id?:string,nickname:string,nickname_norm?:string,city:string,address:string,lat:number,lng:number,created_at?:string
};
export type SelectedOutlet = {
  restaurant_id:string,name:string,city?:string,cuisine?:string,rating?:number,lat?:number,lng?:number
};
export type OutletChoice = {
  restaurant_id:string,name:string,cuisine:string,locality_label:string,distance_km:number,travel_min:number,
  min_prep_min:number|null,eta_min:number,rating:number,eligible_dish_count:number,badges:string[],
  fits_deadline:boolean,deadline_shortfall_min:number,recommended_reason:string|null
};
export type BranchDisambiguation = {
  brand_query:string,brand_root:string,deadline_min:number|null,all_miss_deadline:boolean,
  shortfall_min:number|null,outlets:OutletChoice[]
};
export type WrongLocalityGuard = {
  shop_exists:boolean,shop_query:string,restaurant_id:string|null,shop_name:string|null,
  actual_locality:string|null,requested_locality:string,distance_km:number|null,eta_min:number|null,
  alternatives_in_locality:{restaurant_id:string,name:string,cuisine:string,rating:number,distance_km:number,eta_min:number,eligible_dish_count:number,top_dish:{id:string,name:string,price:number}}[],
  actions:{id:string,label:string,restaurant_id?:string,locality?:string,lat?:number,lng?:number,radius_km?:number}[]
};
export type VoiceConfirmation = {
  raw_heard:string,
  candidates:{label:string,canonical:string,kind:string,score:number,lat?:number,lng?:number,restaurant_id?:string}[],
  actions:string[],retry_count:number,suggest_typing:boolean
};
export type CorridorStop = {
  restaurant_id:string,name:string,cuisine:string,rating:number,lat:number,lng:number,locality_label:string,
  detour_km:number,route_progress_pct:number,eta_min:number,eligible_dish_count:number,
  top_dishes:{id:string,name:string,price:number,eta_min:number,rating:number,veg_type:string,spice_level:number}[]
};
export type CorridorSearchResult = {
  city:string,start:{lat:number,lng:number,label:string},end:{lat:number,lng:number,label:string},
  corridor_width_km:number,route_polyline:[number,number][],matches:number,restaurant_count:number,
  restaurants:CorridorStop[]
};
export type PromptRequest = {id:number,text:string,source?:"voice"|"text"};
// Shared with the voice agent (VoiceOrb.tsx): what Genie's chat is doing right now.
export type GenieVoice = {speaking:boolean,mic:boolean,review:"quote"|"second"|"swap"|null};
// Account-form fields the voice agent may fill from speech. There is deliberately no password.
export type AuthPrefill = {email?:string,address?:string,city?:string,lat?:number,lng?:number,serviceable?:boolean};
type Account = {email:string,profile:Profile,dietary_dislikes?:DislikeItem[],active_recipient?:Recipient|null};
type Line = Dish & {quantity:number,locked:boolean};
export type Cart = {diet:string, allergens:string[], custom_allergens?:string[], dislikes?:DislikeItem[], active_dislikes?:string[], unverified_custom_allergens?:string[], restriction_details?:string[],
    recipient_name?:string|null, recipient_label?:string|null, delivery_city?:string|null,
    version:number, code:string,message:string,lines:Line[],total:number,over_by?:number,
    eta_min:number, eta_band?:EtaBand|null, travel_min:number, restaurant_id:string,city:string,budget:number,limits:Record<string,unknown>};
export async function api<T>(path:string,body?:unknown,method?:"GET"|"POST"|"DELETE"):Promise<T>{
  const m=method||(body?"POST":"GET");
  const response = await fetch("/api/"+path,{method:m,
    headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  if (response.status===401 && path!=="login") throw Error("Session expired. Sign in again.");
  if (!response.ok){
    const payload=await response.json().catch(()=>({}));
    const det=payload?.detail;
    const msg=typeof det==="string"?det:(det?.message||"Please retry.");
    const err:Error&{status?:number,code?:string}=new Error(msg);
    err.status=response.status;
    if(typeof det==="object" && det?.code)err.code=det.code;
    throw err;
  }
  return response.json();
}
export const tool = <T,>(name:string,body:unknown={})=>api<T>("tools/"+name,body);

export function useShop(){
  const [account,setAccount]=useState<Account|null>();
  const [cart,setCart]=useState<Cart>();
  const [dislikes,setDislikes]=useState<DislikeItem[]>([]);
  const [recipients,setRecipients]=useState<Recipient[]>([]);
  const [activeRecipient,setActiveRecipient]=useState<Recipient|null>(null);
  const [spots,setSpots]=useState<SavedSpot[]>([]);
  const [distanceRef,setDistanceRef]=useState("current");
  const [revision,setRevision]=useState(0);
  const [areaFence,setAreaFence]=useState<AreaFence|null>(null);
  useEffect(()=>{
    if(!account || (distanceRef!=="current" && !recipients.some(r=>"recipient:"+r.id===distanceRef)
      && !spots.some(s=>"spot:"+s.id===distanceRef)))setDistanceRef("current");
  },[account,recipients,spots,distanceRef]);
  const [selectedOutlet,setSelectedOutlet]=useState<SelectedOutlet|null>(null);
  const [pendingSelfConfirm,setPendingSelfConfirm]=useState(false);
  const [panel,setPanel]=useState("");
  const [voiceFocusSeq,setVoiceFocusSeq]=useState(0);
  function requestVoiceFocus(){setVoiceFocusSeq(s=>s+1)}
  // Voice agent <-> Genie chat signals. Counters ("seq") are one-shot requests the chat reacts to.
  const [genieVoice,setGenieVoice]=useState<GenieVoice>({speaking:false,mic:false,review:null});
  const [voiceMuted,setVoiceMuted]=useState(false);
  const [voiceInterruptSeq,setVoiceInterruptSeq]=useState(0);
  function interruptGenie(){setVoiceInterruptSeq(s=>s+1)}
  const [voiceDecision,setVoiceDecision]=useState<{seq:number,kind:"approve"|"decline"}>({seq:0,kind:"decline"});
  function voiceDecide(kind:"approve"|"decline"){setVoiceDecision(d=>({seq:d.seq+1,kind}))}
  const [authPrefill,setAuthPrefill]=useState<AuthPrefill&{seq:number}>({seq:0});
  function prefillAuth(fields:AuthPrefill){setAuthPrefill(p=>({...fields,seq:p.seq+1}))}
  const [pendingPrompt,setPendingPrompt]=useState<PromptRequest|null>(null);
  const promptSeq=useRef(0);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const queue=useRef<Promise<void>>(Promise.resolve());
  function run(fn:()=>Promise<void>,{silent=false}:{silent?:boolean}={}){
    const next=queue.current.catch(()=>{}).then(async()=>{
      if(!silent){setBusy(true);setError("")}
      try{await fn()}catch(e){
        const msg=e instanceof Error?e.message:"Check your connection and refresh.";
        if(msg.startsWith("Session expired")){setAccount(null);setCart(undefined);setActiveRecipient(null);setSpots([]);setAreaFence(null);setSelectedOutlet(null);setDislikes([]);setRecipients([]);setPanel("Sign in")}
        setError(msg);
      }finally{if(!silent)setBusy(false)}
    });
    queue.current=next;
    return next;
  }
  async function refresh(){
    const latest=await tool<Cart>("view_cart");
    setCart(latest);
    if(latest.dislikes)setDislikes(latest.dislikes);
    return latest;
  }
  async function hydrateAccount(user:Account){
    setAccount(user);
    if(user.dietary_dislikes)setDislikes(user.dietary_dislikes);
    const [rec,sp,gen]=await Promise.all([
      api<{recipients:Recipient[],active_recipient:Recipient|null}>("recipients"),
      api<{spots:SavedSpot[]}>("spots"),
      api<{active_area_fence?:AreaFence|null,selected_outlet?:SelectedOutlet|null}>("genie"),
    ]);
    setRecipients(rec.recipients||[]);
    setActiveRecipient(rec.active_recipient??user.active_recipient??null);
    setSpots(sp.spots||[]);
    setAreaFence(gen.active_area_fence??null);
    setSelectedOutlet(gen.selected_outlet??null);
  }
  async function sync(){
    const user=await api<Account>("profile");
    await hydrateAccount(user);
    await refresh();
  }
  useEffect(()=>{
    api<Account|null>("session")
      .then(async user=>{
        if(!user){setAccount(null);return}
        await hydrateAccount(user);
        void run(async()=>{await refresh()},{silent:true});
      })
      .catch(e=>{setAccount(null);if(!e.message.startsWith("Session expired"))setError("Profile unavailable. Reload to retry.")});
  },[]);
  useEffect(()=>{
    if(!account?.email)return;
    const focus=()=>void run(sync,{silent:true});
    window.addEventListener("focus",focus);
    return ()=>window.removeEventListener("focus",focus)
  },[account?.email]);
  function open(name:string){
    setError("");setPanel(name);
    if(account && name==="Cart")void run(sync,{silent:true})
  }
  function askGenie(text:string,source:"voice"|"text"="text"){
    setError("");
    setPendingPrompt({id:++promptSeq.current,text:text.trim(),source});
    setPanel(account?"Genie":"Sign in");
  }
  function clearPrompt(){
    setPendingPrompt(null);
  }
  function edit(args:Record<string,unknown>,add=false){
    void run(async()=>{
      const result=await tool<Cart>(add?"add_to_cart":"edit_cart",{...args,expected_version:cart?.version});
      setCart(result);
      if(result.code!=="OK")setError(result.message);
      await refresh();
    });
  }
  async function toggleDislike(term:string,enabled:boolean){
    await run(async()=>{
      const res=await api<{dietary_dislikes:DislikeItem[],cart:Cart}>("profile/dislikes/toggle",{term,enabled});
      setDislikes(res.dietary_dislikes);
      setCart(res.cart);
    });
  }
  async function deleteDislike(term:string){
    await run(async()=>{
      const res=await api<{dietary_dislikes:DislikeItem[],cart:Cart}>("profile/dislikes/delete",{term});
      setDislikes(res.dietary_dislikes);
      setCart(res.cart);
    });
  }
  async function decidePreference(term:string,action:"allergy"|"dislike"|"dismiss"){
    await run(async()=>{
      const res=await api<{profile:Profile,dietary_dislikes:DislikeItem[],cart:Cart}>("profile/preference-decision",{term,action});
      setAccount(prev=>prev?{...prev,profile:res.profile,dietary_dislikes:res.dietary_dislikes}:prev);
      setDislikes(res.dietary_dislikes);
      setCart(res.cart);
    });
  }
  async function switchRecipient(payload:{mode:"self"|"saved"|"one_time",recipient_id?:string,recipient?:Omit<Recipient,"id"|"mode"|"recipient_id">,clear_cross_city_cart?:boolean}){
    await run(async()=>{
      const res=await api<{active_recipient:Recipient|null,profile:Profile,cart:Cart}>("session/recipient",payload);
      setActiveRecipient(res.active_recipient);
      setPendingSelfConfirm(false);
      setAccount(prev=>prev?{...prev,profile:res.profile,active_recipient:res.active_recipient}:prev);
      setCart(res.cart);
      const rec=await api<{recipients:Recipient[],active_recipient:Recipient|null}>("recipients").catch(()=>({recipients:recipients,active_recipient:res.active_recipient}));
      setRecipients(rec.recipients||[]);
    });
  }
  async function backToSelf(forceClear=false){
    const hasCrossItems=Boolean(cart?.lines.length && activeRecipient && activeRecipient.city!==account?.profile.city);
    if(hasCrossItems && !forceClear){
      setPendingSelfConfirm(true);
      return;
    }
    await switchRecipient({mode:"self",clear_cross_city_cart:forceClear});
  }
  async function createRecipient(payload:Omit<Recipient,"id"|"mode"|"recipient_id">){
    await run(async()=>{
      const res=await api<{recipient:Recipient}>("recipients",payload);
      setRecipients(prev=>[res.recipient,...prev]);
    });
  }
  async function deleteRecipient(id:string){
    await run(async()=>{
      await api("recipients/"+encodeURIComponent(id),undefined,"DELETE");
      setRecipients(prev=>prev.filter(r=>r.id!==id));
      if(activeRecipient?.recipient_id===id)await sync();
    });
  }
  async function createSpot(payload:{nickname:string,address:string,lat:number,lng:number,city:string}){
    await run(async()=>{
      const res=await api<{spot:SavedSpot}>("spots",payload);
      setSpots(prev=>[res.spot,...prev]);
    });
  }
  async function deleteSpot(id:string){
    await run(async()=>{
      await api("spots/"+encodeURIComponent(id),undefined,"DELETE");
      setSpots(prev=>prev.filter(s=>s.id!==id));
    });
  }
  async function setOrResizeAreaFence(payload:{action:"set"|"resize"|"clear",query?:string,label?:string,lat?:number,lng?:number,radius_km?:number,mode?:"area_fence"|"landmark"}){
    let out:{active_area_fence:AreaFence|null,restaurant_count:number|null,suggested_radius_km:number|null,cart:Cart}|undefined;
    await run(async()=>{
      const res=await api<{active_area_fence:AreaFence|null,restaurant_count:number|null,suggested_radius_km:number|null,cart:Cart}>("session/area-fence",payload);
      setAreaFence(res.active_area_fence??null);
      setCart(res.cart);
      out=res;
    });
    return out;
  }
  async function selectOutlet(restaurantId:string){
    let out:{ok:boolean,selected_outlet:SelectedOutlet,cart:Cart}|undefined;
    await run(async()=>{
      const res=await api<{ok:boolean,selected_outlet:SelectedOutlet,cart:Cart}>("session/select-outlet",{restaurant_id:restaurantId});
      setSelectedOutlet(res.selected_outlet);
      setCart(res.cart);
      out=res;
    });
    return out;
  }
  return {
    distanceRef,setDistanceRef,revision,setRevision,
    account,setAccount,cart,setCart,dislikes,recipients,activeRecipient,spots,areaFence,setAreaFence,selectedOutlet,setSelectedOutlet,pendingSelfConfirm,setPendingSelfConfirm,
    panel,setPanel,voiceFocusSeq,requestVoiceFocus,pendingPrompt,askGenie,clearPrompt,error,busy,run,refresh,open,edit,sync,
    genieVoice,setGenieVoice,voiceMuted,setVoiceMuted,voiceInterruptSeq,interruptGenie,voiceDecision,voiceDecide,authPrefill,prefillAuth,
    toggleDislike,deleteDislike,decidePreference,switchRecipient,backToSelf,createRecipient,deleteRecipient,
    createSpot,deleteSpot,setOrResizeAreaFence,selectOutlet,
  };
}
export type Shop = ReturnType<typeof useShop>;

// Maps the server's ui_actions onto the shop's own setters, so a spoken "open my orders" moves the
// real UI. Screens without a drawer of their own (menu, maps) close the drawers and scroll the
// page; content Genie's chat already renders (corridor, outlets, confirmations) opens the Genie
// drawer that shows it. The password field is never filled by voice.
const PANEL_DRAWER: Record<Panel, string> = {
  explore: "", genie: "Genie", profile: "Profile", cart: "Cart", preview: "Cart",
  orders: "Orders", corridor: "Genie", squad: "Genie", ops: "Genie",
  map: "", city_map: "", auth: "Sign in",
};

export function voiceHandlers(shop: Shop): VoiceActionHandlers {
  const toDrawer = (panel: Panel) => {
    const name = PANEL_DRAWER[panel] ?? "Genie";
    if (name !== "") { shop.open(name); return; }
    shop.setPanel("");
    // The drawer is a modal dialog; scroll once it has closed.
    window.setTimeout(() => document.getElementById("explore")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  return {
    openPanel: (panel) => toDrawer(panel),
    closePanels: () => shop.setPanel(""),
    switchDistanceRef: (refType, refId) =>
      shop.setDistanceRef(refType === "current" || !refId ? "current" : refType + ":" + refId),
    triggerQuickDemo: () => shop.askGenie("Plan a quick demo order within my budget"),
    openCorridorResults: () => shop.open("Genie"),
    openBeatLastCard: () => shop.open("Genie"),
    openSquadSplit: () => shop.open("Genie"),
    runOpsProbe: () => shop.open("Genie"),
    selectOutletPrompt: () => shop.open("Genie"),
    promptVoiceConfirm: () => shop.open("Cart"),
    setAreaFenceView: () => shop.setPanel(""),
    prefillAuthField: () => shop.open("Sign in"),       // reveal the form; value never auto-typed
    activatePrivacyShield: () => shop.open("Sign in"),
    focusTextInput: () => { shop.open("Genie"); shop.requestVoiceFocus(); },
  };
}

export function RecipientBanner({shop}:{shop:Shop}){
  const r=shop.activeRecipient;
  if(!r)return null;
  return <div className="recipientBanner" role="status" data-testid="recipient-banner">
    <div className="recipientBannerMain">
      <Users size={15}/>
      <span>Ordering for: <b>{r.recipient_name}</b> ({r.label}) · <b>{r.city}</b></span>
    </div>
    {shop.pendingSelfConfirm?<div className="pair" style={{marginBlock:0}}>
      <small style={{margin:0}}>Clear {r.city} basket to return to {shop.account?.profile.city}?</small>
      <button type="button" className="solid" disabled={shop.busy} onClick={()=>void shop.backToSelf(true)}>Clear &amp; return</button>
      <button type="button" disabled={shop.busy} onClick={()=>shop.setPendingSelfConfirm(false)}>Stay</button>
    </div>:<button type="button" disabled={shop.busy} onClick={()=>void shop.backToSelf(false)}>Back to Self</button>}
  </div>;
}

export function Add({dish,shop}:{dish:Dish,shop:Shop}){
  const [n,setN]=useState(1);
  return <div className="shop">
    <div className="pair">
    <input className="qty" type="number" aria-label="Add quantity" min={1} max={99} value={n}
      onChange={e=>setN(Number(e.target.value))}/>
    <button className="solid" disabled={!shop.cart||shop.busy||!!dish.restrictions.length||!Number.isInteger(n)||n<1||n>99}
      onClick={()=>shop.edit({dish_id:dish.id,quantity:n},true)}>Add to cart</button>
    <button onClick={()=>shop.open("Cart")}>Cart · ₹{shop.cart?.total??"…"}</button></div>
    {shop.error&&<p role="alert">{shop.error}</p>}
  </div>
}

const DIET_CARDS:Record<string,{title:string,desc:string}>={
  veg:{title:"Vegetarian",desc:"Pure veg kitchens & dishes"},
  jain:{title:"Jain",desc:"Strict Jain, no onion/garlic"},
  eggetarian:{title:"Eggetarian",desc:"Veg plus egg dishes"},
  nonveg:{title:"All diets",desc:"Veg, egg & non-veg items"},
};

function AccountForm({shop,opts}:{shop:Shop,opts:Options}){
  const {panel,account,run,busy,setPanel,sync}=shop;
  const p=account?.profile;
  const cityPins=opts.city_pins||{};
  const initialCity=p?.city||opts.cities[0]||"Bengaluru";
  const initialPin=cityPins[initialCity];
  const [selectedCity,setSelectedCity]=useState(initialCity);
  const [selectedDiet,setSelectedDiet]=useState(p?.diet||opts.diets[0]||"veg");
  const [customTags,setCustomTags]=useState<string[]>(p?.custom_allergens||[]);
  const [customInput,setCustomInput]=useState("");
  const [addrVal,setAddrVal]=useState(p?.address||"");
  const [latVal,setLatVal]=useState(p?.lat!==undefined?String(p.lat):String(initialPin?.[0]??12.9716));
  const [lngVal,setLngVal]=useState(p?.lng!==undefined?String(p.lng):String(initialPin?.[1]??77.5946));
  const [pinServiceable,setPinServiceable]=useState(true);

  useEffect(()=>{
    if(p){
      setSelectedCity(p.city);
      setSelectedDiet(p.diet);
      setCustomTags(p.custom_allergens||[]);
      setAddrVal(p.address);
      setLatVal(String(p.lat));
      setLngVal(String(p.lng));
      setPinServiceable(true);
    }
  },[p?.city,p?.diet,p?.address,p?.lat,p?.lng,JSON.stringify(p?.custom_allergens||[])]);

  // Details the voice agent heard ("my email is ..., I live near ...") land in the form so the user
  // can see and correct them. The password input is never touched.
  const emailRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const f=shop.authPrefill;
    if(!f.seq||p)return;
    if(f.email&&emailRef.current)emailRef.current.value=f.email;
    if(f.address)setAddrVal(f.address);
    if(f.city&&opts.cities.includes(f.city))setSelectedCity(f.city);
    if(typeof f.lat==="number"&&typeof f.lng==="number"){
      setLatVal(String(f.lat));
      setLngVal(String(f.lng));
      setPinServiceable(f.serviceable!==false);
    }
  },[shop.authPrefill.seq]);

  function addCustomTag(){
    const cleaned=customInput.trim().toLowerCase().replace(/[^a-z0-9_ ]+/g," ").replace(/\s+/g," ").trim();
    if(!cleaned||!/[a-z]/.test(cleaned)||cleaned.length>40)return;
    if(!customTags.includes(cleaned))setCustomTags(prev=>[...prev,cleaned]);
    setCustomInput("");
  }

  function applyDemoPin(city:string){
    const coords=cityPins[city];
    if(!coords)return;
    setLatVal(String(coords[0]));
    setLngVal(String(coords[1]));
    setPinServiceable(true);
  }

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const login={email:data.get("email"),password:data.get("password")};
    const pendingTag=customInput.trim().toLowerCase().replace(/[^a-z0-9_ ]+/g," ").replace(/\s+/g," ").trim();
    const finalCustom=pendingTag&&/[a-z]/.test(pendingTag)&&pendingTag.length<=40&&!customTags.includes(pendingTag)
      ?[...customTags,pendingTag]:customTags;
    const profile={city:selectedCity,diet:selectedDiet,address:data.get("address"),
      lat:Number(data.get("lat")),lng:Number(data.get("lng")),budget:Number(data.get("budget")),
      allergens:data.getAll("exclude"),custom_allergens:finalCustom};
    await run(async()=>{
      if(p)await api("profile",profile);
      else if(panel==="Sign in")await api("login",login);
      else await api("signup",{...login,profile});
      await sync();setPanel(shop.pendingPrompt?"Genie":"");
    })
  }
  return <>
  <form onSubmit={submit}>
    {!p&&<div className="profileCard">
      <h3><UserRound size={16}/>Account access</h3>
      <label>Email<input ref={emailRef} required type="email" name="email" autoComplete="username"/></label>
      <label>Password · 10 or more characters<input required minLength={10} maxLength={128} name="password"
        type="password" autoComplete={panel==="Sign in"?"current-password":"new-password"}/></label>
    </div>}
    {panel!=="Sign in"&&<>
      <div className="profileCard">
        <h3><MapPin size={16}/>Delivery location</h3>
        <MapLocationPicker
          address={addrVal}
          city={selectedCity}
          lat={Number(latVal)}
          lng={Number(lngVal)}
          areaFence={shop.areaFence}
          spots={shop.spots}
          onSaveSpot={async(nickname)=>{
            await shop.createSpot({nickname,address:addrVal||nickname,lat:Number(latVal),lng:Number(lngVal),city:selectedCity});
          }}
          onApplySpot={(sp)=>{
            setAddrVal(sp.address||sp.nickname);
            setSelectedCity(sp.city);
            setLatVal(String(sp.lat));
            setLngVal(String(sp.lng));
            setPinServiceable(true);
          }}
          onDeleteSpot={(id)=>shop.deleteSpot(id)}
          onServiceableChange={setPinServiceable}
          onPick={pick=>{
            if(pick.address)setAddrVal(pick.address);
            if(pick.serviceable&&pick.city)setSelectedCity(pick.city);
            setLatVal(String(pick.lat));
            setLngVal(String(pick.lng));
            setPinServiceable(pick.serviceable);
          }}
        />
        <label>Delivery address<input required minLength={3} maxLength={240} name="address" value={addrVal} onChange={e=>setAddrVal(e.target.value)}/></label>
        <label>Delivery city
          <ThemedSelect label="Delivery city" value={selectedCity} onChange={c=>setSelectedCity(c)}
            options={opts.cities.map(x=>({value:x,label:x,icon:<MapPin size={14}/>}))}/>
        </label>
        <div className="pair">
          <label>Latitude<input type="number" name="lat" step="any" required min={-90} max={90} value={latVal} onChange={e=>{setLatVal(e.target.value);setPinServiceable(true)}}/></label>
          <label>Longitude<input type="number" name="lng" step="any" required min={-180} max={180} value={lngVal} onChange={e=>{setLngVal(e.target.value);setPinServiceable(true)}}/></label>
        </div>
        {cityPins[selectedCity]&&<div className="pair">
          <button type="button" onClick={()=>applyDemoPin(selectedCity)}>Use {selectedCity} demo pin</button>
          <small>ETA uses your map pin coordinates cleanly.</small>
        </div>}
      </div>

      <div className="profileCard">
        <h3><Leaf size={16}/>Dietary preference &amp; limit</h3>
        <div className="dietCardGrid" role="radiogroup" aria-label="Saved diet">
          {opts.diets.map(d=>{
            const info=DIET_CARDS[d]||{title:d,desc:"Dietary preference"};
            return <button type="button" key={d} role="radio" aria-checked={selectedDiet===d}
              className="dietCardBtn" onClick={()=>setSelectedDiet(d)}>
              <b>{info.title}</b>
              <small>{info.desc}</small>
            </button>;
          })}
        </div>
        <label style={{marginTop:"12px"}}>Basket limit ₹<input type="number" name="budget" required min={0} defaultValue={p?.budget??500}/></label>
      </div>

      <div className="profileCard">
        <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
          <h3 style={{margin:0}}><ShieldCheck size={16}/>Permanent allergies &amp; exclusions</h3>
          <span className="mlGuardBadge"><Sparkles size={12}/>ML + Semantic Guard</span>
        </div>
        <fieldset style={{margin:"6px 0 10px"}}><legend>Verified catalogue allergens</legend>{opts.allergens.map(x=><label key={x}>
          <input type="checkbox" name="exclude" value={x} defaultChecked={p?.allergens.includes(x)}/>{x.replaceAll("_"," ")}</label>)}</fieldset>
        <label>Add custom permanent allergy
          <div className="customTagRow">
            <input aria-label="Add custom allergen" value={customInput} onChange={e=>setCustomInput(e.target.value)}
              maxLength={40} placeholder="e.g. sesame, mustard, mushroom, tamarind"
              onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addCustomTag()}}}/>
            <button type="button" onClick={addCustomTag}>Add exclusion</button>
          </div>
        </label>
        {customTags.length>0&&<div className="customChipList" aria-label="Active custom exclusions">
          {customTags.map(tag=><span className="customTagChip" key={tag}>
            {tag}
            <button type="button" className="customTagRemove" aria-label={"Remove custom exclusion "+tag}
              onClick={()=>setCustomTags(prev=>prev.filter(x=>x!==tag))}><X size={13}/></button>
          </span>)}
        </div>}
        <small>Permanent allergies always block verified labels + 3-layer ML/vector/LLM culinary derivatives. Unlisted terms also check dish &amp; kitchen names (cross-contact unverified).</small>
      </div>
    </>}
    {p?null:shop.pendingPrompt&&<p role="status">Sign in or create an account to send your prompt to Genie.</p>}
    <div className="pair"><button className="solid" disabled={busy||!pinServiceable}>{p?"Save profile":panel}</button>
    {p?<button type="button" onClick={()=>run(async()=>{await api("logout",{});location.reload()})}>Sign out</button>:
      <button type="button" onClick={()=>shop.open(panel==="Sign in"?"Create account":"Sign in")}>
        {panel==="Sign in"?"Create account":"Sign in"}</button>}</div>
  </form>
  {p&&<TasteDNA shop={shop}/>}
  {p&&<ProfilePreferencesAndRecipients shop={shop} opts={opts}/>}
  </>
}

function ProfilePreferencesAndRecipients({shop,opts}:{shop:Shop,opts:Options}){
  const cityPins=opts.city_pins||{};
  const [dislikeInput,setDislikeInput]=useState("");
  const [addingRecip,setAddingRecip]=useState(false);
  const [rName,setRName]=useState("");
  const [nickname,setNickname]=useState("");
  const [landmark,setLandmark]=useState("");
  const [rLabel,setRLabel]=useState("Friend");
  const defaultRCity=opts.cities[0]||"Bengaluru";
  const [rCity,setRCity]=useState(defaultRCity);
  const [rAddr,setRAddr]=useState("");
  const [rLat,setRLat]=useState(String(cityPins[defaultRCity]?.[0]??12.9716));
  const [rLng,setRLng]=useState(String(cityPins[defaultRCity]?.[1]??77.5946));
  const [rServiceable,setRServiceable]=useState(true);
  const [rDiet,setRDiet]=useState("");
  const [rAllergens,setRAllergens]=useState<string[]>([]);

  function addDislike(e:FormEvent){
    e.preventDefault();
    const cleaned=dislikeInput.trim().toLowerCase().replace(/[^a-z0-9_ ]+/g," ").replace(/\s+/g," ").trim();
    if(!cleaned||!/[a-z]/.test(cleaned))return;
    setDislikeInput("");
    void shop.toggleDislike(cleaned,true);
  }

  function saveRecipient(e:FormEvent){
    e.preventDefault();
    void shop.createRecipient({
      recipient_name:rName.trim(),nickname:nickname.trim()||null,landmark_hint:landmark.trim()||null,
      label:rLabel,
      city:rCity,
      address:rAddr.trim(),
      lat:Number(rLat),
      lng:Number(rLng),
      diet:rDiet||null,
      allergens:rAllergens,
      custom_allergens:[],
      override_preferences:Boolean(rDiet||rAllergens.length),
    }).then(()=>{
      setAddingRecip(false);setRName("");setRAddr("");setRAllergens([]);setRDiet("");setNickname("");setLandmark("");
    });
  }

  return <>
    <section className="profileCard" aria-label="Dietary dislikes">
      <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
        <h3 style={{margin:0}}><SlidersHorizontal size={16}/>Toggleable dietary dislikes</h3>
        <small style={{margin:0}}>Flip ON/OFF anytime</small>
      </div>
      <form className="customTagRow" onSubmit={addDislike}>
        <input aria-label="Add dietary dislike" value={dislikeInput} onChange={e=>setDislikeInput(e.target.value)}
          maxLength={40} placeholder="e.g. cilantro, olives, bitter gourd"/>
        <button type="submit" disabled={shop.busy}>Add dislike</button>
      </form>
      <div className="dislikeChipGrid">
        {shop.dislikes.length===0&&<small>No saved dislikes yet. Exclude an ingredient 4 times in chat or add one above.</small>}
        {shop.dislikes.map(d=><span key={d.term} className="dislikeChipWrap">
          <button type="button" className={"dislikeToggleBtn"+(d.enabled?" active":"")} aria-pressed={d.enabled}
            disabled={shop.busy} onClick={()=>void shop.toggleDislike(d.term,!d.enabled)}>
            <span>{d.term}</span>
            <small style={{margin:0}}>{d.enabled?"ON":"OFF"}</small>
          </button>
          <button type="button" className="customTagRemove" aria-label={"Delete dislike "+d.term}
            disabled={shop.busy} onClick={()=>void shop.deleteDislike(d.term)}><X size={13}/></button>
        </span>)}
      </div>
    </section>

    <section className="profileCard" aria-label="Saved recipients">
      <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
        <h3 style={{margin:0}}><Users size={16}/>Saved Recipients (Friends &amp; Family)</h3>
        <button type="button" onClick={()=>setAddingRecip(x=>!x)}>{addingRecip?"Cancel":"Add recipient"}</button>
      </div>
      <RecipientBanner shop={shop}/>
      {addingRecip&&<form onSubmit={saveRecipient} className="recipientForm">
        <div className="pair">
          <label>Recipient name<input required value={rName} onChange={e=>setRName(e.target.value)} maxLength={80} placeholder="e.g. Priya"/></label>
          <label>Nickname<input value={nickname} onChange={e=>setNickname(e.target.value)} maxLength={60}/></label>
          <label>Nearby landmark<input value={landmark} onChange={e=>setLandmark(e.target.value)} maxLength={120}/></label>
          <label>Relationship
            <ThemedSelect label="Relationship" value={rLabel} onChange={setRLabel}
              options={["Friend","Family","Colleague","Partner","Other"].map(x=>({value:x,label:x}))}/>
          </label>
        </div>
        <div className="pair">
          <label>Recipient city
            <ThemedSelect label="Recipient city" value={rCity} onChange={c=>{
              setRCity(c);
              const pin=cityPins[c];
              if(pin){setRLat(String(pin[0]));setRLng(String(pin[1]));setRServiceable(true)}
            }} options={opts.cities.map(c=>({value:c,label:c,icon:<MapPin size={13}/>}))}/>
          </label>
          <label>Optional diet
            <ThemedSelect label="Optional recipient diet" value={rDiet} onChange={setRDiet}
              options={[{value:"",label:"Use my diet"},...opts.diets.map(d=>({value:d,label:d}))]}/>
          </label>
        </div>
        <MapLocationPicker
          compact
          address={rAddr}
          city={rCity}
          lat={Number(rLat)}
          lng={Number(rLng)}
          onServiceableChange={setRServiceable}
          onPick={pick=>{
            if(pick.address)setRAddr(pick.address);
            if(pick.serviceable&&pick.city)setRCity(pick.city);
            setRLat(String(pick.lat));
            setRLng(String(pick.lng));
            setRServiceable(pick.serviceable);
          }}
        />
        <label>Delivery address<input required minLength={3} maxLength={240} value={rAddr} onChange={e=>setRAddr(e.target.value)} placeholder="Street / landmark"/></label>
        <div className="pair">
          <label>Lat<input type="number" step="any" required value={rLat} onChange={e=>{setRLat(e.target.value);setRServiceable(true)}}/></label>
          <label>Lng<input type="number" step="any" required value={rLng} onChange={e=>{setRLng(e.target.value);setRServiceable(true)}}/></label>
        </div>
        <fieldset><legend>Recipient allergens</legend>{opts.allergens.map(a=><label key={a}>
          <input type="checkbox" checked={rAllergens.includes(a)} onChange={e=>setRAllergens(prev=>e.target.checked?[...prev,a]:prev.filter(x=>x!==a))}/>
          {a.replaceAll("_"," ")}</label>)}</fieldset>
        <button className="solid" disabled={shop.busy||!rServiceable}>Save recipient</button>
      </form>}
      <div className="recipientList">
        {shop.recipients.length===0&&<small>Save addresses in other cities to switch delivery without overwriting your Home profile.</small>}
        {shop.recipients.map(r=>{
          const isCurrent=shop.activeRecipient?.recipient_id===r.id;
          return <div key={r.id} className="recipientRow">
            <div>
              <b>{r.recipient_name} · {r.label}</b>
              <small>{r.city} · {r.diet||"Inherited diet"}{r.allergens?.length?` · No ${r.allergens.join(", ")}`:""}</small>
            </div>
            <div className="pair" style={{marginBlock:0}}>
              <button type="button" className={isCurrent?"":"solid"} disabled={shop.busy||isCurrent}
                onClick={()=>void shop.switchRecipient({mode:"saved",recipient_id:r.id,clear_cross_city_cart:true})}>
                {isCurrent?"Active":"Order for "+r.recipient_name}</button>
              <button type="button" aria-label={"Delete recipient "+r.recipient_name} disabled={shop.busy}
                onClick={()=>r.id&&void shop.deleteRecipient(r.id)}><Trash2 size={14}/></button>
            </div>
          </div>;
        })}
      </div>
    </section>
  </>;
}

function Basket({shop,theme="ember"}:{shop:Shop,theme?:Theme}){
  const {cart,edit,busy,open,setPanel}=shop;
  const [menu,setMenu]=useState<Menu>();
  useEffect(()=>{
    if(cart?.restaurant_id)api<Menu>("menu/"+cart.restaurant_id).then(setMenu).catch(()=>setMenu(undefined))
  },[cart?.restaurant_id,cart?.version]);
  if(!cart)return <button onClick={()=>open("Cart")}>Refresh basket</button>;
  if(!cart.lines.length)return <div className="emptyCartPanel">
    <AnimatedScooter/>
    <p>Your basket is empty. Open a kitchen to add a dish.</p>
    <div className="pair" style={{justifyContent:"center"}}>
      <button type="button" className="solid" onClick={()=>{setPanel("");document.getElementById("explore")?.scrollIntoView({behavior:"smooth"})}}>Explore kitchens</button>
      <button type="button" onClick={()=>open("Genie")}>Ask Genie for ideas</button>
    </div>
  </div>;
  const pct=Math.min(100,Math.round((cart.total*100)/Math.max(1,cart.budget)));
  const over=cart.total>cart.budget;
  const near=!over&&pct>=85;
  const unverified=cart.unverified_custom_allergens||[];
  return <>
    <RecipientBanner shop={shop}/>
    <div className="budgetMeterCard">
      <div className="pair" style={{marginBlock:0,justifyContent:"space-between"}}>
        <b>Budget usage · {pct}%</b>
        <small style={{margin:0}}>₹{cart.total} / ₹{cart.budget}</small>
      </div>
      <div className="budgetTrack" aria-hidden="true">
        <div className={"budgetFill"+(over?" over":near?" warn":"")} style={{width:pct+"%"}}/>
      </div>
      {over&&<small>Over basket limit by ₹{cart.over_by}. Adjust items or cap.</small>}
    </div>
    {unverified.length>0&&<div className="unverifiedBanner" role="status">
      <ShieldAlert size={16}/>
      <span>Unlisted custom exclusions ({unverified.join(", ")}): checked against dish &amp; kitchen names only; kitchen cross-contact is unverified.</span>
    </div>}
    {cart.lines.map(line=>{
      const action=(act:string,fields={})=>edit({action:act,dish_id:line.id,...fields});
      const swapOpts=menu?.restaurant_id===cart.restaurant_id
        ?menu.dishes.filter(d=>!d.restrictions.length&&!cart.lines.some(l=>l.id===d.id)).map(d=>({
          value:d.id,label:`${d.name} · ${d.id} · ₹${d.price}`,icon:<ArrowRightLeft size={14}/>
        })):[];
      return <article key={line.id} className="cartLineCard">
        <div className="cartLineTop">
          <FoodImage small dish={line} className="cartThumb"/>
          <div className="cartLineMeta">
            <div className="pair" style={{marginBlock:0}}><b>{line.name} · {line.id}</b><strong>₹{line.price*line.quantity}</strong></div>
            <small>₹{line.price} each · {line.prep_minutes} min prep</small>
          </div>
        </div>
        {line.restrictions.length>0&&<p>{line.restrictions.join(", ")}</p>}
        <div className="pair">
          <button disabled={busy||line.quantity<=1} aria-label="Decrease quantity" onClick={()=>action("set",{quantity:line.quantity-1})}>−</button>
          <b>{line.quantity}</b>
          <button disabled={busy||line.quantity>=99} aria-label="Increase quantity" onClick={()=>action("set",{quantity:line.quantity+1})}>+</button>
          <button disabled={busy} aria-label={line.locked?"Unlock":"Lock"} onClick={()=>action(line.locked?"unlock":"lock")}>
            {line.locked?<Lock size={16}/>:<Unlock size={16}/>}</button>
          <button disabled={busy} onClick={()=>action("remove")}>Remove</button>
        </div>
        {!line.locked&&swapOpts.length>0&&<ThemedSelect label={"Replace "+line.name} value="" disabled={busy}
          placeholder="Swap with…" onChange={val=>action("swap",{replacement_id:val})} options={swapOpts}/>}
      </article>
    })}
    <h3>₹{cart.total} · {cart.eta_min} min estimated</h3>
    {cart.eta_band&&<div style={{marginBottom:"6px"}}><EtaBandBadge band={cart.eta_band}/></div>}
    <small>Includes {cart.travel_min} min travel to {cart.city} · ₹{cart.budget} limit</small>
    {cart.message&&<p role="alert">{cart.message}</p>}
    <Checkout shop={shop} theme={theme}/>
    <button disabled={busy} onClick={()=>edit({action:"clear"})}>Clear cart</button>
  </>
}

export function ShopBar({shop,opts,theme="ember"}:{shop:Shop,opts:Options,theme?:Theme}){
  const dialog=useRef<HTMLDialogElement>(null);
  const lastFocused=useRef<HTMLElement|null>(null);
  const [opsOpen,setOpsOpen]=useState(false);
  const [ordersBeat,setOrdersBeat]=useState<BeatLastOrderResult|null>(null);
  const {account,panel,open,setPanel,cart}=shop;
  useEffect(()=>{
    if(panel){
      if(!dialog.current?.open){
        const active=document.activeElement;
        if(active instanceof HTMLElement && active!==document.body)lastFocused.current=active;
        dialog.current?.showModal();
      }
    }else{
      if(dialog.current?.open)dialog.current.close();
      const prev=lastFocused.current;
      if(prev && document.contains(prev)){
        lastFocused.current=null;
        requestAnimationFrame(()=>prev.focus({preventScroll:true}));
      }
    }
  },[panel]);
  return <div className="shop">
    <div className="shopBarGroup">
      <div className="pair shopBar">
        <span>{account?(shop.activeRecipient?`For ${shop.activeRecipient.recipient_name} · ${shop.activeRecipient.city}`:"Saved preferences · "+account.profile.diet):"Guest browsing · Sign in to order"}</span>
        <button onClick={()=>open(account?"Profile":"Sign in")}><UserRound size={16}/>{account?"Profile":"Sign in"}</button>
        {account&&<><button onClick={()=>open("Genie")}>Genie</button><button onClick={()=>open("Orders")}>Orders</button></>}
        {account&&<button className="solid" onClick={()=>open("Cart")}><ShoppingBag size={16}/>Cart · ₹{cart?.total??"…"}</button>}
      </div>
      <button type="button" className="inspectGenieBtn" onClick={()=>setOpsOpen(true)}><Activity size={16}/>Inspect Genie</button>
    </div>
    <AgentOpsDrawer open={opsOpen} onClose={()=>setOpsOpen(false)} shop={shop}/>
    <RecipientBanner shop={shop}/>
    {!panel&&shop.error&&<p role="alert">{shop.error}</p>}
    {panel&&<dialog className="drawer" aria-label={panel} ref={dialog}
      onClose={()=>setPanel("")}
      onClick={e=>{
        if(e.target!==e.currentTarget)return;
        const r=e.currentTarget.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setPanel("");
      }}>
      <div className="pair drawerHead"><h2>{panel}</h2><button aria-label="Close panel" onClick={()=>setPanel("")}><X size={18}/></button><span className="voiceOrbSlot"/></div>
      {shop.error&&<p role="alert">{shop.error}</p>}
      {shop.busy&&<small role="status">Updating…</small>}
      {panel==="Orders"?<><div className="ordersBeatBar"><BeatLastButton shop={shop} onResult={setOrdersBeat}/></div><BeatLastCard shop={shop} data={ordersBeat} onClose={()=>setOrdersBeat(null)}/><Usual shop={shop}/><Live shop={shop} history/></>:panel==="Genie"?<Checkout chat shop={shop} opts={opts} theme={theme}/>:panel==="Cart"?<Basket shop={shop} theme={theme}/>:<AccountForm shop={shop} opts={opts}/>}
    </dialog>}
  </div>
}
