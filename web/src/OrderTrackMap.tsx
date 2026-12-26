// Live order tracking: the simulated courier on a real map, from the restaurant to the delivery pin.
//
// The server owns the timetable (order.route, built by app/orders.py). This component only replays
// it: the scooter position is courierProgress(status, route, server-aligned now) on the same straight
// line the server uses, redrawn with requestAnimationFrame between the 5-second server updates.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Check, Home, Store } from "lucide-react";
import { StreetLayer } from "./StreetLayer";
import { AnimatedScooter } from "./ThemeAccents";
import { useT } from "./i18n";
import { bearing, courierProgress, etaText, pathBetween, pointAt, scooterPose, trackPhase } from "./orderRoute.js";
import type { OrderRoute } from "./orderRoute.js";
import "./orderTrack.css";

export type { OrderRoute };
/** The part of an order this map needs. `received` is the client clock when the payload arrived. */
export type TrackOrder = { order_id: string; status: string; route?: OrderRoute | null; received?: number };

// 0 keeps the drawn path exactly on the server's straight line (order.route.courier).
const CURVE = 0;
const STEP_MS = 5000;

const STATUS: Record<string, [string, string]> = {
  PLACED: ["track.status.placed", "Order placed"],
  ACCEPTED: ["track.status.accepted", "Restaurant accepted"],
  PREPARING: ["track.status.preparing", "Being prepared"],
  OUT_FOR_DELIVERY: ["track.status.out_for_delivery", "On the way"],
  DELIVERED: ["track.status.delivered", "Delivered"],
  CANCELLED: ["track.status.cancelled", "Cancelled"],
};

function motionPaused() {
  return document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useMotionPaused() {
  const [paused, setPaused] = useState(motionPaused);
  useEffect(() => {
    const update = () => setPaused(motionPaused());
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", update);
    const watch = new MutationObserver(update);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    update();
    return () => {
      media.removeEventListener("change", update);
      watch.disconnect();
    };
  }, []);
  return paused;
}

type Slots = { shop: HTMLElement; home: HTMLElement; rider: HTMLElement };
type Layers = { rider: L.Marker; done: L.Polyline };

export function OrderTrackMap({ order, compact = false }: { order: TrackOrder; compact?: boolean }) {
  const t = useT();
  const route = order.route ?? null;
  const phase = trackPhase(order.status);
  const paused = useMotionPaused();
  const host = useRef<HTMLDivElement>(null);
  const layers = useRef<Layers | null>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const [slots, setSlots] = useState<Slots | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  // Server clock minus client clock, measured when this payload arrived.
  const offset = route ? route.now * 1000 - (order.received ?? route.now * 1000) : 0;
  const live = useRef({ status: order.status, route, offset });
  live.current = { status: order.status, route, offset };

  const fromLat = route?.restaurant.lat, fromLng = route?.restaurant.lng, toLat = route?.pin.lat, toLng = route?.pin.lng;
  const kitchen = route?.restaurant.name ?? "";

  // One Leaflet map per order route. Both ends are frozen at placement, so this runs once.
  useEffect(() => {
    const element = host.current;
    const current = live.current.route;
    if (!element || !current) return;
    const view = L.map(element, { zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, scrollWheelZoom: false });
    L.control.scale({ imperial: false }).addTo(view);
    const bounds = L.latLngBounds([current.restaurant, current.pin]);
    let touched = false;
    // Extra room on top: the scooter badge stands 64px above its point.
    const fit = () => view.fitBounds(bounds, { paddingTopLeft: [36, 68], paddingBottomRight: [36, 24], maxZoom: 16, animate: false });
    fit();
    const touch = () => { touched = true; };
    element.addEventListener("pointerdown", touch);
    element.addEventListener("keydown", touch);
    const whole = pathBetween(current, 0, 1, CURVE);
    L.polyline(whole, { className: "trackLine casing", interactive: false }).addTo(view);
    L.polyline(whole, { className: "trackLine todo", interactive: false }).addTo(view);
    const done = L.polyline([], { className: "trackLine done", interactive: false }).addTo(view);
    const pinIcon = (name: string, size: number) => L.divIcon({ className: "trackIcon " + name, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
    // The scooter badge stands above its point (the tip of its pointer), so it never hides the two ends.
    const riderIcon = L.divIcon({ className: "trackIcon rider", iconSize: [52, 64], iconAnchor: [26, 64] });
    const still = { keyboard: false, interactive: false };
    const shop = L.marker(current.restaurant, { ...still, icon: pinIcon("shop", 34) }).addTo(view);
    const home = L.marker(current.pin, { ...still, icon: pinIcon("home", 34) }).addTo(view);
    const rider = L.marker(current.restaurant, { ...still, icon: riderIcon, zIndexOffset: 1000 }).addTo(view);
    layers.current = { rider, done };
    setSlots({ shop: shop.getElement()!, home: home.getElement()!, rider: rider.getElement()! });
    setMap(view);
    // The drawer and the "View route" disclosure change the size after the first paint.
    const resize = new ResizeObserver(() => {
      view.invalidateSize({ animate: false });
      if (!touched) fit();
    });
    resize.observe(element);
    return () => {
      resize.disconnect();
      element.removeEventListener("pointerdown", touch);
      element.removeEventListener("keydown", touch);
      layers.current = null;
      setSlots(null);
      setMap(null);
      try {
        view.stop();
        view.remove();
      } catch {
        /* ignore Leaflet cleanup race */
      }
    };
  }, [order.order_id, fromLat, fromLng, toLat, toLng]);

  // Move the scooter: every frame while it is on the way, in 5-second steps when motion is off.
  useEffect(() => {
    if (!map) return;
    const draw = () => {
      const now = live.current;
      const drawn = layers.current;
      if (!drawn || !now.route) return;
      const share = courierProgress(now.status, now.route, Date.now() + now.offset);
      if (share === null) {
        drawn.done.setLatLngs([]);
        return;
      }
      drawn.rider.setLatLng(pointAt(now.route, share, CURVE));
      drawn.done.setLatLngs(share > 0 ? pathBetween(now.route, 0, share, CURVE) : []);
    };
    draw();
    if (phase !== "moving") return;
    if (paused) {
      const timer = window.setInterval(draw, STEP_MS);
      return () => window.clearInterval(timer);
    }
    let frame = 0, last = 0;
    const tick = (stamp: number) => {
      if (stamp - last >= 50) {
        last = stamp;
        draw();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [map, phase, paused, offset]);

  // The caption (minutes left) only needs a slow clock.
  useEffect(() => {
    setClock(Date.now());
    if (phase !== "waiting" && phase !== "moving") return;
    const timer = window.setInterval(() => setClock(Date.now()), STEP_MS);
    return () => window.clearInterval(timer);
  }, [phase, offset]);

  if (!route) return null;
  const pose = scooterPose(bearing(route.restaurant, route.pin));
  const [statusKey, statusText] = STATUS[order.status] ?? ["track.status.unknown", order.status.replaceAll("_", " ").toLowerCase()];
  const headline =
    phase === "waiting" ? t("track.waiting", "Scooter waiting at the restaurant")
    : phase === "moving" ? t("track.moving", "Scooter on the way to your pin")
    : phase === "delivered" ? t("track.arrived", "Arrived at your pin")
    : t("track.no_courier", "No courier was sent");
  const eta = phase === "waiting" || phase === "moving" ? etaText(route, clock + offset, t) : "";
  return (
    <figure className={"orderTrack " + phase + (compact ? " compact" : "")} aria-label={t("track.title", "Delivery map")}>
      <div
        className="orderTrackMap"
        ref={host}
        aria-label={t("track.map_label", "Simulated delivery map from {restaurant} to your delivery pin", { restaurant: kitchen })}
      />
      {slots && createPortal(<span className="trackBadge" title={kitchen}><Store size={17} aria-hidden="true" /></span>, slots.shop)}
      {slots && createPortal(<span className="trackBadge" title={t("track.pin", "Your delivery pin")}><Home size={17} aria-hidden="true" /></span>, slots.home)}
      {slots && phase !== "cancelled" && createPortal(
        phase === "delivered"
          ? <span className="trackRider delivered"><Check size={24} strokeWidth={3} aria-hidden="true" /></span>
          : <span className={"trackRider " + phase}>
              <span className="trackScooter" style={{ transform: (pose.flip ? "scaleX(-1) " : "") + "rotate(" + pose.tilt + "deg)" }}>
                <AnimatedScooter compact />
              </span>
            </span>,
        slots.rider,
      )}
      <figcaption className="orderTrackCaption">
        <p className="orderTrackHead">
          <strong role="status">{t(statusKey, statusText)} · {headline}</strong>
          <span className="trackSim">{t("track.simulated", "Simulated delivery")}</span>
        </p>
        <p className="orderTrackFacts">
          {eta && <span className="trackEta">{eta}</span>}
          <span>{t("track.distance", "{km} km straight line", { km: route.distance_km.toFixed(1) })}</span>
          <span>{t("track.from_to", "{restaurant} → your pin", { restaurant: kitchen })}</span>
        </p>
        <small className="orderTrackNote">
          {t("track.simulated_route", "Simulated route: a straight line from the restaurant to your pin, not road directions. No real courier is tracked.")}
        </small>
      </figcaption>
      <StreetLayer map={map} />
    </figure>
  );
}

/** Collapsed map for a finished order. The map is only built while the disclosure is open. */
export function OrderRouteDisclosure({ order }: { order: TrackOrder }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!order.route) return null;
  return (
    <details className="trackDisclosure" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("track.view_route", "View route")}</summary>
      {open && <OrderTrackMap order={order} compact />}
    </details>
  );
}
