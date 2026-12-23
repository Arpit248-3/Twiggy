import {Checkout,Live,Usual} from "./Checkout";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ShoppingBag, UserRound, X, Lock, Unlock, MapPin, ShieldAlert, Leaf, ArrowRightLeft } from "lucide-react";
import type { Dish, Menu } from "./main";
import type { Theme } from "./themes";
import { ThemedSelect } from "./ThemedSelect";
import { AnimatedScooter } from "./ThemeAccents";
import { FoodImage } from "./Kitchen";
import "./shop.css";

export type Options = {cities:string[],diets:string[],allergens:string[]};
export type Profile = {city:string,diet:string,allergens:string[],custom_allergens?:string[],budget:number,address:string,lat:number,lng:number};
export type PromptRequest = {id:number,text:string};
type Account = {email:string,profile:Profile};
type Line = Dish & {quantity:number,locked:boolean};
export type Cart = {diet:string, allergens:string[], custom_allergens?:string[], unverified_custom_allergens?:string[], version:number, code:string,message:string,lines:Line[],total:number,over_by?:number,
    eta_min:number, travel_min:number, restaurant_id:string,city:string,budget:number,limits:Record<string,unknown>};
export async function api<T>(path:string,body?:unknown):Promise<T>{
  const response = await fetch("/api/"+path,{method:body?"POST":"GET",
    headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  if (response.status===401 && path!=="login") throw Error("Session expired. Sign in again.");
  if (!response.ok) throw Error((await response.json()).detail || "Please retry.");
  return response.json();
}
export const tool = <T,>(name:string,body:unknown={})=>api<T>("tools/"+name,body);

export function useShop(){
  const [account,setAccount]=useState<Account|null>();
  const [cart,setCart]=useState<Cart>();
  const [panel,setPanel]=useState("");
  const [pendingPrompt,setPendingPrompt]=useState<PromptRequest|null>(null);
  const promptSeq=useRef(0);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const active=useRef(false);
  async function run(fn:()=>Promise<void>){
    if(active.current)return;
    active.current=true;
    setBusy(true); setError("");
    try{await fn()}catch(e){
      const msg=e instanceof Error?e.message:"Check your connection and refresh.";
      if(msg.startsWith("Session expired")){setAccount(null);setCart(undefined);setPanel("Sign in")}
      setError(msg);
    }finally{setBusy(false);active.current=false}
  }
  async function refresh(){
    const latest=await tool<Cart>("view_cart");
    setCart(latest);
    return latest;
  }
  async function sync(){
    const user=await api<Account>("profile");
    setAccount(user);
    await refresh();
  }
  useEffect(()=>{
    api<Account>("profile").then(user=>{setAccount(user);void run(async()=>{await refresh()})})
    .catch(e=>{setAccount(null);if(!e.message.startsWith("Session expired"))setError("Profile unavailable. Reload to retry.")});
  },[]);
  useEffect(()=>{
    if(!account)return;
    const focus=()=>void run(sync);
    window.addEventListener("focus",focus);
    return ()=>window.removeEventListener("focus",focus)
  },[account]);
  function open(name:string){
    setError("");setPanel(name);
    if(account && name==="Cart")void run(sync)
  }
  function askGenie(text:string){
    setError("");
    setPendingPrompt({id:++promptSeq.current,text:text.trim()});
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
  return {account,setAccount,cart,setCart,panel,setPanel,pendingPrompt,askGenie,clearPrompt,error,busy,run,refresh,open,edit,sync};
}
export type Shop = ReturnType<typeof useShop>;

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

const CITY_DEMO_PINS:Record<string,[number,number]>={
  Bengaluru:[12.9716,77.5946],
  Chennai:[13.0827,80.2707],
  Delhi:[28.6139,77.2090],
  Hyderabad:[17.3850,78.4867],
  Mumbai:[19.0760,72.8777],
  Pune:[18.5204,73.8567],
};
const DIET_CARDS:Record<string,{title:string,desc:string}>={
  veg:{title:"Vegetarian",desc:"Pure veg kitchens & dishes"},
  jain:{title:"Jain",desc:"Strict Jain, no onion/garlic"},
  eggetarian:{title:"Eggetarian",desc:"Veg plus egg dishes"},
  nonveg:{title:"All diets",desc:"Veg, egg & non-veg items"},
};

function AccountForm({shop,opts}:{shop:Shop,opts:Options}){
  const {panel,account,run,busy,setPanel,sync}=shop;
  const p=account?.profile;
  const [selectedCity,setSelectedCity]=useState(p?.city||opts.cities[0]||"Bengaluru");
  const [selectedDiet,setSelectedDiet]=useState(p?.diet||opts.diets[0]||"veg");
  const [customTags,setCustomTags]=useState<string[]>(p?.custom_allergens||[]);
  const [customInput,setCustomInput]=useState("");
  const latRef=useRef<HTMLInputElement>(null);
  const lngRef=useRef<HTMLInputElement>(null);

  useEffect(()=>{
    if(p){
      setSelectedCity(p.city);
      setSelectedDiet(p.diet);
      setCustomTags(p.custom_allergens||[]);
    }
  },[p?.city,p?.diet,JSON.stringify(p?.custom_allergens||[])]);

  function addCustomTag(){
    const cleaned=customInput.trim().toLowerCase().replace(/[^a-z0-9_ ]+/g," ").replace(/\s+/g," ").trim();
    if(!cleaned||!/[a-z]/.test(cleaned)||cleaned.length>40)return;
    if(!customTags.includes(cleaned))setCustomTags(prev=>[...prev,cleaned]);
    setCustomInput("");
  }

  function applyDemoPin(city:string){
    const coords=CITY_DEMO_PINS[city];
    if(!coords)return;
    if(latRef.current)latRef.current.value=String(coords[0]);
    if(lngRef.current)lngRef.current.value=String(coords[1]);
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
  return <form onSubmit={submit}>
    {!p&&<div className="profileCard">
      <h3><UserRound size={16}/>Account access</h3>
      <label>Email<input required type="email" name="email" autoComplete="username"/></label>
      <label>Password · 10 or more characters<input required minLength={10} maxLength={128} name="password"
        type="password" autoComplete={panel==="Sign in"?"current-password":"new-password"}/></label>
    </div>}
    {panel!=="Sign in"&&<>
      <div className="profileCard">
        <h3><MapPin size={16}/>Delivery location</h3>
        <label>Delivery address<input required minLength={3} maxLength={240} name="address" defaultValue={p?.address}/></label>
        <label>Delivery city
          <ThemedSelect label="Delivery city" value={selectedCity} onChange={c=>setSelectedCity(c)}
            options={opts.cities.map(x=>({value:x,label:x,icon:<MapPin size={14}/>}))}/>
        </label>
        <div className="pair">{(["lat","lng"] as const).map((key,i)=><label key={key}>{i?"Longitude":"Latitude"}
          <input ref={i?lngRef:latRef} type="number" name={key} step="any" required min={i?-180:-90} max={i?180:90} defaultValue={p?.[key]}/></label>)}</div>
        {CITY_DEMO_PINS[selectedCity]&&<div className="pair">
          <button type="button" onClick={()=>applyDemoPin(selectedCity)}>Use {selectedCity} demo pin</button>
          <small>ETA uses your pin coordinates cleanly.</small>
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
        <h3><ShieldAlert size={16}/>Allergens &amp; custom exclusions</h3>
        <fieldset style={{margin:"6px 0 10px"}}><legend>Verified catalogue allergens</legend>{opts.allergens.map(x=><label key={x}>
          <input type="checkbox" name="exclude" value={x} defaultChecked={p?.allergens.includes(x)}/>{x.replaceAll("_"," ")}</label>)}</fieldset>
        <label>Add custom allergen / exclusion
          <div className="customTagRow">
            <input aria-label="Add custom allergen" value={customInput} onChange={e=>setCustomInput(e.target.value)}
              maxLength={40} placeholder="e.g. sesame, mustard, mushroom, onion"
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
        <small>Synonyms like cashew or milk fold automatically into the 7 verified allergens; onion/garlic enforce Jain filtering; unlisted terms check dish and kitchen names/descriptions only (cross-contact is unverified).</small>
      </div>
    </>}
    {p?null:shop.pendingPrompt&&<p role="status">Sign in or create an account to send your prompt to Genie.</p>}
    <div className="pair"><button className="solid" disabled={busy}>{p?"Save profile":panel}</button>
    {p?<button type="button" onClick={()=>run(async()=>{await api("logout",{});location.reload()})}>Sign out</button>:
      <button type="button" onClick={()=>shop.open(panel==="Sign in"?"Create account":"Sign in")}>
        {panel==="Sign in"?"Create account":"Sign in"}</button>}</div>
  </form>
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
    <small>Includes {cart.travel_min} min travel to {cart.city} · ₹{cart.budget} limit</small>
    {cart.message&&<p role="alert">{cart.message}</p>}
    <Checkout shop={shop} theme={theme}/>
    <button disabled={busy} onClick={()=>edit({action:"clear"})}>Clear cart</button>
  </>
}

export function ShopBar({shop,opts,theme="ember"}:{shop:Shop,opts:Options,theme?:Theme}){
  const dialog=useRef<HTMLDialogElement>(null);
  const lastFocused=useRef<HTMLElement|null>(null);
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
    <div className="pair shopBar">
      <span>{account?"Saved preferences · "+account.profile.diet:"Guest browsing · Sign in to order"}</span>
      <button onClick={()=>open(account?"Profile":"Sign in")}><UserRound size={16}/>{account?"Profile":"Sign in"}</button>
      {account&&<><button onClick={()=>open("Genie")}>Genie</button><button onClick={()=>open("Orders")}>Orders</button></>}
      {account&&<button className="solid" onClick={()=>open("Cart")}><ShoppingBag size={16}/>Cart · ₹{cart?.total??"…"}</button>}
    </div>
    {!panel&&shop.error&&<p role="alert">{shop.error}</p>}
    {panel&&<dialog className="drawer" aria-label={panel} ref={dialog}
      onClose={()=>setPanel("")}
      onClick={e=>{
        if(e.target!==e.currentTarget)return;
        const r=e.currentTarget.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setPanel("");
      }}>
      <div className="pair drawerHead"><h2>{panel}</h2><button aria-label="Close panel" onClick={()=>setPanel("")}><X size={18}/></button></div>
      {shop.error&&<p role="alert">{shop.error}</p>}
      {shop.busy&&<small role="status">Updating…</small>}
      {panel==="Orders"?<><Usual shop={shop}/><Live shop={shop} history/></>:panel==="Genie"?<Checkout chat shop={shop} opts={opts} theme={theme}/>:panel==="Cart"?<Basket shop={shop} theme={theme}/>:<AccountForm shop={shop} opts={opts}/>}
    </dialog>}
  </div>
}
