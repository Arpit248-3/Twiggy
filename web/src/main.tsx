import {CityKitchensMap} from "./CityKitchensMap";
import {Tradeoffs,type Trade} from "./Decisions";
import {EtaBandBadge,type EtaBand} from "./EtaBadge";
import { api, Add, ShopBar, useShop, type AreaFence } from "./Shop";
import { CorridorPanel } from "./CorridorPanel";
import { useEffect, useRef, useState, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import VoiceOrbDock from "./VoiceOrb";
import { MotionConfig, motion } from "motion/react";
import {
  ArrowUpRight,
  Clock3,
  Search,
  Soup,
  Star,
  Store,
  X,
  IndianRupee,
  Flame,
  ArrowDown,
  RotateCcw,
  ChevronDown,
  ShieldCheck,
  ChevronRight,
  SlidersHorizontal,
  Info,
  Leaf,
  MapPin,
  Radar,
  Route,
  ShieldAlert,
} from "lucide-react";
import { Header, Hero, Starburst } from "./Hero";
import { applyTheme, initialTheme, type Theme } from "./themes";
import { tiltEvents } from "./interactions";
import { FoodImage, Kitchen } from "./Kitchen";
import { ThemedSelect } from "./ThemedSelect";
import { AnimatedScooter } from "./ThemeAccents";
import "./style.css";
import "./gallery.css";
import "./themes.css";

type Options = { cities: string[]; allergens: string[]; diets: string[]; city_pins?: Record<string, [number, number]> };
export type Dish = {
  name: string;
  id: string;
  veg_type: string;
  price: number;
  spice_level: number;
  eta_min: number;
  eta_band?: EtaBand | null;
  prep_minutes: number;
  rating: number;
  restrictions: string[];
  allergens: string[] | null;
};
export type Menu = {
  restaurant_id: string;
  name: string;
  cuisine: string;
  dishes: Dish[];
  rating: number;
  locality_label?:string;
  distance_km?:number;
  eta_band?:EtaBand;
  distance_from_anchor_km?: number;
  distance_from_landmark_km?: number;
};
type Results = {
  counterfactual_cards?: Trade[];
  suggestion?: Dish;
  reason?:string;
  matches: number;
  restaurant_count: number;
  fastest: number | null;
  cheapest: number | null;
  restaurants: Menu[];
  active_area_fence?: AreaFence | null;
  suggested_radius_km?: number | null;
};

async function request<T>(
  path: string,
  body?: unknown,
  token?: string,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch(path, {
    signal,
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error("Request failed");
  return r.json();
}
const dietNames: Record<string, string> = {
  veg: "Vegetarian",
  nonveg: "All diets",
  eggetarian: "Veg + eggs",
  jain: "Jain",
};

const modes = [
  "Open kitchens",
  "Matching dishes",
  "Lowest price",
  "Quickest ETA",
] as const;
const views = [
  "Kitchens by rating",
  "Dishes by rating",
  "Cheapest first",
  "Fastest first",
];
const icons = [Store, Soup, IndianRupee, Clock3];

function Arrival({ dish }: { dish: Dish }) {
  const fraction =
    dish.eta_min > 0 ? (100 * dish.prep_minutes) / dish.eta_min : 0;
  return (
    <span
      className="arrival"
      title="Estimated delivery · preparation plus travel"
    >
      <svg viewBox="0 0 80 80" aria-hidden="true" fill="none" strokeWidth="5">
        <circle cx="40" cy="40" r="36" stroke="#b997ff" />
        <circle
          cx="40"
          cy="40"
          r="36"
          stroke="#ff9e62"
          pathLength="100"
          strokeDasharray={fraction + " 100"}
        />
      </svg>
      <b>{dish.eta_min} min</b>
      <small>ETA</small>
    </span>
  );
}
function ResultsPanel({
  data,
  city,
  openMenu, viewMap,
  emptyReset,
  mode,
  setMode,
  paused,
}: {
  data: Results;
  city: string;
  openMenu: (k: Menu, id?: string) => void;
  viewMap:(id:string)=>void;
  emptyReset?: () => void;
  mode: number;
  setMode: (n: number) => void;
  paused: boolean;
}) {
  const [limit, setLimit] = useState(12);
  const ref = useRef<HTMLDivElement>(null);
  const dishes = data.restaurants.flatMap((m) =>
    m.dishes.map((d) => ({ m, d })),
  );
  const entries = [
    data.restaurant_count,
    data.matches,
    data.cheapest === null ? "—" : "₹" + data.cheapest,
    data.fastest === null ? "—" : data.fastest + " min",
  ];
  const charts = [
    data.restaurants.map((m) => m.rating),
    data.restaurants.map((m) => m.dishes.length),
    data.restaurants.map((m) => Math.min(...m.dishes.map((d) => d.price))),
    data.restaurants.map((m) => Math.min(...m.dishes.map((d) => d.eta_min))),
  ];
  const units = [
    "kitchen rating",
    "matching dishes",
    "lowest price in rupees",
    "quickest delivery in minutes",
  ];
  const results =
    mode === 0
      ? data.restaurants.map((m) => ({ m, d: null }))
      : dishes.sort((a, b) => {
          const rating = b.d.rating - a.d.rating,
            eta = a.d.eta_min - b.d.eta_min,
            price = a.d.price - b.d.price;
          if (mode === 2) return price || eta || rating;
          if (mode === 3) return eta || price || rating;
          return rating || eta || price;
        });
  const suggested = data.restaurants.find(m=>m.dishes.some(d=>d.id===data.suggestion?.id));
  function select(i: number) {
    setMode(i);
    setLimit(12);
    if (
      (ref.current?.getBoundingClientRect().top ?? 0) > innerHeight * 0.74 ||
      mode === i
    )
      ref.current?.scrollIntoView({
        block: "start",
        behavior: paused ? "instant" : "smooth",
      });
  }
  return (
    <>
      {data.suggestion&&suggested&&<div className="shop"><button onClick={()=>openMenu(suggested,data.suggestion?.id)}>
        Suggested now · {data.suggestion.name} · {data.reason}</button></div>}
      <section className="metrics" aria-label="Live search summary">
        {modes.map((name, i) => {
          const Icon = icons[i],
            vals = charts[i],
            max = Math.max(...vals, 1);
          const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
          const accentPct = Math.max(16, Math.min(100, Math.round((avg * 100) / max)));
          const subtitles = [
            `in ${city || "your city"} · live`,
            "filtered by your rules",
            "lowest single-dish fit",
            "fastest to your pin",
          ];
          return (
            <button
              type="button"
              key={name}
              className={"metric tone" + i}
              onClick={() => select(i)}
              aria-pressed={mode === i}
              aria-controls="results"
              title={views[i]}
              {...tiltEvents}
            >
              <span className="metricTop">
                <span className="icon">
                  <Icon size={21} />
                </span>
                <span>
                  <small>{name}</small>
                  <span className="metricSub">{subtitles[i]}</span>
                </span>
                <ArrowDown className="switch" size={16} />
              </span>
              <span className="metricAccentBar" aria-hidden="true">
                <span className="metricAccentFill" style={{ width: accentPct + "%" }} />
              </span>
              <span className="metricBase">
                <motion.strong
                  key={entries[i]}
                  initial={paused ? false : { y: 6, opacity: 0.5 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.22 }}
                >
                  {entries[i]}
                </motion.strong>
                <span
                  className="bars"
                  aria-hidden="true"
                  title={"Per kitchen, in rating order · " + units[i]}
                >
                  {vals.map((v, k) => (
                    <i
                      key={k}
                      title={
                        data.restaurants[k].name + " · " + units[i] + " · " + v
                      }
                      style={{
                        height: Math.max(8, (v * 100) / max) + "%",
                        animationDelay: k * 0.035 + "s",
                      }}
                    />
                  ))}
                </span>
              </span>
            </button>
          );
        })}
      </section>
      <div id="results" ref={ref} aria-live="polite">
        <div className="resultHead">
          <div>
            <h3>{views[mode]}</h3>
            <span>{results.length}</span>
          </div>
          <small>
            {mode === 0
              ? "Select a kitchen to see its full menu"
              : "Delivery time includes preparation and travel"}
          </small>
        </div>
        {!results.length ? (
          <div className="empty">
            <AnimatedScooter />
            <div>
              <h3>No dishes match these filters</h3>
              <p>
                Try another price, delivery time or search. Your diet and
                allergen choices will stay in place.
              </p>
              {emptyReset ? (
                <button onClick={emptyReset}>
                  <RotateCcw size={15} /> Clear search, spice &amp; time
                </button>
              ) : (
                <button
                  onClick={() => {
                    const input = document.getElementById(
                      "cap",
                    ) as HTMLInputElement;
                    input.focus();
                    input.select();
                  }}
                >
                  Edit price limit
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid" key={mode}>
            {results.slice(0, limit).map(({ m, d }, idx) => (
              <div key={d?.id ?? m.restaurant_id} className="kitchenEntry">
              <motion.button
                type="button"
                className={"store" + (d ? " dishCard" : "")}
                initial={paused ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.3, delay: 0.04 * (idx % 3) }}
                {...tiltEvents}
                onClick={() => openMenu(m, (d ?? m.dishes[0]).id)}
              >
                <span className="topline">
                  <span className="cuisine">{m.cuisine}</span>
                  <span className="toplineRight">
                    {typeof m.distance_from_anchor_km === "number" && (
                      <span className="anchorDistPill">
                        <MapPin size={11} /> {m.distance_from_anchor_km} km
                      </span>
                    )}
                    <span className="rating">
                      <Star size={13} fill="currentColor" />
                      {(d?.rating ?? m.rating).toFixed(1)}
                    </span>
                  </span>
                </span>
                <span className="storeMain">
                  <span className="storeInfo">
                    <b>{d?.name ?? m.name}</b>
                    {!d && (
                      <span className="featuredName">{m.dishes[0].name}</span>
                    )}
                    <span>
                      {d
                        ? m.name
                        : m.dishes.length +
                          " matching " +
                          (m.dishes.length === 1 ? "dish" : "dishes")}
                    </span>
                  </span>
                  <FoodImage
                    dish={d ?? m.dishes[0]}
                    small
                    className="menuArt"
                  />
                  {d && <Arrival dish={d} />}
                </span>
                {!d&&m.locality_label&&<span className="cityLabel"><MapPin size={14}/>{m.locality_label} · {m.distance_km?.toFixed(2)} km
                  <EtaBandBadge band={m.eta_band} compact/></span>}
                <span className="storeBottom">
                  {d ? (
                    <>
                      <b>₹{d.price}</b>
                      <span className="legend prep">
                        Prep {d.prep_minutes}m
                      </span>
                      <span className="legend travel">
                        Travel {d.eta_min - d.prep_minutes}m
                      </span>
                      {d.eta_band && <EtaBandBadge band={d.eta_band} compact />}
                    </>
                  ) : (
                    <>
                      <b>
                        From ₹{Math.min(...m.dishes.map((item) => item.price))}
                      </b>
                      <span>Full menu</span>
                    </>
                  )}
                  <ArrowUpRight size={18} />
                </span>
              </motion.button>
              {!d&&<button className="cityJump" onClick={()=>viewMap(m.restaurant_id)}><MapPin size={14}/> View on Map</button>}
              </div>
            ))}
          </div>
        )}
        {limit < results.length && (
          <button className="more" onClick={() => setLimit(limit + 12)}>
            Show more {mode ? "dishes" : "kitchens"} <ChevronDown size={16} />
          </button>
        )}
      </div>
    </>
  );
}
function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  useLayoutEffect(() => {
    applyTheme(theme);
  }, [theme]);
  const [opts, setOpts] = useState<Options | null>(null);
  const shop = useShop();
  const saved = shop.account?.profile;
  const effectiveSavedCity = shop.cart?.delivery_city || shop.activeRecipient?.city || saved?.city || "";
  const [city, setCity] = useState("");
  const [diet, setDiet] = useState("veg");
  const [avoid, setAvoid] = useState("");
  const [budget, setBudget] = useState("500");
  const [showOnMyWay, setShowOnMyWay] = useState(false);
  const [mapFocus,setMapFocus]=useState<string|null>(null);
  const [ref_type,ref_id]=shop.distanceRef.split(":");
  const budgetEdited=useRef(false);
  const [minutes, setMinutes] = useState("");
  const [spiceFloor,setSpiceFloor]=useState(0);
  const spicy=spiceFloor>0;
  const [query, setQuery] = useState("");
  const [session, setSession] = useState({ key: "", token: "" });
  const [response, setResponse] = useState<{
    key: string;
    data: Results;
  } | null>(null);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<Menu | null>(null);
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const seq = useRef(0);
  const profile = JSON.stringify(
    saved
      ? {
          ...saved,
          city: effectiveSavedCity || saved.city,
          diet: shop.cart?.diet ?? saved.diet,
          allergens: shop.cart?.allergens ?? saved.allergens,
          custom_allergens: shop.cart?.custom_allergens ?? saved.custom_allergens ?? [],
          dislikes: shop.dislikes,
        }
      : {
          diet,
          allergens: avoid ? [avoid] : [],
          city,
          budget: budget ? Number(budget) : undefined,
        },
  );
  const filters = JSON.stringify({
    ...(saved?{ref_type,ref_id}:{}),
    time_preference: !!saved,
    query: query.trim(),
    max_price: budget ? Number(budget) : null,
    max_eta_min: minutes ? Number(minutes) : null,
    spice_min: spiceFloor,
  });
  const fenceKey = shop.areaFence
    ? `${shop.areaFence.city}:${shop.areaFence.label}:${shop.areaFence.lat}:${shop.areaFence.lng}:${shop.areaFence.radius_km}:${shop.areaFence.mode}`
    : "";
  const key = profile + filters + (shop.cart?.version??"") + fenceKey + shop.revision;
  const data = response?.key === key ? response.data : null;
  useEffect(() => {
    request<Options>("/api/options")
      .then((o) => {
        setOpts(o);
        setCity(current=>current||o.cities[0]);
      })
      .catch(() => setError("The menu is unavailable."));
  }, []);
  useEffect(() => {
    if (!saved) return;
    setCity(effectiveSavedCity || saved.city); setDiet(shop.cart?.diet ?? saved.diet); setAvoid("");
    if(!budgetEdited.current)setBudget(String(shop.cart?.budget??saved.budget));
  }, [JSON.stringify(saved), effectiveSavedCity, shop.cart?.diet,shop.cart?.budget]);
  useEffect(()=>{
    if (!city || shop.account===undefined) return;
    if(saved){setSession({key:profile,token:""});return}
    setError("");
    let live = true;
    const timer = setTimeout(() => {
      request<{ token: string }>("/api/guest", JSON.parse(profile))
        .then((a) => {
          if (live) setSession({ key: profile, token: a.token });
        })
        .catch(() => {
          if (live) setError("Could not start a fresh preview.");
        });
    }, 100);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [profile,city,shop.account===undefined]);
  useEffect(() => {
    if (session.key !== profile || !city || (saved&&!shop.cart)) return;
    const pending=new AbortController();
    let live = true;
    setError("");
    const timer = setTimeout(() => {
      request<Results>("/api/browse", JSON.parse(filters), session.token,pending.signal)
        .then((data) => {
          if (live) {
            setResponse({ key, data });
            if (saved && !shop.areaFence && data.active_area_fence) {
              shop.setAreaFence(data.active_area_fence);
            }
          }
        })
        .catch(() => {
          if (live)
            setError(
              "Could not read the latest menu. Your session may have expired.",
            );
        });
    }, 180);
    return () => {
      pending.abort();
      live = false;
      clearTimeout(timer);
    };
  }, [session, key, city]);

  const [mode, setMode] = useState(0);
  const [selected, setSelected] = useState("");
  function prefersStill() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    try {
      return localStorage.getItem("twiggy-still") === "yes";
    } catch {
      return false;
    }
  }
  const [paused, setPaused] = useState(prefersStill);
  useLayoutEffect(() => {
    const target = document.getElementById("explore")!;
    const before = target.getBoundingClientRect().top;
    document.documentElement.dataset.motion = paused ? "off" : "on";
    if (before <= window.innerHeight * 0.55) {
      const delta = target.getBoundingClientRect().top - before;
      if (delta) window.scrollBy({ top: delta, behavior: "instant" });
    }
  }, [paused]);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    function change() {
      setPaused(prefersStill());
    }
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  function toggleMotion() {
    try {
      localStorage.setItem("twiggy-still", paused ? "no" : "yes");
    } catch {
      /* With storage disabled keep the setting for this tab. */
    }
    setPaused(!paused);
  }
  function clearSearch() {
    setQuery("");
    setMinutes("");
    setSpiceFloor(0);
  }
  async function openMenu(m?: Menu, dishId = "") {
    setSelected(dishId);
    if(saved&&dishId)void api("ml/feedback",{dish_id:dishId,event:"view"}).catch(()=>setMessage("Could not save your taste feedback."));
    if (dialog.current) dialog.current.scrollTop = 0;
    const id = ++seq.current;
    setDetail(null);
    setMessage(m ? "Reading the full menu…" : "");
    dialog.current?.showModal();
    if (!m) return;
    try {
      const menu = await request<Menu>(
        "/api/menu/" + encodeURIComponent(m.restaurant_id),
        undefined,
        session.token,
      );
      if (seq.current === id) {
        setMessage("");
        setDetail(menu);
      }
    } catch {
      if (seq.current === id)
        setMessage(
          "Menu unavailable. Close and retry, or refresh your session.",
        );
    }
  }
  return (
    <MotionConfig reducedMotion={paused ? "always" : "never"}>
      <div id="top" />
      <div className="ambience" aria-hidden="true" />
      <Header
        cities={opts?.cities || []}
        city={city}
        choose={saved?()=>shop.open("Profile"):setCity}
        about={() => openMenu()}
        paused={paused}
        toggle={toggleMotion}
        theme={theme}
        chooseTheme={setTheme}
      />
      <main>
        <Hero
          theme={theme}
          key={theme}
          paused={paused}
          about={() => openMenu()}
          onAskGenie={(prompt) => shop.askGenie(prompt)}
        />
        <section id="explore" className="shell">
          {opts&&<ShopBar shop={shop} opts={opts} theme={theme}/>}
          <div className="sectionHead">
            <h2>
              On the <em>menu</em>
              <Starburst />
            </h2>
            <span>
              <i />
              {city || "Loading"} · Sample catalogue
            </span>
          </div>
          {saved && shop.areaFence && shop.areaFence.city === (effectiveSavedCity || saved.city) && (
            <div className="exploreFenceBar" role="region" aria-label="Active area filter in Explore">
              <div className="areaFencePill" data-chip="explore-area-fence">
                <span className="areaFenceMainBtn">
                  <Radar size={13} />
                  {shop.areaFence.mode === "landmark" ? "Near" : "Area"} · {shop.areaFence.label} ({shop.areaFence.radius_km} km)
                </span>
                <div className="radiusSwitchGroup" role="group" aria-label="Explore radius options">
                  {Array.from(new Set([2.5, ...(shop.areaFence.mode === "landmark" || data?.suggested_radius_km === 3.5 ? [3.5] : []), 4, 6])).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={"radiusBtn" + (Math.abs(shop.areaFence!.radius_km - r) < 0.05 ? " active" : "")}
                      aria-pressed={Math.abs(shop.areaFence!.radius_km - r) < 0.05}
                      onClick={() => void shop.setOrResizeAreaFence({ action: "resize", radius_km: r })}
                    >
                      {r} km
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="areaFenceClearBtn"
                  aria-label="Clear Explore area fence"
                  onClick={() => void shop.setOrResizeAreaFence({ action: "clear" })}
                >
                  <X size={13} /> Clear
                </button>
              </div>
            </div>
          )}
          <div className="filters">
            <label className="search">
              <Search size={19} />
              <input
                type="search"
                placeholder="Dish, cuisine or kitchen"
                maxLength={90}
                aria-label="Search menus"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="pick">
              <ThemedSelect
                label="Diet"
                disabled={!!saved}
                value={saved ? shop.cart?.diet ?? saved.diet : diet}
                onChange={setDiet}
                options={(opts?.diets || []).map((d) => ({
                  value: d,
                  label: dietNames[d] || d,
                  icon: <Leaf size={14} />,
                }))}
              />
            </div>
            <div className="pick">
              <ThemedSelect
                label="Exclude allergen"
                disabled={!!saved}
                value={avoid}
                onChange={setAvoid}
                options={[
                  {
                    value: "",
                    label: saved
                      ? [
                          ...(shop.cart?.allergens ?? saved.allergens),
                          ...(shop.cart?.custom_allergens ?? saved.custom_allergens ?? []),
                          ...(shop.dislikes || []).filter((d) => d.enabled).map((d) => d.term),
                        ].join(", ") || "No exclusions"
                      : "Allergens",
                  },
                  ...(opts?.allergens || []).map((a) => ({
                    value: a,
                    label: "No " + a.replaceAll("_", " "),
                    icon: <ShieldAlert size={14} />,
                  })),
                ]}
              />
            </div>
            <label className="price">
              Up to ₹
              <input
                id="cap"
                aria-label="Maximum price"
                type="number"
                inputMode="numeric"
                placeholder="500"
                min="0"
                value={budget}
                onChange={(e) => {
                  const x = e.target.value;
                  if (/^\d{0,5}$/.test(x)){budgetEdited.current=true;setBudget(x)}
                }}
              />
            </label>
            <div className="pick">
              <ThemedSelect
                label="Maximum ETA"
                value={minutes}
                onChange={setMinutes}
                options={[
                  { value: "", label: "Any ETA" },
                  ...Array.from(new Set([15, 20, 25, 30, 40, 45, 60,...(minutes?[Number(minutes)]:[])])).map((t) => ({
                    value: String(t),
                    label: `≤ ${t} min`,
                    icon: <Clock3 size={14} />,
                  })),
                ]}
              />
            </div>
            <button
              type="button"
              className="heat"
              aria-pressed={spicy}
              onClick={() => setSpiceFloor(spicy?0:4)}
            >
              <Flame size={17} />
              Spicy {spiceFloor||4}+
            </button>
            {saved && (
              <button
                type="button"
                className={"corridorToggleBtn" + (showOnMyWay ? " active" : "")}
                aria-expanded={showOnMyWay}
                onClick={() => setShowOnMyWay((x) => !x)}
              >
                <Route size={17} />
                On My Way
              </button>
            )}
          </div>
          <div className="shop cityControls">
            <div role="radiogroup" aria-label="Kitchen view">
              <label><input type="radio" name="kitchenView" checked={mapFocus===null} onChange={()=>setMapFocus(null)}/>List</label>
              <label><input type="radio" name="kitchenView" checked={mapFocus!==null} onChange={()=>setMapFocus("")}/>City Map</label>
            </div>
            {saved&&<label>Distance from
              <ThemedSelect label="Distance from" value={shop.distanceRef} onChange={shop.setDistanceRef}
                options={[{value:"current",label:"My Location / Home"},
                  ...shop.recipients.map(r=>({value:"recipient:"+r.id,label:(r.nickname||r.recipient_name)+" · "+r.city})),
                  ...shop.spots.map(s=>({value:"spot:"+s.id,label:s.nickname+" · "+s.city}))]}/>
            </label>}
            {ref_id&&<small>Comparison only. Checkout uses your delivery pin.</small>}
          </div>
          {saved && showOnMyWay && (
            <div className="exploreCorridorWrap">
              <CorridorPanel
                shop={shop}
                onInspectRestaurant={(rid) => {
                  void openMenu({
                    restaurant_id: rid,
                    name: "Kitchen",
                    cuisine: "",
                    dishes: [],
                    rating: 0,
                  });
                }}
              />
            </div>
          )}
          {saved&&!!data?.counterfactual_cards?.length&&<div className="shop">
            <Tradeoffs cards={data.counterfactual_cards} shop={shop} onApply={p=>{
              if(p.budget!=null)setBudget(String(p.budget));
              if(p.minutes!=null)setMinutes(String(p.minutes));
              if(p.spice_min!=null)setSpiceFloor(p.spice_min)
            }}/>
          </div>}
          {error ? (
            <div className="notice" role="alert">
              {error} <button onClick={() => location.reload()}>Reload</button>
            </div>
          ) : mapFocus!==null && session.key===profile ? (
            <CityKitchensMap key={effectiveSavedCity+city+shop.revision} token={session.token} refKey={shop.distanceRef} focus={mapFocus} openMenu={openMenu}/>
          ) : data ? (
            <ResultsPanel
              data={data}
              city={city}
              openMenu={openMenu}
              viewMap={id=>{setMapFocus(id);document.querySelector(".cityControls")?.scrollIntoView({block:"start"})}}
              emptyReset={minutes || spicy || query ? clearSearch : undefined}
              mode={mode}
              setMode={setMode}
              paused={paused}
            />
          ) : (
            <div className="pending" role="status">
              <div className="metrics">
                <i />
                <i />
                <i />
                <i />
              </div>
              Checking the current menu…
            </div>
          )}
        </section>
        <footer className="shell">
          <Info size={17} />
          <span>
            Dish prices in rupees · ETA uses your saved pin or a guest demo pin
            · Illustrations represent dish types and may differ from actual
            portions. Allergen labels come from the sample data. Kitchen
            cross-contact is unknown.
          </span>
        </footer>
      </main>
      <dialog
        className={detail ? "kitchenDialog" : "infoDialog"}
        ref={dialog}
        aria-label="Menu details"
        onClose={() => {
          seq.current++;
          setDetail(null);
          setSelected("");
        }}
        onClick={(e) => {
          if (e.target !== e.currentTarget) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            e.currentTarget.close();
        }}
      >
        <div className="dialogHead">
          <h2>{detail?.name || (message ? "Menu" : "How it works")}</h2>
          <button
            className="round"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        <div className="dialogBody">
          {message ? (
            <p role="status">{message}</p>
          ) : detail ? (
            <Kitchen menu={detail} startId={selected} paused={paused} action={saved?(d)=><Add key={d.id} dish={d} shop={shop}/>:undefined} />
          ) : (
            <div className="about">
              <div {...tiltEvents}>
                <SlidersHorizontal />
                <p>
                  <b>Set your preferences</b>Pick a city, a diet and one
                  allergen to exclude. Set a maximum per-dish price and delivery
                  time.
                </p>
              </div>
              <div {...tiltEvents}>
                <ArrowDown />
                <p>
                  <b>Choose a view</b>Use the four cards to browse kitchens or
                  dishes, or sort by price or time. The little bars compare the
                  matching kitchens in rating order.
                </p>
              </div>
              <div {...tiltEvents}>
                <ShieldCheck />
                <p>
                  <b>Check the details</b>Open a dish, zoom in, then scroll to
                  the full menu. Select any row to see its illustration and
                  restrictions. Cross-contact is unknown.
                </p>
              </div>
              <p>
                Guests can browse menus without saving a profile. Sign in to save multiple
                exclusions, a delivery address and a basket limit. The price filter
                applies per dish.
              </p>
              <a
                className="cta"
                href="#explore"
                onClick={() => dialog.current?.close()}
              >
                Browse dishes <ChevronRight size={18} />
              </a>
            </div>
          )}
        </div>
      </dialog>
      <VoiceOrbDock shop={shop} paused={paused} />
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
