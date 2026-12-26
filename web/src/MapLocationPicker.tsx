import { useEffect, useId, useRef, useState } from "react";
import L from "leaflet";
import {StreetLayer} from "./StreetLayer";
import { tr, useT } from "./i18n";
import "leaflet/dist/leaflet.css";
import { BookmarkPlus, Crosshair, Link2, MapPin, Search, ShieldAlert, X } from "lucide-react";

const GOOGLE_MAPS_API_KEY = (((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_MAPS_API_KEY) || "").trim();

export interface MapSearchResult {
  display_name: string;
  short_address: string;
  lat: number;
  lng: number;
  resolved_city: string | null;
  nearest_city: string | null;
  serviceable: boolean;
  distance_km: number | null;
  degraded?: boolean;
}

export interface MapPick {
  address?: string;
  city: string | null;
  lat: number;
  lng: number;
  serviceable: boolean;
  nearestCity?: string | null;
  distanceKm?: number | null;
}

export interface MapFenceOverlay {
  label: string;
  lat: number;
  lng: number;
  radius_km: number;
  mode?: string;
}

export interface MapCorridorStop {
  restaurant_id: string;
  name: string;
  lat: number;
  lng: number;
  detour_km: number;
  route_progress_pct: number;
  eta_min: number;
}

export interface MapCorridorOverlay {
  start: { lat: number; lng: number; label: string };
  end: { lat: number; lng: number; label: string };
  route_polyline: [number, number][];
  restaurants: MapCorridorStop[];
}

export interface SavedSpotItem {
  id: string;
  nickname: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
}

interface MapLocationPickerProps {
  address: string;
  city: string;
  lat: number;
  lng: number;
  compact?: boolean;
  hideSearch?: boolean;
  areaFence?: MapFenceOverlay | null;
  corridor?: MapCorridorOverlay | null;
  onSelectCorridorStop?: (restaurantId: string) => void;
  spots?: SavedSpotItem[];
  onSaveSpot?: (nickname: string) => Promise<void> | void;
  onApplySpot?: (spot: SavedSpotItem) => void;
  onDeleteSpot?: (spotId: string) => Promise<void> | void;
  onPick: (pick: MapPick) => void;
  onServiceableChange?: (serviceable: boolean) => void;
}

export function MapLocationPicker({
  address,
  city,
  lat,
  lng,
  compact = false,
  hideSearch = false,
  areaFence = null,
  corridor = null,
  onSelectCorridorStop,
  spots,
  onSaveSpot,
  onApplySpot,
  onDeleteSpot,
  onPick,
  onServiceableChange,
}: MapLocationPickerProps) {
  const safeLat = Number.isFinite(lat) ? lat : 12.9716;
  const safeLng = Number.isFinite(lng) ? lng : 77.5946;

  const listboxId = useId();
  const mapHostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const t = useT();
  const [loaded,setLoaded]=useState<L.Map|null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const fenceLayerRef = useRef<L.Circle | null>(null);
  const corridorLayerRef = useRef<L.LayerGroup | null>(null);
  const lastPickedCoordRef = useRef<string>(`${safeLat.toFixed(6)},${safeLng.toFixed(6)}`);
  const onPickRef = useRef(onPick);
  const onSvcRef = useRef(onServiceableChange);
  const onStopRef = useRef(onSelectCorridorStop);
  onPickRef.current = onPick;
  onSvcRef.current = onServiceableChange;
  onStopRef.current = onSelectCorridorStop;

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MapSearchResult[]>([]);
  const [openResults, setOpenResults] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkInput, setLinkInput] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [outOfBoundsMsg, setOutOfBoundsMsg] = useState("");
  const [spotNickname, setSpotNickname] = useState("");
  const [savingSpot, setSavingSpot] = useState(false);

  function themeBrandColor(): string {
    const el = mapHostRef.current || document.documentElement;
    return getComputedStyle(el).getPropertyValue("--brand").trim() || "#ff733d";
  }

  function applyGeoPayload(data: {
    address?: string;
    short_address?: string;
    display_name?: string;
    lat: number;
    lng: number;
    resolved_city: string | null;
    nearest_city: string | null;
    serviceable: boolean;
    distance_km: number | null;
    degraded?: boolean;
  }) {
    const nextLat = Number(data.lat);
    const nextLng = Number(data.lng);
    lastPickedCoordRef.current = `${nextLat.toFixed(6)},${nextLng.toFixed(6)}`;
    markerRef.current?.setLatLng([nextLat, nextLng]);
    mapRef.current?.setView([nextLat, nextLng], Math.max(mapRef.current.getZoom(), 14), { animate: false });

    const addrText = (data.address || data.short_address || data.display_name || "").trim();
    if (!data.serviceable) {
      const distPart = data.distance_km != null && data.nearest_city
        ? " " + tr("map.outside_dist", "({km} km from {city})", { km: data.distance_km, city: data.nearest_city })
        : "";
      const msg = tr("map.outside", "Outside our 6 serviceable cities{dist} — choose a pin in Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, or Pune, or use a city demo pin.", { dist: distPart });
      setOutOfBoundsMsg(msg);
      onSvcRef.current?.(false);
    } else {
      setOutOfBoundsMsg("");
      onSvcRef.current?.(true);
    }

    onPickRef.current({
      address: addrText || undefined,
      city: data.resolved_city,
      lat: Number(nextLat.toFixed(6)),
      lng: Number(nextLng.toFixed(6)),
      serviceable: Boolean(data.serviceable),
      nearestCity: data.nearest_city,
      distanceKm: data.distance_km,
    });
    if (data.degraded && !addrText) {
      setStatusNote(tr("map.geocoder_offline", "Map geocoder temporarily offline — coordinates updated locally."));
    } else {
      setStatusNote("");
    }
  }

  async function reverseCoordinate(nextLat: number, nextLng: number) {
    setLocating(true);
    setStatusNote(tr("map.looking_up", "Looking up address for dropped pin…"));
    try {
      const resp = await fetch(`/api/location/reverse?lat=${encodeURIComponent(nextLat)}&lng=${encodeURIComponent(nextLng)}`);
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setStatusNote(typeof body?.detail === "string" ? body.detail : tr("map.resolve_failed", "Could not resolve dropped pin."));
        return;
      }
      applyGeoPayload(body);
    } catch {
      setStatusNote(tr("map.offline", "Offline — coordinates updated locally."));
    } finally {
      setLocating(false);
    }
  }

  // Mount Leaflet map once and attach ResizeObserver so <dialog> never shows half/gray tiles.
  useEffect(() => {
    const el = mapHostRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [safeLat, safeLng],
      zoom: 13,
      zoomControl: true,
      attributionControl: true,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });
    L.control.scale({imperial:false}).addTo(map);
    setLoaded(map);

    const pinIcon = L.divIcon({
      className: "twiggyMapPinWrap",
      html: '<span class="twiggyMapPin" aria-hidden="true"></span>',
      iconSize: [26, 26],
      iconAnchor: [13, 24],
    });
    const marker = L.marker([safeLat, safeLng], { draggable: true, icon: pinIcon }).addTo(map);

    map.on("click", (ev: L.LeafletMouseEvent) => {
      marker.setLatLng(ev.latlng);
      void reverseCoordinate(ev.latlng.lat, ev.latlng.lng);
    });
    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      void reverseCoordinate(pos.lat, pos.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    const ro = new ResizeObserver(() => {
      if (!mapRef.current) return;
      try {
        map.invalidateSize({ animate: false });
      } catch {
        /* ignore post-unmount resize */
      }
    });
    ro.observe(el);
    const t = window.setTimeout(() => {
      if (!mapRef.current) return;
      try {
        map.invalidateSize({ animate: false });
      } catch {
        /* ignore post-unmount resize */
      }
    }, 120);

    return () => {
      window.clearTimeout(t);
      ro.disconnect();
      mapRef.current = null;
      markerRef.current = null;
      fenceLayerRef.current?.remove();
      fenceLayerRef.current = null;
      corridorLayerRef.current?.remove();
      corridorLayerRef.current = null;
      try {
        map.stop();
        map.remove();
      } catch {
        /* ignore Leaflet cleanup race */
      }
    };
  }, []);

  // Sync external lat/lng edits cleanly without triggering HTTP calls.
  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (key === lastPickedCoordRef.current) return;
    lastPickedCoordRef.current = key;
    setOutOfBoundsMsg("");
    onSvcRef.current?.(true);
    markerRef.current?.setLatLng([lat, lng]);
    mapRef.current?.setView([lat, lng], Math.max(mapRef.current.getZoom(), 13), { animate: false });
  }, [lat, lng]);

  // Draw or clean up active Area-Fence / Landmark L.circle overlay.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    fenceLayerRef.current?.remove();
    fenceLayerRef.current = null;
    if (!areaFence || !Number.isFinite(areaFence.lat) || !Number.isFinite(areaFence.lng)) return;
    const brand = themeBrandColor();
    const circle = L.circle([areaFence.lat, areaFence.lng], {
      radius: Math.max(200, Number(areaFence.radius_km) * 1000),
      color: brand,
      fillColor: brand,
      fillOpacity: 0.14,
      weight: 2,
      dashArray: areaFence.mode === "landmark" ? "6 4" : undefined,
    }).addTo(map);
    circle.bindTooltip(`${areaFence.label} · ${areaFence.radius_km} km`);
    fenceLayerRef.current = circle;
    map.invalidateSize({ animate: false });
    map.fitBounds(circle.getBounds(), { padding: [18, 18], animate: false, maxZoom: 14 });
  }, [areaFence?.lat, areaFence?.lng, areaFence?.radius_km, areaFence?.label, areaFence?.mode]);

  // Draw or clean up active Corridor L.polyline + clickable on-route restaurant markers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    corridorLayerRef.current?.remove();
    corridorLayerRef.current = null;
    if (!corridor || !corridor.route_polyline?.length) return;

    const brand = themeBrandColor();
    const group = L.layerGroup().addTo(map);
    const poly = L.polyline(corridor.route_polyline, {
      color: brand,
      weight: 4,
      opacity: 0.9,
      dashArray: "8 6",
    }).addTo(group);

    L.circleMarker([corridor.start.lat, corridor.start.lng], {
      radius: 7,
      color: "#ffffff",
      fillColor: brand,
      fillOpacity: 1,
      weight: 2,
    })
      .bindTooltip(tr("map.start", "Start: {label}", { label: corridor.start.label }))
      .addTo(group);

    L.circleMarker([corridor.end.lat, corridor.end.lng], {
      radius: 7,
      color: brand,
      fillColor: "#ffffff",
      fillOpacity: 1,
      weight: 3,
    })
      .bindTooltip(tr("map.destination", "Destination: {label}", { label: corridor.end.label }))
      .addTo(group);

    for (const stop of corridor.restaurants) {
      const m = L.circleMarker([stop.lat, stop.lng], {
        radius: 6,
        color: "#ffffff",
        fillColor: brand,
        fillOpacity: 0.95,
        weight: 2,
      }).addTo(group);
      m.bindTooltip(tr("map.stop_tooltip", "{name} · {km} km detour · {pct}% · {eta} min", { name: stop.name, km: stop.detour_km, pct: stop.route_progress_pct, eta: stop.eta_min }));
      m.on("click", () => onStopRef.current?.(stop.restaurant_id));
    }

    corridorLayerRef.current = group;
    map.invalidateSize({ animate: false });
    const bounds = poly.getBounds();
    corridor.restaurants.forEach((s) => bounds.extend([s.lat, s.lng]));
    map.fitBounds(bounds, { padding: [24, 24], animate: false, maxZoom: 14 });
  }, [JSON.stringify(corridor)]);

  // Debounced live search against /api/location/search (Photon/Nominatim backend proxy).
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setOpenResults(false);
      setActiveIdx(-1);
      return;
    }
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const qs = new URLSearchParams({ q: trimmed });
        if (city) qs.set("city", city);
        const resp = await fetch(`/api/location/search?${qs.toString()}`, { signal: abort.signal });
        if (!resp.ok) {
          setResults([]);
          setOpenResults(false);
          return;
        }
        const payload = await resp.json();
        const items: MapSearchResult[] = Array.isArray(payload?.results) ? payload.results : [];
        setResults(items);
        setOpenResults(items.length > 0);
        setActiveIdx(items.length > 0 ? 0 : -1);
      } catch {
        // Abort or offline
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [query, city]);

  function selectResult(item: MapSearchResult) {
    setQuery(item.short_address || item.display_name);
    setOpenResults(false);
    setActiveIdx(-1);
    applyGeoPayload(item);
  }

  function handleGPS() {
    if (!("geolocation" in navigator)) {
      setStatusNote(tr("map.gps_unavailable", "Browser GPS unavailable here — search an address or drop a pin on the map."));
      return;
    }
    setLocating(true);
    setStatusNote(tr("map.gps_requesting", "Requesting browser GPS fix…"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void reverseCoordinate(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setLocating(false);
        const denied = err.code === 1;
        setStatusNote(
          denied
            ? tr("map.gps_denied", "Location permission denied — search an area or click directly on the map.")
            : tr("map.gps_no_signal", "GPS signal unavailable — search a landmark or drag the pin manually."),
        );
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 },
    );
  }

  async function handleParseLink() {
    const val = linkInput.trim();
    if (!val) return;
    setLocating(true);
    setStatusNote(tr("map.parsing", "Parsing link or coordinates…"));
    try {
      const resp = await fetch("/api/location/parse-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: val }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setStatusNote(typeof body?.detail === "string" ? body.detail : tr("map.invalid_link", "Invalid map link or coordinates."));
        return;
      }
      applyGeoPayload(body);
      setShowLinkBox(false);
      setLinkInput("");
    } catch {
      setStatusNote(tr("map.parse_failed", "Could not parse map link right now."));
    } finally {
      setLocating(false);
    }
  }

  async function submitSpot() {
    const nick = spotNickname.trim();
    if (!nick || !onSaveSpot) return;
    setSavingSpot(true);
    try {
      await onSaveSpot(nick);
      setSpotNickname("");
      setStatusNote(tr("map.spot_saved", "Saved spot \"{name}\" for quick chat & map selection.", { name: nick }));
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : tr("map.spot_save_failed", "Could not save spot."));
    } finally {
      setSavingSpot(false);
    }
  }

  return (
    <div className={"mapPickerWrap" + (compact ? " compact" : "")}>
      {!hideSearch && (
        <div className="mapSearchBox">
          <label className="mapSearchLabel">
            {t("map.search_label", "Search area, street, or landmark")}
            <div className="mapSearchRow">
              <Search size={15} aria-hidden="true" className="mapSearchIcon" />
              <input
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={openResults && results.length > 0}
                aria-controls={listboxId}
                aria-activedescendant={activeIdx >= 0 ? `${listboxId}-${activeIdx}` : undefined}
                placeholder={address ? t("map.search_near", "Search near {address}…", { address: address.slice(0, 38) }) : t("map.search_placeholder", "e.g. Indiranagar, Koramangala, Bandra")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => {
                  if (results.length > 0) setOpenResults(true);
                }}
                onKeyDown={(e) => {
                  if (!openResults || !results.length) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIdx((i) => (i + 1) % results.length);
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIdx((i) => (i <= 0 ? results.length - 1 : i - 1));
                  } else if (e.key === "Enter" && activeIdx >= 0 && results[activeIdx]) {
                    e.preventDefault();
                    selectResult(results[activeIdx]);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpenResults(false);
                  }
                }}
              />
            </div>
          </label>
          {openResults && results.length > 0 && (
            <ul id={listboxId} role="listbox" aria-label={t("map.suggest_aria", "Matching delivery locations")} className="mapSuggestList">
              {results.map((item, idx) => (
                <li
                  key={`${item.lat}-${item.lng}-${idx}`}
                  id={`${listboxId}-${idx}`}
                  role="option"
                  aria-selected={idx === activeIdx}
                  className={"mapSuggestItem" + (idx === activeIdx ? " active" : "")}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectResult(item);
                  }}
                >
                  <MapPin size={14} aria-hidden="true" />
                  <div>
                    <b>{item.short_address || item.display_name}</b>
                    <small style={{ margin: 0 }}>
                      {item.serviceable && item.resolved_city
                        ? t("map.serviceable", "{city} · serviceable", { city: item.resolved_city })
                        : t("map.outside_short", "Outside 6 cities") + (item.nearest_city ? " " + t("map.nearest", "(nearest: {city})", { city: item.nearest_city }) : "")}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div
        ref={mapHostRef}
        className={"mapPickerCanvas" + (compact ? " compact" : "")}
        role="region"
        aria-label={corridor ? t("map.corridor_aria", "Corridor route map") : areaFence ? t("map.fence_aria", "Area fence map") : t("map.pin_aria", "Interactive delivery pin map")}
        title={GOOGLE_MAPS_API_KEY ? t("map.title_google", "Interactive map (Google Maps key detected)") : t("map.title", "Interactive pin picker")}
      />
      <StreetLayer map={loaded}/>

      {!corridor && (
        <div className="pair" style={{ marginBlock: "8px 4px" }}>
          <button type="button" onClick={handleGPS} disabled={locating}>
            <Crosshair size={14} /> {t("map.use_location", "Use my current location")}
          </button>
          <button type="button" onClick={() => setShowLinkBox((x) => !x)}>
            <Link2 size={14} /> {t("map.paste_link", "Paste Maps link / coords")}
          </button>
          {(searching || locating) && <small style={{ margin: 0 }}>{t("common.searching", "Searching…")}</small>}
        </div>
      )}

      {showLinkBox && (
        <div className="customTagRow" style={{ marginTop: "6px" }}>
          <input
            aria-label={t("map.link_aria", "Google Maps link or coordinates")}
            placeholder={t("map.link_placeholder", "Paste Maps URL or 12.9716, 77.5946")}
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleParseLink();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setShowLinkBox(false);
              }
            }}
          />
          <button type="button" onClick={() => void handleParseLink()} disabled={locating}>
            {t("map.apply_pin", "Apply pin")}
          </button>
        </div>
      )}

      {(onSaveSpot || (spots && spots.length > 0)) && (
        <div className="savedSpotsStrip" aria-label={t("map.spots_aria", "Saved informal spot nicknames")}>
          {onSaveSpot && (
            <div className="customTagRow">
              <input
                aria-label={t("map.save_spot_aria", "Save current pin as nickname")}
                placeholder={t("map.spot_placeholder", "Nickname current pin (e.g. College Gate, Hostel)")}
                maxLength={60}
                value={spotNickname}
                onChange={(e) => setSpotNickname(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void submitSpot();
                  }
                }}
              />
              <button
                type="button"
                disabled={savingSpot || !spotNickname.trim()}
                onClick={() => void submitSpot()}
              >
                <BookmarkPlus size={14} /> {t("map.save_spot", "Save spot")}
              </button>
            </div>
          )}
          {spots && spots.length > 0 && (
            <div className="savedSpotChipList">
              {spots.map((sp) => (
                <span className="savedSpotChipWrap" key={sp.id}>
                  <button
                    type="button"
                    className="savedSpotChipBtn"
                    onClick={() => {
                      lastPickedCoordRef.current = `${sp.lat.toFixed(6)},${sp.lng.toFixed(6)}`;
                      markerRef.current?.setLatLng([sp.lat, sp.lng]);
                      mapRef.current?.setView([sp.lat, sp.lng], 14, { animate: false });
                      onApplySpot?.(sp);
                    }}
                  >
                    <MapPin size={12} /> {sp.nickname}
                  </button>
                  {onDeleteSpot && (
                    <button
                      type="button"
                      className="customTagRemove"
                      aria-label={t("map.delete_spot_aria", "Delete spot {name}", { name: sp.nickname })}
                      onClick={() => void onDeleteSpot(sp.id)}
                    >
                      <X size={13} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {outOfBoundsMsg && (
        <div className="unverifiedBanner" role="alert">
          <ShieldAlert size={16} />
          <span>{outOfBoundsMsg}</span>
        </div>
      )}
      {statusNote && !outOfBoundsMsg && (
        <small role="status">{statusNote}</small>
      )}
    </div>
  );
}
