import {Checkout,Live,Usual} from "./Checkout";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ShoppingBag, UserRound, X, Lock, Unlock } from "lucide-react";
import type { Dish, Menu } from "./main";
import "./shop.css";

export type Options = {cities:string[],diets:string[],allergens:string[]};
export type Profile = {city:string,diet:string,allergens:string[],budget:number,address:string,lat:number,lng:number};
export type PromptRequest = {id:number,text:string};
type Account = {email:string,profile:Profile};
type Line = Dish & {quantity:number,locked:boolean};
export type Cart = {diet:string, allergens:string[], version:number, code:string,message:string,lines:Line[],total:number,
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

function AccountForm({shop,opts}:{shop:Shop,opts:Options}){
  const {panel,account,run,busy,setPanel,sync}=shop;
  const p=account?.profile;
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const login={email:data.get("email"),password:data.get("password")};
    const profile={city:data.get("city"),diet:data.get("diet"),address:data.get("address"),
      lat:Number(data.get("lat")),lng:Number(data.get("lng")),budget:Number(data.get("budget")),allergens:data.getAll("exclude")};
    await run(async()=>{
      if(p)await api("profile",profile);
      else if(panel==="Sign in")await api("login",login);
      else await api("signup",{...login,profile});
      await sync();setPanel(shop.pendingPrompt?"Genie":"");
    })
  }
  return <form onSubmit={submit}>
    {!p&&<><label>Email<input required type="email" name="email" autoComplete="username"/></label>
    <label>Password · 10 or more characters<input required minLength={10} maxLength={128} name="password"
      type="password" autoComplete={panel==="Sign in"?"current-password":"new-password"}/></label></>}
    {panel!=="Sign in"&&<>
      <label>Delivery address<input required minLength={3} maxLength={240} name="address" defaultValue={p?.address}/></label>
      <label>Delivery city<select name="city" defaultValue={p?.city}>{opts.cities.map(x=><option key={x}>{x}</option>)}</select></label>
      <div className="pair">{(["lat","lng"] as const).map((key,i)=><label key={key}>{i?"Longitude":"Latitude"}
        <input type="number" name={key} step="any" required min={i?-180:-90} max={i?180:90} defaultValue={p?.[key]}/></label>)}</div>
      <small>Enter the delivery pin for ETA. Bengaluru demo pin is 12.9716, 77.5946.</small>
      <div className="pair"><label>Saved diet<select name="diet" defaultValue={p?.diet}>{opts.diets.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Basket limit ₹<input type="number" name="budget" required min={0} defaultValue={p?.budget??500}/></label></div>
      <fieldset><legend>Exclude allergens</legend>{opts.allergens.map(x=><label key={x}>
        <input type="checkbox" name="exclude" value={x} defaultChecked={p?.allergens.includes(x)}/>{x.replaceAll("_"," ")}</label>)}</fieldset>
    </>}
    {p?null:shop.pendingPrompt&&<p role="status">Sign in or create an account to send your prompt to Genie.</p>}
    <div className="pair"><button className="solid" disabled={busy}>{p?"Save profile":panel}</button>
    {p?<button type="button" onClick={()=>run(async()=>{await api("logout",{});location.reload()})}>Sign out</button>:
      <button type="button" onClick={()=>shop.open(panel==="Sign in"?"Create account":"Sign in")}>
        {panel==="Sign in"?"Create account":"Sign in"}</button>}</div>
  </form>
}

function Basket({shop}:{shop:Shop}){
  const {cart,edit,busy}=shop;
  const [menu,setMenu]=useState<Menu>();
  useEffect(()=>{
    if(cart?.restaurant_id)api<Menu>("menu/"+cart.restaurant_id).then(setMenu).catch(()=>setMenu(undefined))
  },[cart?.restaurant_id,cart?.version]);
  if(!cart)return <button onClick={()=>shop.open("Cart")}>Refresh basket</button>;
  if(!cart.lines.length)return <p>Your basket is empty. Open a kitchen to add a dish.</p>;
  return <>
    {cart.lines.map(line=>{
      const action=(action:string,fields={})=>edit({action,dish_id:line.id,...fields});
      return <article key={line.id}>
        <div className="pair"><b>{line.name} · {line.id}</b><strong>₹{line.price*line.quantity}</strong></div>
        <small>₹{line.price} each · {line.prep_minutes} min prep</small>
        {line.restrictions.length>0&&<p>{line.restrictions.join(", ")}</p>}
        <div className="pair">
          <button disabled={busy||line.quantity<=1} aria-label="Decrease quantity" onClick={()=>action("set",{quantity:line.quantity-1})}>−</button>
          <b>{line.quantity}</b>
          <button disabled={busy||line.quantity>=99} aria-label="Increase quantity" onClick={()=>action("set",{quantity:line.quantity+1})}>+</button>
          <button disabled={busy} aria-label={line.locked?"Unlock":"Lock"} onClick={()=>action(line.locked?"unlock":"lock")}>
            {line.locked?<Lock size={16}/>:<Unlock size={16}/>}</button>
          <button disabled={busy} onClick={()=>action("remove")}>Remove</button>
        </div>
        {!line.locked&&menu?.restaurant_id===cart.restaurant_id&&<select aria-label={"Replace "+line.name} disabled={busy}
          value="" onChange={e=>action("swap",{replacement_id:e.target.value})}><option value="" disabled>Swap with…</option>
          {menu.dishes.filter(d=>!d.restrictions.length&&!cart.lines.some(l=>l.id===d.id)).map(d=>
          <option key={d.id} value={d.id}>{d.name} · {d.id} · ₹{d.price}</option>)}</select>}
      </article>
    })}
    <h3>₹{cart.total} · {cart.eta_min} min estimated</h3>
    <small>Includes {cart.travel_min} min travel to {cart.city} · ₹{cart.budget} limit</small>
    {cart.message&&<p role="alert">{cart.message}</p>}
    <Checkout shop={shop}/>
    <button disabled={busy} onClick={()=>edit({action:"clear"})}>Clear cart</button>
  </>
}

export function ShopBar({shop,opts}:{shop:Shop,opts:Options}){
  const dialog=useRef<HTMLDialogElement>(null);
  const {account,panel,open,setPanel,cart}=shop;
  useEffect(()=>{if(panel)dialog.current?.showModal();else dialog.current?.close()},[panel]);
  return <div className="shop">
    <div className="pair shopBar">
      <span>{account?"Saved preferences · "+account.profile.diet:"Guest browsing · Sign in to order"}</span>
      <button onClick={()=>open(account?"Profile":"Sign in")}><UserRound size={16}/>{account?"Profile":"Sign in"}</button>
      {account&&<><button onClick={()=>open("Genie")}>Genie</button><button onClick={()=>open("Orders")}>Orders</button></>}
      {account&&<button className="solid" onClick={()=>open("Cart")}><ShoppingBag size={16}/>Cart · ₹{cart?.total??"…"}</button>}
    </div>
    {!panel&&shop.error&&<p role="alert">{shop.error}</p>}
    {panel&&<dialog className="drawer" aria-label={panel} ref={dialog} onClose={()=>setPanel("")}>
      <div className="pair drawerHead"><h2>{panel}</h2><button aria-label="Close panel" onClick={()=>setPanel("")}><X size={18}/></button></div>
      {shop.error&&<p role="alert">{shop.error}</p>}
      {shop.busy&&<small role="status">Updating…</small>}
      {panel==="Orders"?<><Usual shop={shop}/><Live shop={shop} history/></>:panel==="Genie"?<Checkout chat shop={shop} opts={opts}/>:panel==="Cart"?<Basket shop={shop}/>:<AccountForm shop={shop} opts={opts}/>}
    </dialog>}
  </div>
}
