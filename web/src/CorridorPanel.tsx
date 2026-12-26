import { useEffect, useState, type FormEvent } from "react";
import { Compass, Crosshair, MapPin, Navigation, Route, Star, UtensilsCrossed } from "lucide-react";
import { api, type CorridorSearchResult, type Shop } from "./Shop";
import { ThemedSelect } from "./ThemedSelect";
import { MapLocationPicker } from "./MapLocationPicker";
import { tr, useT, useTNode } from "./i18n";

interface CorridorPanelProps {
  shop: Shop;
  compact?: boolean;
  initialResult?: CorridorSearchResult | null;
  onInspectRestaurant?: (restaurantId: string) => void;
}

const WIDTH_OPTIONS = [1, 1.5, 2.5] as const;

export function CorridorPanel({
  shop,
  compact = false,
  initialResult = null,
  onInspectRestaurant,
}: CorridorPanelProps) {
  const t = useT();
  const tn = useTNode();
  const activeCity = shop.cart?.city || shop.account?.profile.city || "Bengaluru";
  const homePin = shop.account?.profile;
  const citySpots = shop.spots.filter((s) => s.city === activeCity);

  const [startLabel, setStartLabel] = useState("");
  const [startCoords, setStartCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [startSpotId, setStartSpotId] = useState("");
  const [destChoice, setDestChoice] = useState("home");
  const [widthKm, setWidthKm] = useState<number>(1.5);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CorridorSearchResult | null>(initialResult);

  useEffect(() => {
    if (initialResult) setResult(initialResult);
  }, [initialResult]);

  function handleGPSStart() {
    if (!("geolocation" in navigator)) {
      setError(tr("corridor.gps_unavailable", "Browser GPS unavailable — enter an area name or choose a saved spot."));
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const rev = await fetch(
            `/api/location/reverse?lat=${encodeURIComponent(pos.coords.latitude)}&lng=${encodeURIComponent(pos.coords.longitude)}`,
          ).then((r) => r.json());
          setStartCoords({ lat: Number(rev.lat ?? pos.coords.latitude), lng: Number(rev.lng ?? pos.coords.longitude) });
          setStartLabel(rev.address || "Current GPS Pin");
          setStartSpotId("");
        } catch {
          setStartCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setStartLabel("Current GPS Pin");
          setStartSpotId("");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setError(tr("corridor.gps_denied", "Location permission denied or unavailable — enter an area name or pick a saved spot."));
      },
      { enableHighAccuracy: false, timeout: 6000 },
    );
  }

  async function runSearch(e?: FormEvent) {
    e?.preventDefault();
    setError("");
    const pickedSpot = citySpots.find((s) => s.id === startSpotId);
    const startPayload = pickedSpot
      ? { lat: pickedSpot.lat, lng: pickedSpot.lng, label: pickedSpot.nickname }
      : startCoords
        ? { lat: startCoords.lat, lng: startCoords.lng, label: startLabel.trim() || "Start Pin" }
        : { label: startLabel.trim() };

    if (!pickedSpot && !startCoords && !startLabel.trim()) {
      setError(tr("corridor.need_start", "Choose a start area, GPS pin, or saved spot first."));
      return;
    }

    const destSpot = destChoice !== "home" ? citySpots.find((s) => s.id === destChoice) : undefined;
    const endPayload = destSpot ? { lat: destSpot.lat, lng: destSpot.lng, label: destSpot.nickname } : null;

    setLoading(true);
    try {
      const res = await api<CorridorSearchResult>("location/corridor-search", {
        start: startPayload,
        end: endPayload,
        corridor_width_km: widthKm,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("corridor.route_failed", "Could not compute corridor route."));
    } finally {
      setLoading(false);
    }
  }

  const mapLat = result?.start.lat ?? startCoords?.lat ?? homePin?.lat ?? 12.9716;
  const mapLng = result?.start.lng ?? startCoords?.lng ?? homePin?.lng ?? 77.5946;

  return (
    <section className={"corridorPanel" + (compact ? " compact" : "")} aria-label={t("corridor.aria", "On My Way Home corridor search")}>
      <div className="corridorHead">
        <div className="pair" style={{ marginBlock: 0 }}>
          <Route size={16} aria-hidden="true" />
          <b>{t("corridor.title", "On My Way · Route Search")}</b>
        </div>
        <span className="mlGuardBadge">{activeCity}</span>
      </div>

      <form className="corridorForm" onSubmit={(e) => void runSearch(e)}>
        <div className="corridorFieldGroup">
          <label>
            {t("corridor.start_label", "Start point (Search, GPS, or Saved Spot)")}
            <input
              type="text"
              placeholder={t("corridor.start_placeholder", "e.g. Indiranagar or {spot}", { spot: citySpots[0]?.nickname || t("corridor.area_landmark", "area / landmark") })}
              value={startLabel}
              maxLength={140}
              onChange={(e) => {
                setStartLabel(e.target.value);
                setStartCoords(null);
                setStartSpotId("");
              }}
            />
          </label>
          <div className="pair" style={{ marginBlock: "6px 0" }}>
            <button type="button" onClick={handleGPSStart} disabled={locating || loading}>
              <Crosshair size={14} /> {locating ? t("corridor.locating", "Locating…") : t("corridor.gps_start", "GPS Start")}
            </button>
            {citySpots.length > 0 && (
              <div style={{ flex: 1, minWidth: "160px" }}>
                <ThemedSelect
                  label={t("corridor.saved_spot_aria", "Start from saved spot")}
                  value={startSpotId}
                  placeholder={t("corridor.saved_spot_placeholder", "Or pick saved spot…")}
                  onChange={(id) => {
                    setStartSpotId(id);
                    const sp = citySpots.find((x) => x.id === id);
                    if (sp) {
                      setStartLabel(sp.nickname);
                      setStartCoords({ lat: sp.lat, lng: sp.lng });
                    }
                  }}
                  options={citySpots.map((sp) => ({
                    value: sp.id,
                    label: sp.nickname,
                    icon: <MapPin size={13} />,
                  }))}
                />
              </div>
            )}
          </div>
        </div>

        <div className="pair" style={{ alignItems: "flex-end" }}>
          <label style={{ flex: 1, minWidth: "160px" }}>
            {t("corridor.destination", "Destination")}
            <ThemedSelect
              label={t("corridor.destination_aria", "Corridor destination")}
              value={destChoice}
              onChange={setDestChoice}
              options={[
                {
                  value: "home",
                  label: t("corridor.home", "Home ({place})", { place: homePin?.address?.slice(0, 24) || activeCity }),
                  icon: <Navigation size={13} />,
                },
                ...citySpots.map((sp) => ({
                  value: sp.id,
                  label: sp.nickname,
                  icon: <MapPin size={13} />,
                })),
              ]}
            />
          </label>

          <div className="corridorWidthGroup" role="group" aria-label={t("corridor.width", "Corridor width")}>
            <small style={{ margin: "0 0 4px", fontWeight: 600 }}>{t("corridor.width", "Corridor width")}</small>
            <div className="radiusSwitchGroup">
              {WIDTH_OPTIONS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={"radiusBtn" + (widthKm === w ? " active" : "")}
                  aria-pressed={widthKm === w}
                  onClick={() => setWidthKm(w)}
                >
                  {t("unit.km", "{n} km", { n: w })}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pair" style={{ marginBlock: "8px 0" }}>
          <button type="submit" className="solid" disabled={loading}>
            <Compass size={15} /> {loading ? t("corridor.finding", "Finding on-route kitchens…") : t("corridor.find", "Find kitchens on my way")}
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" style={{ marginTop: "8px" }}>
          {error}
        </p>
      )}

      {result && (
        <div className="corridorResultsWrap">
          <div className="corridorSummaryBar" role="status">
            <span>
              {result.restaurant_count === 1
                ? tn("corridor.result_one", "{n} open kitchen ({dishes} dishes) within {km} km of {start} → {end}", { n: <b>{result.restaurant_count}</b>, dishes: result.matches, km: <b>{result.corridor_width_km}</b>, start: result.start.label, end: result.end.label })
                : tn("corridor.result_other", "{n} open kitchens ({dishes} dishes) within {km} km of {start} → {end}", { n: <b>{result.restaurant_count}</b>, dishes: result.matches, km: <b>{result.corridor_width_km}</b>, start: result.start.label, end: result.end.label })}
            </span>
          </div>

          <MapLocationPicker
            compact
            hideSearch
            address={result.start.label}
            city={result.city}
            lat={mapLat}
            lng={mapLng}
            corridor={{
              start: result.start,
              end: result.end,
              route_polyline: result.route_polyline,
              restaurants: result.restaurants,
            }}
            onSelectCorridorStop={(rid) => onInspectRestaurant?.(rid)}
            onPick={() => {}}
          />

          {result.restaurants.length === 0 ? (
            <p className="corridorEmpty">
              {t("corridor.none", "No eligible open kitchens matched your diet, exclusions, budget, and deadline along this {km} km corridor. Try widening to 2.5 km.", { km: result.corridor_width_km })}
            </p>
          ) : (
            <div className="corridorStopsList">
              {result.restaurants.map((stop) => (
                <article key={stop.restaurant_id} className="corridorStopCard">
                  <div className="corridorStopTop">
                    <div>
                      <b>{stop.name}</b>
                      <small style={{ margin: 0 }}>
                        {stop.cuisine} · {stop.locality_label}
                      </small>
                    </div>
                    <span className="rating">
                      <Star size={12} fill="currentColor" /> {stop.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="corridorMetaRow">
                    <span className="outletBadge">{t("corridor.detour", "{km} km detour", { km: stop.detour_km })}</span>
                    <span className="outletBadge">{t("corridor.along", "{pct}% along route", { pct: stop.route_progress_pct })}</span>
                    <span className="outletBadge">{t("corridor.eta", "~{n} min ETA", { n: stop.eta_min })}</span>
                  </div>
                  {stop.top_dishes.length > 0 && (
                    <div className="corridorDishesRow">
                      {stop.top_dishes.slice(0, 2).map((d) => (
                        <small key={d.id} style={{ margin: 0 }}>
                          {d.name} · ₹{d.price}
                        </small>
                      ))}
                    </div>
                  )}
                  <div className="pair" style={{ marginBlock: "6px 0" }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (onInspectRestaurant) onInspectRestaurant(stop.restaurant_id);
                        else shop.askGenie(`Show menu for ${stop.name}`);
                      }}
                    >
                      <UtensilsCrossed size={14} /> {t("corridor.inspect_menu", "Inspect menu ({n})", { n: stop.eligible_dish_count })}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
