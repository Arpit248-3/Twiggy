// Pure maths for the simulated courier on the order map (no DOM, no Leaflet, no clock of its own).
// Kept as plain JavaScript so it is unit-tested with `node --test e2e/orderRoute.test.js`.
//
// The server (app/orders.py: schedule + route_progress) owns the timetable and sends it as
// order.route. These functions replay the same straight restaurant -> pin line between the
// 5-second server updates; they never invent a schedule.

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const usable = (route) =>
  !!route && Number.isFinite(route.out_for_delivery_at) && Number.isFinite(route.deliver_at);

/** Share of the trip covered at `nowMs` (server-aligned epoch milliseconds): 0 until pickup, 1 from arrival. */
export function progressAt(route, nowMs) {
  if (!usable(route) || !Number.isFinite(nowMs)) return 0;
  const start = route.out_for_delivery_at * 1000;
  const end = route.deliver_at * 1000;
  if (nowMs >= end) return 1;
  if (nowMs <= start) return 0;
  return clamp01((nowMs - start) / (end - start));
}

/** What the map shows for a server status: "waiting" | "moving" | "delivered" | "cancelled". */
export function trackPhase(status) {
  if (status === "CANCELLED") return "cancelled";
  if (status === "DELIVERED") return "delivered";
  if (status === "OUT_FOR_DELIVERY") return "moving";
  return "waiting";
}

/**
 * Courier progress the map may draw. The server status decides the phase, so the scooter never
 * leaves before the server says OUT_FOR_DELIVERY and is never drawn for a cancelled order (null).
 */
export function courierProgress(status, route, nowMs) {
  const phase = trackPhase(status);
  if (phase === "cancelled" || !usable(route)) return null;
  if (phase === "waiting") return 0;
  if (phase === "delivered") return 1;
  return progressAt(route, nowMs);
}

/**
 * Point at share `t` of the trip. `curve` (default 0 = the server's straight line) bows the path
 * sideways by that fraction of its length at the midpoint; the ends never move.
 */
export function pointAt(route, t, curve = 0) {
  const a = route.restaurant;
  const b = route.pin;
  const s = clamp01(Number.isFinite(t) ? t : 0);
  if (s === 0) return { lat: a.lat, lng: a.lng };
  if (s === 1) return { lat: b.lat, lng: b.lng };
  const dLat = b.lat - a.lat;
  const dLng = b.lng - a.lng;
  const bow = curve ? 4 * s * (1 - s) * curve : 0;
  return { lat: a.lat + dLat * s - dLng * bow, lng: a.lng + dLng * s + dLat * bow };
}

/** Points of the path from share `from` to share `to` (two points when the path is straight). */
export function pathBetween(route, from, to, curve = 0) {
  const steps = curve ? 24 : 1;
  const points = [];
  for (let i = 0; i <= steps; i += 1) points.push(pointAt(route, from + ((to - from) * i) / steps, curve));
  return points;
}

/** Compass bearing in degrees from a to b: 0 north, 90 east, 180 south, 270 west. Same point gives 0. */
export function bearing(a, b) {
  const rad = Math.PI / 180;
  const y1 = a.lat * rad;
  const y2 = b.lat * rad;
  const dx = (b.lng - a.lng) * rad;
  const y = Math.sin(dx) * Math.cos(y2);
  const x = Math.cos(y1) * Math.sin(y2) - Math.sin(y1) * Math.cos(y2) * Math.cos(dx);
  if (Math.abs(x) < 1e-15 && Math.abs(y) < 1e-15) return 0;
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * How to draw the right-facing side-view scooter for a compass bearing: mirrored when heading west,
 * nose lifted or dipped by at most 18 degrees (CSS rotate, negative lifts the nose).
 */
export function scooterPose(bearingDeg) {
  const b = (((Number.isFinite(bearingDeg) ? bearingDeg : 90) % 360) + 360) % 360;
  const flip = b > 180;
  const climb = flip ? b - 270 : 90 - b;
  const tilt = -Math.max(-18, Math.min(18, climb)) || 0;
  return { flip, tilt };
}

/** Whole minutes until the simulated arrival, never negative. */
export function minutesLeft(route, nowMs) {
  if (!usable(route) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, Math.ceil((route.deliver_at * 1000 - nowMs) / 60000));
}

const fill = (_key, fallback, vars) =>
  Object.entries(vars || {}).reduce((text, [k, v]) => text.split("{" + k + "}").join(String(v)), fallback);

/** Time-left caption. `t` is the app translator (key, fallback, vars); without it the English text is returned. */
export function etaText(route, nowMs, t = fill) {
  if (!usable(route)) return "";
  const minutes = minutesLeft(route, nowMs);
  if (minutes <= 0) return t("track.eta_now", "Arriving now");
  if (minutes === 1) return t("track.eta_one", "About 1 min left");
  return t("track.eta_min", "About {n} min left", { n: minutes });
}
