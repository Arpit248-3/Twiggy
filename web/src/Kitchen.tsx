import { useRef, useState, useEffect, type PointerEvent as P } from "react";
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flame,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Star,
  X,
} from "lucide-react";
import type { Dish, Menu } from "./main";
import { EtaBandBadge } from "./EtaBadge";
import { tiltEvents } from "./interactions";
import { useT } from "./i18n";

/** The v1 menu can append both a regional label and a serving size. */
export function foodUrl(name: string, small = false) {
  const slug = name
    .toLowerCase()
    .split("(", 1)[0]
    .trim()
    .replace(/[^a-z0-9]+/g, "-");
  return "/assets/" + (small ? "thumb" : "food") + "/" + slug + ".webp";
}
export function FoodImage({
  dish,
  small = false,
  className = "",
}: {
  dish: Dish;
  small?: boolean;
  className?: string;
}) {
  const src = foodUrl(dish.name, small);
  const [failed, fail] = useState("");
  const t = useT();
  if (failed === src)
    return (
      <span className={"artMissing " + className}>
        {t("kitchen.art_missing", "Illustration unavailable")}
      </span>
    );
  return (
    <img
      key={src}
      className={className}
      src={src}
      alt={small ? "" : t("kitchen.art_alt", "{dish} illustration", { dish: dish.name })}
      loading={small ? "lazy" : "eager"}
      draggable={false}
      onError={() => fail(src)}
    />
  );
}
function Zoom({
  dish,
  expand,
  big = false,
  paused,
}: {
  dish: Dish;
  expand?: () => void;
  big?: boolean;
  paused: boolean;
}) {
  const t = useT();
  const [zoom, setZoom] = useState(1);
  const [hover, setHover] = useState(false);
  const pct = (v: number) => Math.min(100, Math.max(0, v));
  const lens = useRef<HTMLButtonElement>(null);
  const origin = useRef({ x: 50, y: 50 });
  const drag = useRef<{
    x: number;
    y: number;
    startX: number;
    startY: number;
  } | null>(null);
  const moved = useRef(false);
  function center(x = 50, y = 50) {
    origin.current = { x: pct(x), y: pct(y) };
    lens.current?.style.setProperty("--cx", pct(x) + "%");
    lens.current?.style.setProperty("--cy", pct(y) + "%");
  }
  function adjust(x: number) {
    setZoom(Math.max(1, Math.min(3, x)));
    setHover(false);
    center();
  }
  function move(e: P<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.pointerType === "mouse") {
      center(
        (100 * (e.clientX - r.left)) / r.width,
        (100 * (e.clientY - r.top)) / r.height,
      );
    } else if (drag.current && zoom > 1) {
      const { x, y, startX, startY } = drag.current;
      if (Math.hypot(e.clientX - x, e.clientY - y) > 4) moved.current = true;
      center(
        startX - (100 * (e.clientX - x)) / r.width / (zoom - 1),
        startY - (100 * (e.clientY - y)) / r.height / (zoom - 1),
      );
    }
  }
  return (
    <div
      className={"viewer" + (big ? " big" : "")}
      data-zoom={zoom}
      data-hover={hover ? "yes" : "no"}
      onKeyDown={(e) => {
        if (e.key === "+" || e.key === "=") adjust(zoom + 0.5);
        if (e.key === "-") adjust(zoom - 0.5);
        if (e.key === "0") adjust(1);
      }}
    >
      <button
        ref={lens}
        className="lens"
        aria-label={zoom > 1 ? t("kitchen.zoom_reset_aria", "Return to original size") : t("kitchen.magnify_aria", "Magnify dish")}
        onPointerMove={move}
        onPointerDown={(e) => {
          moved.current = false;
          if (e.pointerType !== "mouse" && zoom > 1) {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              startX: origin.current.x,
              startY: origin.current.y,
            };
          }
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
          moved.current = true;
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse" && !paused) setHover(true);
        }}
        onPointerLeave={() => {
          setHover(false);
          if (zoom === 1) center();
        }}
        onClick={() => {
          if (moved.current) {
            moved.current = false;
            return;
          }
          if (zoom !== 1) adjust(1);
          else setZoom(2);
        }}
        style={{
          touchAction: zoom > 1 ? "none" : "pan-y pinch-zoom",
          cursor: zoom > 1 ? "zoom-out" : "zoom-in",
        }}
      >
        <span
          className="glass"
          style={{
            transform: "scale(" + (zoom === 1 && hover ? 1.35 : zoom) + ")",
          }}
        >
          <FoodImage dish={dish} />
        </span>
      </button>
      {expand && (
        <button
          className="expand"
          aria-label={t("kitchen.enlarge_aria", "Enlarge illustration")}
          onClick={expand}
        >
          <Maximize2 size={17} />
        </button>
      )}
      <div className="zoomControls" role="group" aria-label={t("kitchen.zoom_group_aria", "Image zoom")}>
        <button
          aria-label={t("kitchen.zoom_out", "Zoom out")}
          disabled={zoom === 1}
          onClick={() => adjust(zoom - 0.5)}
        >
          <Minus size={17} />
        </button>
        <button
          className="percent"
          aria-label={t("kitchen.zoom_reset", "Reset zoom")}
          onClick={() => adjust(1)}
        >
          <RotateCcw size={13} />
          {zoom === 1 && hover ? 135 : Math.round(zoom * 100)}%
        </button>
        <button
          aria-label={t("kitchen.zoom_in", "Zoom in")}
          disabled={zoom === 3}
          onClick={() => adjust(zoom + 0.5)}
        >
          <Plus size={17} />
        </button>
      </div>
    </div>
  );
}
function Lightbox({
  dish,
  close,
  paused,
}: {
  dish: Dish;
  close: () => void;
  paused: boolean;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="imageDialog"
      ref={dialog}
      aria-label={t("kitchen.enlarged_aria", "Enlarged dish")}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
      onClose={(e) => {
        e.stopPropagation();
        close();
      }}
    >
      <div className="dialogHead">
        <b>{dish.name}</b>
        <button
          className="round"
          aria-label={t("kitchen.close_image", "Close image")}
          onClick={() => dialog.current?.close()}
        >
          <X size={19} />
        </button>
      </div>
      <Zoom big dish={dish} paused={paused} />
    </dialog>
  );
}
function Ingredients({ dish }: { dish: Dish }) {
  const t = useT();
  // Allergen ids are shown exactly as the server lists them; only the frame around them is translated.
  return (
    <>
      <small>
        {t("kitchen.listed_allergens", "Listed allergens · {list}", {
          list: dish.allergens
            ? dish.allergens.join(", ") || t("kitchen.none_listed", "none listed")
            : t("kitchen.unknown", "unknown"),
        })}
      </small>
      {dish.restrictions.length > 0 && (
        <small className="warn">{dish.restrictions.join(" · ")}</small>
      )}
    </>
  );
}
export function Kitchen({
  action,
  menu,
  startId,
  paused,
}: {
  menu: Menu;
  action?: (d:Dish)=>React.ReactNode;
  startId: string;
  paused: boolean;
}) {
  const t = useT();
  const [current, setCurrent] = useState(startId);
  const [large, setLarge] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const jump = useRef<HTMLHeadingElement>(null);
  const rows = menu.dishes
    .slice()
    .sort((a, b) => Number(b.id === startId) - Number(a.id === startId));
  const pos = Math.max(
    0,
    rows.findIndex((d) => d.id === current),
  );
  const dish = rows[pos];
  if (!dish) return <p role="status">{t("kitchen.no_listings", "This kitchen has no listings.")}</p>;
  function pick(id: string, fromMenu = false) {
    setCurrent(id);
    if (fromMenu) {
      top.current?.focus({ preventScroll: true });
      top.current
        ?.closest("dialog")
        ?.scrollTo({ top: 0, behavior: paused ? "instant" : "smooth" });
    }
  }
  return (
    <>
      <div className="dishShow" tabIndex={-1} ref={top}>
        <Zoom
          key={dish.id}
          dish={dish}
          expand={() => setLarge(true)}
          paused={paused}
        />
        <div className="summary">
          <div className="summaryTop">
            <span className="dishType">
              {dish.veg_type === "veg"
                ? t("diet.veg", "Vegetarian")
                : dish.veg_type === "egg"
                  ? t("kitchen.egg", "Egg")
                  : t("kitchen.nonveg", "Non-veg")}
            </span>
            <span className="rating">
              <Star size={13} fill="currentColor" />
              {dish.rating.toFixed(1)}
            </span>
          </div>
          <div aria-live="polite" aria-atomic="true">
            <h3>{dish.name}</h3>
            <div className="facts">
              <b>₹{dish.price}</b>
              <span>
                <Clock3 size={15} />
                {t("unit.min", "{n} min", { n: dish.eta_min })}
              </span>
              <span>
                <Flame size={15} />
                {dish.spice_level}/5
              </span>
            </div>
            <small>
              {t("kitchen.prep_travel", "{prep} min prep + {travel} min travel", { prep: dish.prep_minutes, travel: dish.eta_min - dish.prep_minutes })}
            </small>
            {dish.eta_band && (
              <div style={{ marginTop: "6px" }}>
                <EtaBandBadge band={dish.eta_band} />
              </div>
            )}
            <Ingredients dish={dish} />
          </div>
          {action?.(dish)}
          <div className="galleryNav">
            <button
              className="round"
              aria-label={t("kitchen.prev_dish", "Previous dish")}
              onClick={() =>
                pick(rows[(pos + rows.length - 1) % rows.length].id)
              }
            >
              <ChevronLeft size={18} />
            </button>
            <span>
              {pos + 1} / {rows.length}
            </span>
            <button
              className="round"
              aria-label={t("kitchen.next_dish", "Next dish")}
              onClick={() => pick(rows[(pos + 1) % rows.length].id)}
            >
              <ChevronRight size={18} />
            </button>
            <button
              className="jump"
              onClick={() => {
                jump.current?.focus({ preventScroll: true });
                jump.current?.scrollIntoView({
                  behavior: paused ? "instant" : "smooth",
                  block: "start",
                });
              }}
            >
              {t("kitchen.full_menu", "Full menu")} <ArrowDown size={15} />
            </button>
          </div>
        </div>
      </div>
      <h3 className="menuStart" tabIndex={-1} ref={jump}>
        {t("kitchen.full_menu", "Full menu")} <small>{t("kitchen.listings", "{n} listings", { n: rows.length })}</small>
      </h3>
      <p className="menuNote">
        {t("kitchen.menu_note", "Select a dish to inspect it. Illustrations represent the dish, not the exact serving. Diet, allergen and budget conflicts are marked. Search, spice and ETA filters apply only to the results.")}
      </p>
      <div className="menuList">
        {rows.map((d) => (
          <button
            className={"dish" + (current === d.id ? " chosen" : "")}
            key={d.id}
            {...tiltEvents}
            type="button"
            aria-pressed={current === d.id}
            onClick={() => pick(d.id, true)}
          >
            <FoodImage small dish={d} className="dishThumb" />
            <span className="dishDetails">
              <span className="dishRow">
                <b>{d.name}</b>
                <strong>₹{d.price}</strong>
              </span>
              <small>
                {d.id} · {d.veg_type} · {t("common.spice_level", "Spice {n}/5", { n: d.spice_level })} · {t("unit.min", "{n} min", { n: d.eta_min })} · ★ {d.rating}
              </small>
              {d.eta_band && <EtaBandBadge band={d.eta_band} compact />}
              <Ingredients dish={d} />
            </span>
            <ChevronRight size={18} />
          </button>
        ))}
      </div>
      {large && (
        <Lightbox dish={dish} close={() => setLarge(false)} paused={paused} />
      )}
    </>
  );
}
