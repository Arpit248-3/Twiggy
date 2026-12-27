import {TasteDNA} from "./Decisions";
import {Checkout,Live,Usual} from "./Checkout";
import {AgentOpsDrawer} from "./lazyParts";
import {BeatLastButton,BeatLastCard,type BeatLastOrderResult} from "./BeatLastCard";
import {EtaBandBadge,type EtaBand} from "./EtaBadge";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {Activity,ShoppingBag,UserRound,X,Lock,Unlock,MapPin,ShieldAlert,ShieldCheck,Leaf,ArrowRightLeft,Users,Trash2,Sparkles,SlidersHorizontal,Maximize2,Minimize2} from "lucide-react";
import type { Dish, Menu } from "./main";
import type { Theme } from "./themes";
import { ThemedSelect } from "./ThemedSelect";
import { AnimatedScooter } from "./ThemeAccents";
import { FoodImage } from "./Kitchen";
import { MapLocationPicker } from "./lazyParts";
import type { VoiceActionHandlers, Panel } from "./voiceActions";
import { LANGS, setLang, tr, useT, type Lang } from "./i18n";
// Display-only helpers: panel names and the "Session expired" error stay English in state and logic.
type TFn=ReturnType<typeof useT>;
const panelLabel=(t:TFn,panel:string)=>t("panel."+panel.toLowerCase().replace(/ /g,"_"),panel);
const errorText=(t:TFn,msg:string)=>msg.startsWith("Session expired")?t("error.session_expired","Session expired. Sign in again."):msg;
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
// What Genie is waiting for, so a short spoken answer ("UPI", "yes", "the second one") is understood in context.
export type GenieAwaiting = "review"|"second"|"payment"|"question"|"confirm"|null;
export type GenieTalk = {awaiting:GenieAwaiting,lastReply:string};
// One visible step of a Genie turn (a real tool call or server stage), shown in chat and in voice mode.
export type GenieStep = {id:string,label:string,status:"running"|"done"|"error",detail?:string,tool?:string,ms?:number};
// Simulated payment choice shown on the order. No money moves anywhere in this app.
export type PaymentMode = "upi"|"card"|"cod"|"wallet";
export const PAYMENT_MODES:{id:PaymentMode,label:string}[]=[{id:"upi",label:"UPI"},{id:"card",label:"Card"},{id:"wallet",label:"Wallet"},{id:"cod",label:"Cash on delivery"}];
export type DrawerSize = "side"|"max";
// One-shot commands for the Genie chat (clear, repeat, new chat ...). `seq` changes on every command.
export type GenieCommand = {seq:number,cmd:string,arg?:string};
function storedDrawerSize():DrawerSize{try{return window.localStorage.getItem("twiggy.drawerSize")==="max"?"max":"side"}catch{return "side"}}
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
  const [genieTalk,setGenieTalk]=useState<GenieTalk>({awaiting:null,lastReply:""});
  const [genieSteps,setGenieSteps]=useState<GenieStep[]>([]);
  // People Genie has just saved (recipient ids). The Profile page writes these rows in one by one.
  const [freshPeople,setFreshPeopleState]=useState<string[]>([]);
  function setFreshPeople(ids:string[]){setFreshPeopleState([...new Set(ids.filter(id=>typeof id==="string"&&id))])}
  // The Profile page opens only after Genie's reply has been read out, so the 9 seconds count from
  // the moment the rows are on screen. Rows that are never shown are forgotten after two minutes.
  const freshOnScreen=panel==="Profile"&&recipients.some(r=>!!r.id&&freshPeople.includes(r.id));
  useEffect(()=>{
    if(!freshPeople.length)return;
    const timer=window.setTimeout(()=>setFreshPeopleState([]),freshOnScreen?9000:120000);
    return ()=>window.clearTimeout(timer);
  },[freshPeople,freshOnScreen]);
  const [paymentMode,setPaymentMode]=useState<PaymentMode|null>(null);
  const [drawerSize,setDrawerSizeState]=useState<DrawerSize>(storedDrawerSize);
  function setDrawerSize(size:DrawerSize){setDrawerSizeState(size);try{window.localStorage.setItem("twiggy.drawerSize",size)}catch{/* not remembered */}}
  const [genieCommand,setGenieCommand]=useState<GenieCommand>({seq:0,cmd:""});
  // Commands the voice agent (or any button) can send. Layout and language are handled here; the rest go to the chat.
  // The screens visited, newest last, so "go back" has somewhere to go (kept short on purpose).
  const panelTrail=useRef<string[]>([""]);
  useEffect(()=>{const trail=panelTrail.current;if(trail.at(-1)!==panel)panelTrail.current=[...trail.slice(-11),panel]},[panel]);
  function uiCommand(cmd:string,arg?:string){
    if(cmd==="maximize"){setDrawerSize("max");if(!panel)setPanel(account?"Genie":"Sign in");return}
    if(cmd==="minimize"){setPanel("");return}
    if(cmd==="restore"){setDrawerSize("side");return}
    if(cmd==="set_language"){if(arg&&LANGS.some(l=>l.code===arg))setLang(arg as Lang);return}
    if(cmd==="payment"){if(arg&&PAYMENT_MODES.some(m=>m.id===arg))setPaymentMode(arg as PaymentMode);return}
    // Pages Genie can open by request. Anything it cannot open here is passed on to whoever listens.
    const page:Record<string,string>={open_cart:"Cart",open_profile:"Profile",open_recipients:"Profile",open_orders:"Orders",track_order:"Orders"};
    if(page[cmd]){
      setError("");setPanel(account?page[cmd]:"Sign in");
      // Saved people sit low on the Profile page: bring them into view, so what Genie just saved is seen.
      if(cmd==="open_recipients"&&account)window.setTimeout(()=>document.querySelector(".recipientList")?.scrollIntoView({block:"center",behavior:"smooth"}),450);
      return
    }
    if(cmd==="open_explore"||cmd==="close_genie"){setPanel("");return}
    // "Take me to the chat" and "go back": the chat is a screen like any other, and back is the screen before this one.
    if(cmd==="open_chat"){setError("");setPanel(account?"Genie":"Sign in");return}
    if(cmd==="go_back"){const trail=panelTrail.current;trail.pop();setError("");setPanel(trail.pop()??"");return}
    setGenieCommand(c=>({seq:c.seq+1,cmd,arg}));
  }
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
        const msg=e instanceof Error?e.message:tr("error.check_connection","Check your connection and refresh.");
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
    await Promise.all([hydrateAccount(user), refresh()]);
  }
  useEffect(()=>{
    api<Account|null>("session")
      .then(async user=>{
        if(!user){setAccount(null);return}
        await Promise.all([hydrateAccount(user), run(async()=>{await refresh()},{silent:true})]);
      })
      .catch(e=>{setAccount(null);if(!e.message.startsWith("Session expired"))setError(tr("error.profile_unavailable","Profile unavailable. Reload to retry."))});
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
    genieTalk,setGenieTalk,genieSteps,setGenieSteps,freshPeople,setFreshPeople,paymentMode,setPaymentMode,drawerSize,setDrawerSize,genieCommand,uiCommand,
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
  const t=useT();
  const r=shop.activeRecipient;
  if(!r)return null;
  return <div className="recipientBanner" role="status" data-testid="recipient-banner">
    <div className="recipientBannerMain">
      <Users size={15}/>
      <span>{t("recip.ordering_for","Ordering for:")} <b>{r.recipient_name}</b> ({r.label}) · <b>{r.city}</b></span>
    </div>
    {shop.pendingSelfConfirm?<div className="pair" style={{marginBlock:0}}>
      <small style={{margin:0}}>{t("recip.clear_to_return","Clear {city} basket to return to {home}?",{city:r.city,home:shop.account?.profile.city??""})}</small>
      <button type="button" className="solid" disabled={shop.busy} onClick={()=>void shop.backToSelf(true)}>{t("recip.clear_return","Clear & return")}</button>
      <button type="button" disabled={shop.busy} onClick={()=>shop.setPendingSelfConfirm(false)}>{t("recip.stay","Stay")}</button>
    </div>:<button type="button" disabled={shop.busy} onClick={()=>void shop.backToSelf(false)}>{t("recip.back_to_self","Back to Self")}</button>}
  </div>;
}

export function Add({dish,shop}:{dish:Dish,shop:Shop}){
  const [n,setN]=useState(1);
  const t=useT();
  return <div className="shop">
    <div className="pair">
    <input className="qty" type="number" aria-label={t("cart.add_qty_aria","Add quantity")} min={1} max={99} value={n}
      onChange={e=>setN(Number(e.target.value))}/>
    <button className="solid" disabled={!shop.cart||shop.busy||!!dish.restrictions.length||!Number.isInteger(n)||n<1||n>99}
      onClick={()=>shop.edit({dish_id:dish.id,quantity:n},true)}>{t("cart.add","Add to cart")}</button>
    <button onClick={()=>shop.open("Cart")}>{t("cart.button","Cart · ₹{total}",{total:shop.cart?.total??"…"})}</button></div>
    {shop.error&&<p role="alert">{errorText(t,shop.error)}</p>}
  </div>
}

const DIET_CARDS:Record<string,{title:string,desc:string}>={
  veg:{title:"Vegetarian",desc:"Pure veg kitchens & dishes"},
  jain:{title:"Jain",desc:"Strict Jain, no onion/garlic"},
  eggetarian:{title:"Eggetarian",desc:"Veg plus egg dishes"},
  nonveg:{title:"All diets",desc:"Veg, egg & non-veg items"},
};

function AccountForm({shop,opts}:{shop:Shop,opts:Options}){
  const t=useT();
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
      // The session is committed. Keep cart hydration in the action queue while
      // the user returns to the menu, and wait for it before resuming a prompt.
      if(!p && !shop.pendingPrompt) setPanel("");
      await sync();
      if(p || shop.pendingPrompt) setPanel(shop.pendingPrompt?"Genie":"");
    })
  }
  return <>
  <form onSubmit={submit}>
    {!p&&<div className="profileCard">
      <h3><UserRound size={16}/>{t("auth.account_access","Account access")}</h3>
      <label>{t("auth.email","Email")}<input ref={emailRef} required type="email" name="email" autoComplete="username"/></label>
      <label>{t("auth.password","Password · 10 or more characters")}<input required minLength={10} maxLength={128} name="password"
        type="password" autoComplete={panel==="Sign in"?"current-password":"new-password"}/></label>
    </div>}
    {panel!=="Sign in"&&<>
      <div className="profileCard">
        <h3><MapPin size={16}/>{t("profile.delivery_location","Delivery location")}</h3>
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
        <label>{t("profile.delivery_address","Delivery address")}<input required minLength={3} maxLength={240} name="address" value={addrVal} onChange={e=>setAddrVal(e.target.value)}/></label>
        <label>{t("profile.delivery_city","Delivery city")}
          <ThemedSelect label={t("profile.delivery_city","Delivery city")} value={selectedCity} onChange={c=>setSelectedCity(c)}
            options={opts.cities.map(x=>({value:x,label:x,icon:<MapPin size={14}/>}))}/>
        </label>
        <div className="pair">
          <label>{t("profile.latitude","Latitude")}<input type="number" name="lat" step="any" required min={-90} max={90} value={latVal} onChange={e=>{setLatVal(e.target.value);setPinServiceable(true)}}/></label>
          <label>{t("profile.longitude","Longitude")}<input type="number" name="lng" step="any" required min={-180} max={180} value={lngVal} onChange={e=>{setLngVal(e.target.value);setPinServiceable(true)}}/></label>
        </div>
        {cityPins[selectedCity]&&<div className="pair">
          <button type="button" onClick={()=>applyDemoPin(selectedCity)}>{t("profile.use_demo_pin","Use {city} demo pin",{city:selectedCity})}</button>
          <small>{t("profile.eta_pin_note","ETA uses your map pin coordinates cleanly.")}</small>
        </div>}
      </div>

      <div className="profileCard">
        <h3><Leaf size={16}/>{t("profile.diet_limit","Dietary preference & limit")}</h3>
        <div className="dietCardGrid" role="radiogroup" aria-label={t("profile.saved_diet_aria","Saved diet")}>
          {opts.diets.map(d=>{
            const info=DIET_CARDS[d]||{title:d,desc:"Dietary preference"};
            return <button type="button" key={d} role="radio" aria-checked={selectedDiet===d}
              className="dietCardBtn" onClick={()=>setSelectedDiet(d)}>
              <b>{t("dietcard."+d+".title",info.title)}</b>
              <small>{DIET_CARDS[d]?t("dietcard."+d+".desc",info.desc):t("dietcard.fallback_desc","Dietary preference")}</small>
            </button>;
          })}
        </div>
        <label style={{marginTop:"12px"}}>{t("profile.basket_limit","Basket limit ₹")}<input type="number" name="budget" required min={0} defaultValue={p?.budget??500}/></label>
      </div>

      <div className="profileCard">
        <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
          <h3 style={{margin:0}}><ShieldCheck size={16}/>{t("profile.allergies_title","Permanent allergies & exclusions")}</h3>
          <span className="mlGuardBadge"><Sparkles size={12}/>{t("profile.ml_guard","ML + Semantic Guard")}</span>
        </div>
        <fieldset style={{margin:"6px 0 10px"}}><legend>{t("profile.verified_allergens","Verified catalogue allergens")}</legend>{opts.allergens.map(x=><label key={x}>
          <input type="checkbox" name="exclude" value={x} defaultChecked={p?.allergens.includes(x)}/>{x.replaceAll("_"," ")}</label>)}</fieldset>
        <label>{t("profile.add_custom_allergy","Add custom permanent allergy")}
          <div className="customTagRow">
            <input aria-label={t("profile.add_custom_aria","Add custom allergen")} value={customInput} onChange={e=>setCustomInput(e.target.value)}
              maxLength={40} placeholder={t("profile.custom_placeholder","e.g. sesame, mustard, mushroom, tamarind")}
              onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addCustomTag()}}}/>
            <button type="button" onClick={addCustomTag}>{t("profile.add_exclusion","Add exclusion")}</button>
          </div>
        </label>
        {customTags.length>0&&<div className="customChipList" aria-label={t("profile.custom_list_aria","Active custom exclusions")}>
          {customTags.map(tag=><span className="customTagChip" key={tag}>
            {tag}
            <button type="button" className="customTagRemove" aria-label={t("profile.remove_custom_aria","Remove custom exclusion {term}",{term:tag})}
              onClick={()=>setCustomTags(prev=>prev.filter(x=>x!==tag))}><X size={13}/></button>
          </span>)}
        </div>}
        <small>{t("profile.allergy_note","Permanent allergies always block verified labels + 3-layer ML/vector/LLM culinary derivatives. Unlisted terms also check dish & kitchen names (cross-contact unverified).")}</small>
      </div>
    </>}
    {p?null:shop.pendingPrompt&&<p role="status">{t("auth.prompt_pending","Sign in or create an account to send your prompt to Genie.")}</p>}
    <div className="pair"><button className="solid" disabled={busy||!pinServiceable}>{p?t("profile.save","Save profile"):panelLabel(t,panel)}</button>
    {p?<button type="button" onClick={()=>run(async()=>{await api("logout",{});location.reload()})}>{t("auth.sign_out","Sign out")}</button>:
      <button type="button" onClick={()=>shop.open(panel==="Sign in"?"Create account":"Sign in")}>
        {panel==="Sign in"?t("panel.create_account","Create account"):t("panel.sign_in","Sign in")}</button>}</div>
  </form>
  {p&&<TasteDNA shop={shop}/>}
  {p&&<ProfilePreferencesAndRecipients shop={shop} opts={opts}/>}
  </>
}

function ProfilePreferencesAndRecipients({shop,opts}:{shop:Shop,opts:Options}){
  const t=useT();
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
    <section className="profileCard" aria-label={t("profile.dislikes_aria","Dietary dislikes")}>
      <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
        <h3 style={{margin:0}}><SlidersHorizontal size={16}/>{t("profile.dislikes_title","Toggleable dietary dislikes")}</h3>
        <small style={{margin:0}}>{t("profile.dislikes_hint","Flip ON/OFF anytime")}</small>
      </div>
      <form className="customTagRow" onSubmit={addDislike}>
        <input aria-label={t("profile.add_dislike_aria","Add dietary dislike")} value={dislikeInput} onChange={e=>setDislikeInput(e.target.value)}
          maxLength={40} placeholder={t("profile.dislike_placeholder","e.g. cilantro, olives, bitter gourd")}/>
        <button type="submit" disabled={shop.busy}>{t("profile.add_dislike","Add dislike")}</button>
      </form>
      <div className="dislikeChipGrid">
        {shop.dislikes.length===0&&<small>{t("profile.no_dislikes","No saved dislikes yet. Exclude an ingredient 4 times in chat or add one above.")}</small>}
        {shop.dislikes.map(d=><span key={d.term} className="dislikeChipWrap">
          <button type="button" className={"dislikeToggleBtn"+(d.enabled?" active":"")} aria-pressed={d.enabled}
            disabled={shop.busy} onClick={()=>void shop.toggleDislike(d.term,!d.enabled)}>
            <span>{d.term}</span>
            <small style={{margin:0}}>{d.enabled?"ON":"OFF"}</small>
          </button>
          <button type="button" className="customTagRemove" aria-label={t("profile.delete_dislike_aria","Delete dislike {term}",{term:d.term})}
            disabled={shop.busy} onClick={()=>void shop.deleteDislike(d.term)}><X size={13}/></button>
        </span>)}
      </div>
    </section>

    <section className="profileCard" aria-label={t("recip.saved_aria","Saved recipients")}>
      <div className="pair" style={{marginBlock:"0 6px",justifyContent:"space-between"}}>
        <h3 style={{margin:0}}><Users size={16}/>{t("recip.saved_title","Saved Recipients (Friends & Family)")}</h3>
        <button type="button" onClick={()=>setAddingRecip(x=>!x)}>{addingRecip?t("common.cancel","Cancel"):t("recip.add","Add recipient")}</button>
      </div>
      <RecipientBanner shop={shop}/>
      {addingRecip&&<form onSubmit={saveRecipient} className="recipientForm">
        <div className="pair">
          <label>{t("recip.name","Recipient name")}<input required value={rName} onChange={e=>setRName(e.target.value)} maxLength={80} placeholder={t("recip.name_placeholder","e.g. Priya")}/></label>
          <label>{t("recip.nickname","Nickname")}<input value={nickname} onChange={e=>setNickname(e.target.value)} maxLength={60}/></label>
          <label>{t("recip.landmark","Nearby landmark")}<input value={landmark} onChange={e=>setLandmark(e.target.value)} maxLength={120}/></label>
          <label>{t("recip.relationship","Relationship")}
            <ThemedSelect label={t("recip.relationship","Relationship")} value={rLabel} onChange={setRLabel}
              options={["Friend","Family","Colleague","Partner","Other"].map(x=>({value:x,label:t("rel."+x.toLowerCase(),x)}))}/>
          </label>
        </div>
        <div className="pair">
          <label>{t("recip.city","Recipient city")}
            <ThemedSelect label={t("recip.city","Recipient city")} value={rCity} onChange={c=>{
              setRCity(c);
              const pin=cityPins[c];
              if(pin){setRLat(String(pin[0]));setRLng(String(pin[1]));setRServiceable(true)}
            }} options={opts.cities.map(c=>({value:c,label:c,icon:<MapPin size={13}/>}))}/>
          </label>
          <label>{t("recip.optional_diet","Optional diet")}
            <ThemedSelect label={t("recip.optional_diet_aria","Optional recipient diet")} value={rDiet} onChange={setRDiet}
              options={[{value:"",label:t("recip.use_my_diet","Use my diet")},...opts.diets.map(d=>({value:d,label:t("squad.diet."+d,d)}))]}/>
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
        <label>{t("profile.delivery_address","Delivery address")}<input required minLength={3} maxLength={240} value={rAddr} onChange={e=>setRAddr(e.target.value)} placeholder={t("recip.address_placeholder","Street / landmark")}/></label>
        <div className="pair">
          <label>{t("common.lat","Lat")}<input type="number" step="any" required value={rLat} onChange={e=>{setRLat(e.target.value);setRServiceable(true)}}/></label>
          <label>{t("common.lng","Lng")}<input type="number" step="any" required value={rLng} onChange={e=>{setRLng(e.target.value);setRServiceable(true)}}/></label>
        </div>
        <fieldset><legend>{t("recip.allergens","Recipient allergens")}</legend>{opts.allergens.map(a=><label key={a}>
          <input type="checkbox" checked={rAllergens.includes(a)} onChange={e=>setRAllergens(prev=>e.target.checked?[...prev,a]:prev.filter(x=>x!==a))}/>
          {a.replaceAll("_"," ")}</label>)}</fieldset>
        <button className="solid" disabled={shop.busy||!rServiceable}>{t("recip.save","Save recipient")}</button>
      </form>}
      <div className="recipientList">
        {shop.recipients.length===0&&<small>{t("recip.empty_note","Save addresses in other cities to switch delivery without overwriting your Home profile.")}</small>}
        {shop.recipients.map((r,i)=>{
          const isCurrent=shop.activeRecipient?.recipient_id===r.id;
          // Rows Genie has just saved are written in one after another; freshIndex is the row's turn.
          const isFresh=(x:Recipient)=>!!x.id&&shop.freshPeople.includes(x.id);
          const fresh=isFresh(r);
          const freshIndex=fresh?shop.recipients.slice(0,i).filter(isFresh).length:0;
          return <div key={r.id} className={fresh?"recipientRow recipientRow--fresh":"recipientRow"}
            style={fresh?{"--fresh-i":freshIndex} as CSSProperties:undefined}>
            <div>
              <b className={fresh?"freshName":undefined}>{r.recipient_name} · {r.label}</b>
              {fresh&&<span className="freshBadge">Genie</span>}
              <small>{r.city} · {r.diet||t("recip.inherited_diet","Inherited diet")}{r.allergens?.length?" · "+t("recip.no_allergens","No {list}",{list:r.allergens.join(", ")}):""}</small>
            </div>
            <div className="pair" style={{marginBlock:0}}>
              <button type="button" className={isCurrent?"":"solid"} disabled={shop.busy||isCurrent}
                onClick={()=>void shop.switchRecipient({mode:"saved",recipient_id:r.id,clear_cross_city_cart:true})}>
                {isCurrent?t("recip.active","Active"):t("recip.order_for","Order for {name}",{name:r.recipient_name})}</button>
              <button type="button" aria-label={t("recip.delete_aria","Delete recipient {name}",{name:r.recipient_name})} disabled={shop.busy}
                onClick={()=>r.id&&void shop.deleteRecipient(r.id)}><Trash2 size={14}/></button>
            </div>
          </div>;
        })}
      </div>
    </section>
  </>;
}

function Basket({shop,theme="ember"}:{shop:Shop,theme?:Theme}){
  const t=useT();
  const {cart,edit,busy,open,setPanel}=shop;
  const [menu,setMenu]=useState<Menu>();
  useEffect(()=>{
    if(cart?.restaurant_id)api<Menu>("menu/"+cart.restaurant_id).then(setMenu).catch(()=>setMenu(undefined))
  },[cart?.restaurant_id,cart?.version]);
  if(!cart)return <button onClick={()=>open("Cart")}>{t("cart.refresh","Refresh basket")}</button>;
  if(!cart.lines.length)return <div className="emptyCartPanel">
    <AnimatedScooter/>
    <p>{t("cart.empty","Your basket is empty. Open a kitchen to add a dish.")}</p>
    <div className="pair" style={{justifyContent:"center"}}>
      <button type="button" className="solid" onClick={()=>{setPanel("");document.getElementById("explore")?.scrollIntoView({behavior:"smooth"})}}>{t("cart.explore_kitchens","Explore kitchens")}</button>
      <button type="button" onClick={()=>open("Genie")}>{t("cart.ask_genie_ideas","Ask Genie for ideas")}</button>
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
        <b>{t("cart.budget_usage","Budget usage · {pct}%",{pct})}</b>
        <small style={{margin:0}}>₹{cart.total} / ₹{cart.budget}</small>
      </div>
      <div className="budgetTrack" aria-hidden="true">
        <div className={"budgetFill"+(over?" over":near?" warn":"")} style={{width:pct+"%"}}/>
      </div>
      {over&&<small>{t("cart.over_limit","Over basket limit by ₹{amount}. Adjust items or cap.",{amount:cart.over_by??""})}</small>}
    </div>
    {unverified.length>0&&<div className="unverifiedBanner" role="status">
      <ShieldAlert size={16}/>
      <span>{t("cart.unlisted_note","Unlisted custom exclusions ({list}): checked against dish & kitchen names only; kitchen cross-contact is unverified.",{list:unverified.join(", ")})}</span>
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
            <small>{t("cart.line_price","₹{price} each · {n} min prep",{price:line.price,n:line.prep_minutes})}</small>
          </div>
        </div>
        {line.restrictions.length>0&&<p>{line.restrictions.join(", ")}</p>}
        <div className="pair">
          <button disabled={busy||line.quantity<=1} aria-label={t("cart.decrease_aria","Decrease quantity")} onClick={()=>action("set",{quantity:line.quantity-1})}>−</button>
          <b>{line.quantity}</b>
          <button disabled={busy||line.quantity>=99} aria-label={t("cart.increase_aria","Increase quantity")} onClick={()=>action("set",{quantity:line.quantity+1})}>+</button>
          <button disabled={busy} aria-label={line.locked?t("cart.unlock","Unlock"):t("cart.lock","Lock")} onClick={()=>action(line.locked?"unlock":"lock")}>
            {line.locked?<Lock size={16}/>:<Unlock size={16}/>}</button>
          <button disabled={busy} onClick={()=>action("remove")}>{t("common.remove","Remove")}</button>
        </div>
        {!line.locked&&swapOpts.length>0&&<ThemedSelect label={t("cart.replace_aria","Replace {name}",{name:line.name})} value="" disabled={busy}
          placeholder={t("cart.swap_placeholder","Swap with…")} onChange={val=>action("swap",{replacement_id:val})} options={swapOpts}/>}
      </article>
    })}
    <h3>{t("cart.total_eta","₹{total} · {n} min estimated",{total:cart.total,n:cart.eta_min})}</h3>
    {cart.eta_band&&<div style={{marginBottom:"6px"}}><EtaBandBadge band={cart.eta_band}/></div>}
    <small>{t("cart.includes_travel","Includes {n} min travel to {city} · ₹{budget} limit",{n:cart.travel_min,city:cart.city,budget:cart.budget})}</small>
    {cart.message&&<p role="alert">{cart.message}</p>}
    <Checkout shop={shop} theme={theme}/>
    <button disabled={busy} onClick={()=>edit({action:"clear"})}>{t("cart.clear","Clear cart")}</button>
  </>
}

export function ShopBar({shop,opts,theme="ember"}:{shop:Shop,opts:Options,theme?:Theme}){
  const t=useT();
  const dialog=useRef<HTMLDialogElement>(null);
  const lastFocused=useRef<HTMLElement|null>(null);
  const [opsOpen,setOpsOpen]=useState(false);
  const seenCommand=useRef(shop.genieCommand.seq);
  useEffect(()=>{
    // "Open Inspect Genie", asked of Genie by voice or in chat.
    if(shop.genieCommand.seq===seenCommand.current)return;
    seenCommand.current=shop.genieCommand.seq;
    if(shop.genieCommand.cmd==="open_inspect")setOpsOpen(true);
  },[shop.genieCommand.seq]);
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
        <span>{account?(shop.activeRecipient?t("shop.for_recipient","For {name} · {city}",{name:shop.activeRecipient.recipient_name,city:shop.activeRecipient.city}):t("shop.saved_prefs","Saved preferences · {diet}",{diet:t("squad.diet."+account.profile.diet,account.profile.diet)})):t("shop.guest","Guest browsing · Sign in to order")}</span>
        <button onClick={()=>open(account?"Profile":"Sign in")}><UserRound size={16}/>{account?t("panel.profile","Profile"):t("panel.sign_in","Sign in")}</button>
        {account&&<><button onClick={()=>open("Genie")}>{t("panel.genie","Genie")}</button><button onClick={()=>open("Orders")}>{t("panel.orders","Orders")}</button></>}
        {account&&<button className="solid" onClick={()=>open("Cart")}><ShoppingBag size={16}/>{t("cart.button","Cart · ₹{total}",{total:cart?.total??"…"})}</button>}
      </div>
      <button type="button" className="inspectGenieBtn" onClick={()=>setOpsOpen(true)}><Activity size={16}/>{t("ops.inspect","Inspect Genie")}</button>
    </div>
    <AgentOpsDrawer open={opsOpen} onClose={()=>setOpsOpen(false)} shop={shop}/>
    <RecipientBanner shop={shop}/>
    {!panel&&shop.error&&<p role="alert">{errorText(t,shop.error)}</p>}
    {panel&&<dialog className="drawer" data-size={shop.drawerSize} aria-label={panelLabel(t,panel)} ref={dialog}
      onClose={()=>setPanel("")}
      onClick={e=>{
        if(e.target!==e.currentTarget)return;
        const r=e.currentTarget.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setPanel("");
      }}>
      <div className="pair drawerHead"><h2>{panelLabel(t,panel)}</h2>
        <button className="drawerSizeBtn" aria-label={shop.drawerSize==="max"?t("shop.panel_restore_aria","Restore panel size"):t("shop.panel_maximize_aria","Maximise panel")} title={shop.drawerSize==="max"?t("shop.panel_restore","Restore size"):t("shop.panel_maximize","Maximise")}
          onClick={()=>shop.setDrawerSize(shop.drawerSize==="max"?"side":"max")}>{shop.drawerSize==="max"?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
        <button aria-label={t("shop.panel_minimize_aria","Minimise panel")} title={t("shop.panel_minimize","Minimise")} onClick={()=>setPanel("")}><X size={18}/></button><span className="voiceOrbSlot"/></div>
      {shop.error&&<p role="alert">{errorText(t,shop.error)}</p>}
      {shop.busy&&<small role="status">{t("common.updating","Updating…")}</small>}
      {panel==="Orders"?<><div className="ordersBeatBar"><BeatLastButton shop={shop} onResult={setOrdersBeat}/></div><BeatLastCard shop={shop} data={ordersBeat} onClose={()=>setOrdersBeat(null)}/><Usual shop={shop}/><Live shop={shop} history/></>:panel==="Genie"?<Checkout chat shop={shop} opts={opts} theme={theme}/>:panel==="Cart"?<Basket shop={shop} theme={theme}/>:<AccountForm shop={shop} opts={opts}/>}
    </dialog>}
  </div>
}
