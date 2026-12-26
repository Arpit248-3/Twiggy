import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {StreetLayer} from "./StreetLayer";
import type { Menu } from "./main";
import { tr, useT } from "./i18n";

type Location = {lat:number,lng:number};
type City = {reference:Location,restaurants:(Menu & Location & {is_open:boolean})[]};

export function CityKitchensMap({token,refKey,focus,openMenu}:{
  token:string,refKey:string,focus:string,openMenu:(m:Menu)=>void
}){
  const host=useRef<HTMLDivElement>(null);
  const open=useRef(openMenu);
  open.current=openMenu;
  const t=useT();
  const [status,setStatus]=useState("");
  const [failed,setFailed]=useState(false);
  const [loaded,setLoaded]=useState<L.Map|null>(null);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const element=host.current;
    if(!element)return;
    const abort=new AbortController();
    let map:L.Map|undefined;
    const resize=new ResizeObserver(()=>map?.invalidateSize({animate:false}));
    setFailed(false);
    setStatus(tr("citymap.finding","Finding city kitchens…"));
    async function load(){
      const [ref_type,ref_id]=refKey.split(":");
      const params=new URLSearchParams(ref_id?{ref_type,ref_id}:{ref_type});
      const response=await fetch("/api/kitchens/map?"+params,{
        signal:abort.signal,headers:token?{Authorization:"Bearer "+token}:{}
      });
      if(!response.ok)throw Error();
      const city:City=await response.json();
      if(abort.signal.aborted)return;
      const view=map=L.map(element!,{zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false});
      setLoaded(view);
      L.control.scale({imperial:false}).addTo(view);
      const bounds=L.latLngBounds([city.reference]);
      const ref=L.divIcon({className:"cityReference",iconSize:[24,24]});
      L.marker(city.reference,{icon:ref,title:tr("citymap.reference","Active reference pin"),zIndexOffset:1000}).addTo(view).bindPopup(tr("citymap.reference","Active reference pin"));
      let selected:L.Marker|undefined;
      for(const kitchen of city.restaurants){
        bounds.extend(kitchen);
        const icon=L.divIcon({className:"cityKitchen"+(kitchen.is_open?"":" closed"),iconSize:[18,18]});
        const marker=L.marker(kitchen,{icon,title:kitchen.name,alt:kitchen.name}).addTo(view);
        const content=document.createElement("div");
        content.className="shop cityPopup";
        const title=document.createElement("strong");
        title.textContent=kitchen.name+(kitchen.is_open?"":" · "+tr("citymap.closed","Closed"));
        const facts=document.createElement("span");
        const band=kitchen.eta_band;
        facts.textContent=kitchen.locality_label+" · "+tr("unit.km","{n} km",{n:kitchen.distance_km?.toFixed(2)??""})+
          (band?" · "+tr("unit.min","{n} min",{n:band.eta_low+"–"+band.eta_high}):"");
        const button=document.createElement("button");
        button.textContent=tr("citymap.open_menu","Open Menu");
        button.onclick=()=>open.current(kitchen);
        content.append(title,facts,button);
        marker.bindPopup(content,{autoPan:false});
        if(focus===kitchen.restaurant_id)selected=marker;
      }
      view.fitBounds(bounds,{padding:[26,26],animate:false});
      resize.observe(element!);
      if(selected){
        view.setView(selected.getLatLng(),14,{animate:false});
        view.panBy([0,-80],{animate:false});
        selected.openPopup();
      }
      setStatus(tr("citymap.status","{n} kitchens · Ring marks your reference. Grey pins are closed. Times use the shortest prep at each kitchen.",{n:city.restaurants.length}));
    }
    load().catch(()=>{if(!abort.signal.aborted){setFailed(true);setStatus(tr("citymap.unavailable","Map unavailable."))}});
    return ()=>{abort.abort();resize.disconnect();map?.remove();map=undefined;setLoaded(null)};
  },[token,refKey,focus,attempt]);
  return <section className="cityAtlas" aria-label={t("citymap.aria","City kitchens")}>
    <p role="status">{status} {failed&&<button onClick={()=>retry(v=>v+1)}>{t("citymap.retry","Retry")}</button>}</p>
    <StreetLayer key={refKey} map={loaded}/>
    <div className="cityMap" ref={host}/>
  </section>
}
