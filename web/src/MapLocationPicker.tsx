import { useEffect, useId, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Link2, MapPin, Search, ShieldAlert } from "lucide-react";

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

interface MapLocationPickerProps {
  address: string;
  city: string;
  lat: number;
  lng: number;
  compact?: boolean;
  onPick: (pick: MapPick) => void;
  onServiceableChange?: (serviceable: boolean) => void;
}

export function MapLocationPicker({
  address,
  city,
  lat,
  lng,
  compact = false,
  onPick,
  onServiceableChange,
}: MapLocationPickerProps) {
  const safeLat = Number.isFinite(lat) ? lat : 12.9716;
  const safeLng = Number.isFinite(lng) ? lng : 77.5946;

  const listboxId = useId();
  const mapHostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const lastPickedCoordRef = useRef<string>(`${safeLat.toFixed(6)},${safeLng.toFixed(6)}`);
  const onPickRef = useRef(onPick);
  const onSvcRef = useRef(onServiceableChange);
  onPickRef.current = onPick;
  onSvcRef.current = onServiceableChange;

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
    mapRef.current?.setView([nextLat, nextLng], Math.max(mapRef.current.getZoom(), 14), { animate: true });

    const addrText = (data.address || data.short_address || data.display_name || "").trim();
    if (!data.serviceable) {
      const distPart = data.distance_km != null && data.nearest_city
        ? ` (${data.distance_km} km from ${data.nearest_city})`
        : "";
      const msg = `Outside our 6 serviceable cities${distPart} — choose a pin in Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, or Pune, or use a city demo pin.`;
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
      setStatusNote("Map geocoder temporarily offline — coordinates updated locally.");
    } else {
      setStatusNote("");
    }
  }

  async function reverseCoordinate(nextLat: number, nextLng: number) {
    setLocating(true);
    setStatusNote("Looking up address for dropped pin…");
    try {
      const resp = await fetch(`/api/location/reverse?lat=${encodeURIComponent(nextLat)}&lng=${encodeURIComponent(nextLng)}`);
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setStatusNote(typeof body?.detail === "string" ? body.detail : "Could not resolve dropped pin.");
        return;
      }
      applyGeoPayload(body);
    } catch {
      setStatusNote("Offline — coordinates updated locally.");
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
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);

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
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);
    const t = window.setTimeout(() => map.invalidateSize({ animate: false }), 120);

    return () => {
      window.clearTimeout(t);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sync external lat/lng edits (e.g. "Use city demo pin" or manual coordinate input) cleanly without triggering HTTP calls.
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
      setStatusNote("Browser GPS unavailable here — search an address or drop a pin on the map.");
      return;
    }
    setLocating(true);
    setStatusNote("Requesting browser GPS fix…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void reverseCoordinate(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setLocating(false);
        const denied = err.code === 1;
        setStatusNote(
          denied
            ? "Location permission denied — search an area or click directly on the map."
            : "GPS signal unavailable — search a landmark or drag the pin manually.",
        );
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 },
    );
  }

  async function handleParseLink() {
    const val = linkInput.trim();
    if (!val) return;
    setLocating(true);
    setStatusNote("Parsing link or coordinates…");
    try {
      const resp = await fetch("/api/location/parse-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: val }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setStatusNote(typeof body?.detail === "string" ? body.detail : "Invalid map link or coordinates.");
        return;
      }
      applyGeoPayload(body);
      setShowLinkBox(false);
      setLinkInput("");
    } catch {
      setStatusNote("Could not parse map link right now.");
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className={"mapPickerWrap" + (compact ? " compact" : "")}>
      <div className="mapSearchBox">
        <label className="mapSearchLabel">
          Search area, street, or landmark
          <div className="mapSearchRow">
            <Search size={15} aria-hidden="true" className="mapSearchIcon" />
            <input
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={openResults && results.length > 0}
              aria-controls={listboxId}
              aria-activedescendant={activeIdx >= 0 ? `${listboxId}-${activeIdx}` : undefined}
              placeholder={address ? `Search near ${address.slice(0, 38)}…` : "e.g. Indiranagar, Koramangala, Bandra"}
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
          <ul id={listboxId} role="listbox" aria-label="Matching delivery locations" className="mapSuggestList">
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
                      ? `${item.resolved_city} · serviceable`
                      : `Outside 6 cities${item.nearest_city ? ` (nearest: ${item.nearest_city})` : ""}`}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        ref={mapHostRef}
        className={"mapPickerCanvas" + (compact ? " compact" : "")}
        role="region"
        aria-label="Interactive delivery pin map"
        title={GOOGLE_MAPS_API_KEY ? "Interactive map (Google Maps key detected)" : "Interactive OpenStreetMap pin picker"}
      />

      <div className="pair" style={{ marginBlock: "8px 4px" }}>
        <button type="button" onClick={handleGPS} disabled={locating}>
          <Crosshair size={14} /> Use my current location
        </button>
        <button type="button" onClick={() => setShowLinkBox((x) => !x)}>
          <Link2 size={14} /> Paste Maps link / coords
        </button>
        {(searching || locating) && <small style={{ margin: 0 }}>Searching…</small>}
      </div>

      {showLinkBox && (
        <div className="customTagRow" style={{ marginTop: "6px" }}>
          <input
            aria-label="Google Maps link or coordinates"
            placeholder="Paste Maps URL or 12.9716, 77.5946"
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
            Apply pin
          </button>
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
