// Types for orderRoute.js (kept as plain JavaScript so it is unit-tested without a build).

export type LatLng = { lat: number; lng: number };

/** `route` on an order payload (GET /api/orders, track_order). Seconds are server epoch seconds. */
export type OrderRoute = {
  simulated: boolean;
  kind: string;
  restaurant: LatLng & { name: string };
  pin: LatLng;
  travel_min: number;
  distance_km: number;
  created: number;
  out_for_delivery_at: number;
  deliver_at: number;
  /** Server clock when the payload was built; use it to cancel client clock skew. */
  now: number;
  progress: number;
  courier: LatLng | null;
};

export type TrackPhase = "waiting" | "moving" | "delivered" | "cancelled";
export type Translate = (key: string, fallback: string, vars?: Record<string, string | number>) => string;

/** Share of the trip covered at `nowMs` (server-aligned epoch ms): 0 until pickup, 1 from arrival. */
export function progressAt(route: OrderRoute | null | undefined, nowMs: number): number;
export function trackPhase(status: string): TrackPhase;
/** Progress the map may draw for a server status; null when there is no courier (cancelled / no route). */
export function courierProgress(status: string, route: OrderRoute | null | undefined, nowMs: number): number | null;
/** Point at share `t` of the trip; `curve` 0 (default) is the server's straight line. */
export function pointAt(route: OrderRoute, t: number, curve?: number): LatLng;
export function pathBetween(route: OrderRoute, from: number, to: number, curve?: number): LatLng[];
/** Compass bearing in degrees from a to b: 0 north, 90 east, 180 south, 270 west. */
export function bearing(a: LatLng, b: LatLng): number;
/** Pose of the right-facing scooter: mirrored when heading west, tilt in CSS degrees (at most 18 either way). */
export function scooterPose(bearingDeg: number): { flip: boolean; tilt: number };
export function minutesLeft(route: OrderRoute | null | undefined, nowMs: number): number;
export function etaText(route: OrderRoute | null | undefined, nowMs: number, t?: Translate): string;
