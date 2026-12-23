import {Guardian} from "./Guardian";
import {useState,useEffect,useRef} from "react";
import {api,tool,type Shop,type Cart} from "./Shop";

type Review={id:string,kind:"second"|"quote"|"swap",expires:number,cart:Cart};
type Chat={role:string,content:string};
type TranslationInfo={configured:boolean,provider:string,languages:Record<string,string>};
type Status={configured:boolean,review:Review|null,history:Chat[],translation?:TranslationInfo};
type Order={order_id:string,status:string,created:number,cart:Cart,can_cancel:boolean,events:{id:number,status:string,at:number}[]};
type Memory={enabled:boolean,cart?:Cart,previous?:number,fingerprint?:string};
const clock=(at:number)=>new Date(at*1000).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",second:"2-digit"});
const statusName=(s:string)=>s.replaceAll("_"," ").toLowerCase();

function Receipt({cart}:{cart:Cart}){
  return <div className="receipt">
    {cart.lines.map(l=><p key={l.id}>{l.quantity} × {l.name} · ₹{l.price*l.quantity}</p>)}
    <b>₹{cart.total} · about {cart.eta_min} min · {cart.city}</b>
    <small>Basket limit ₹{cart.budget} · No fees</small>
  </div>
}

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
    {visible.map(o=><article key={o.order_id}>
      <b>#{o.order_id.slice(0,8)} · {statusName(o.status)}</b>
      {history&&<Receipt cart={o.cart}/>}
      <ol>{o.events.map(e=><li key={e.id}>{clock(e.at)} IST · {statusName(e.status)}</li>)}</ol>
      {o.can_cancel&&<button disabled={shop.busy} onClick={()=>shop.run(async()=>{
        const result=await tool<{code:string,message:string}>("cancel_order",{order_id:o.order_id});
        await refresh();if(result.code!=="OK")throw Error(result.message)
      })}>Cancel simulated order</button>}
    </article>)}
  </section>
}

export function Usual({shop}:{shop:Shop}){
  const [memory,set]=useState<Memory>();
  useEffect(()=>{api<Memory>("usual").then(set).catch(()=>set(undefined))},[]);
  if(!memory)return null;
  return <section>
    <h3>Your usual</h3>
    {memory.enabled?<>{memory.cart?<><Receipt cart={memory.cart}/>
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

export function Checkout({shop,chat=false}:{shop:Shop,chat?:boolean}){
  const [enabled,setEnabled]=useState<boolean>();
  const [translation,setTranslation]=useState<TranslationInfo>();
  const [lang,setLang]=useState("auto");
  const [review,setReview]=useState<Review|null>(null);
  const [trace,setTrace]=useState<string[]>([]);
  const [messages,setMessages]=useState<Chat[]>([]);
  const [draft,setDraft]=useState("");
  const [notice,setNotice]=useState("");
  const [now,setNow]=useState(Date.now()/1000);
  const controller=useRef<AbortController|null>(null);
  const cart=shop.cart;
  useEffect(()=>{
    let live=true;
    api<Status>("genie").then(x=>{
      if(live){setEnabled(x.configured);setMessages(x.history);setReview(x.review);setTranslation(x.translation)}
    }).catch(()=>setNotice("Review unavailable. Reopen this panel to try again."));
    return ()=>{live=false;controller.current?.abort()}
  },[]);
  useEffect(()=>{
    if(!review)return;
    const timer=setInterval(()=>setNow(Date.now()/1000),1000);
    return ()=>clearInterval(timer)
  },[review]);
  function send(action:string){
    const text=action==="message"?draft.trim():"";
    void shop.run(async()=>{
      const abort=new AbortController();controller.current=abort;
      setTrace([]);setNotice("");setReview(null);
      if(text){setMessages(m=>[...m,{role:"user",content:text}]);setDraft("")}
      let finished=false,ordered=false,reply="";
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
              case "text":
                reply+=event.delta;
                const content=reply;
                setMessages(m=>[...(m.at(-1)?.role==="assistant"?m.slice(0,-1):m),{role:"assistant",content}]);break;
              case "start":setTrace(t=>[...t,event.name+" …"]);break;
              case "finish":setTrace(t=>[...t.slice(0,-1),event.name+" · "+event.code+" · "+event.ms+" ms"]);break;
              case "swap":setNotice("Replace "+event.original+" with "+event.replacement.name+" · ₹"+event.replacement.price+" each?");break;
              case "review":setReview(event);setNow(Date.now()/1000);break;
              case "order":ordered=true;break;
              case "cart":shop.setCart(event.cart);break;
              case "translated":if(event.direction==="in")setTrace(t=>[...t,`Bhashini ${event.source_lang}→en: ${event.text}`]);break;
              case "notice":setNotice(event.message);break;
              case "error":setNotice(event.message);if(text)setDraft(text);break;
              case "done":finished=true;break;
            }
          }
        }
        if(!finished)throw Error("Stream interrupted. Review the saved basket before retrying.")
      }finally{
        controller.current=null;
        await shop.refresh();
        if(ordered)shop.open("Orders")
      }
    })
  }
  const expired=review&&(now>=review.expires||cart?.version!==review.cart.version||cart?.total!==review.cart.total||
    cart?.code!=="OK"||(!!cart?.limits.deadline&&now+cart.eta_min*60>Number(cart.limits.deadline)));
  return <section>
    {chat&&<>
      {cart&&<div className="miniBasket"><button onClick={()=>shop.open("Cart")}>Cart · ₹{cart.total}</button>
        <small>{cart.lines.map(l=>l.quantity+" × "+l.name).join(", ")||"Empty basket"}</small></div>}
      <div aria-live="polite">{messages.map((m,i)=><p key={i}><b>{m.role==="user"?"You":"Genie"} · </b>{m.content}</p>)}</div>
      {enabled===false&&<p role="status">Genie is offline. You can still browse, edit your cart and review an order.</p>}
      {enabled&&<form onSubmit={e=>{e.preventDefault();send("message")}}>
        <label>Language<select value={lang} onChange={e=>setLang(e.target.value)}>
          <option value="auto">Auto (English / Hinglish / Indic script)</option>
          {Object.entries(translation?.languages||{en:"English",hi:"हिन्दी (Hindi)"}).map(([code,label])=>
            <option key={code} value={code}>{label}</option>)}
        </select></label>
        <label>Ask Genie<input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={1000} required placeholder="What would you like to eat?"/></label>
        <small>{translation?.configured?"Bhashini Indic translation active. ":""}Keep addresses and payment details out of chat.</small>
        <button className="solid" disabled={shop.busy||!draft.trim()}>Send</button>
        {controller.current&&<button type="button" onClick={()=>controller.current?.abort()}>Stop</button>}
      </form>}
    </>}
    {!!cart?.lines.length&&<Guardian shop={shop} onAccepted={()=>send("review")}/>}
    {trace.length>0&&<details open><summary>Tool activity</summary>{trace.map((x,i)=><small key={i}>{x}</small>)}</details>}
    {notice&&<p role="status">{notice}</p>}
    {review&&!expired?<article>
      <h3>{review.kind==="second"?"Second approval":review.kind==="swap"?"Proposed swap":"Review your order"}</h3>
      <Receipt cart={review.cart}/>
      <small>Expires at {clock(review.expires)} IST · Simulation only · No payment</small>
      {review.cart.total>2000&&<p>Above ₹2,000. Two separate approvals are required.</p>}
      <div className="pair">
        <button className="solid" disabled={shop.busy} onClick={()=>send("approve")}>
          {review.kind==="second"?"Confirm again":review.kind==="swap"?"Accept swap":"Approve"} · ₹{review.cart.total}</button>
        <button disabled={shop.busy} onClick={()=>send("decline")}>Decline</button>
      </div>
    </article>:<>
      {expired&&<p role="alert">Review expired or basket changed. Check the current total and arrival time.</p>}
      {!!cart?.lines.length&&<button className="solid" disabled={shop.busy||cart.code!=="OK"||enabled===undefined}
        onClick={()=>send("review")}>Preview simulated order</button>}
    </>}
    {chat&&<Live shop={shop}/>}
  </section>
}
