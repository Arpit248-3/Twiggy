import L from "leaflet";
import {useEffect,useState} from "react";
import {useT} from "./i18n";

// A projection of the Leaflet grid, with no third-party requests or invented streets.
class CoordinateGrid extends L.GridLayer {
  createTile(coords:L.Coords){
    const tile=document.createElement("div");
    const point=L.CRS.EPSG3857.pointToLatLng(L.point(coords.x*256,coords.y*256),coords.z);
    tile.className="coordinateTile";
    tile.textContent=point.lat.toFixed(4)+"°, "+point.lng.toFixed(4)+"°";
    return tile;
  }
}

export function StreetLayer({map}:{map:L.Map|null}){
  const t=useT();
  const [streets,setStreets]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!map)return;
    const layer=streets?L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      maxZoom:19,attribution:"© OpenStreetMap"
    }):new CoordinateGrid({maxZoom:19});
    const onError=()=>{setStreets(false);setFailed(true)};
    layer.on("tileerror",onError);
    layer.addTo(map);
    return ()=>{layer.off("tileerror",onError);layer.remove()};
  },[map,streets]);
  return <div className="shop streetLayer">
    <button type="button" disabled={!map} aria-pressed={streets} onClick={()=>{setStreets(!streets);setFailed(false)}}>
      {streets?t("street.use_grid","Use coordinate grid"):t("street.load","Load street map")}
    </button>
    <small>{failed?t("street.unavailable","Street map unavailable. Pins still work."):t("street.note","Street maps share the visible area with OpenStreetMap.")}</small>
  </div>
}
