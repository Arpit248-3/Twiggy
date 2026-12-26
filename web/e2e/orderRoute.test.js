// Unit tests for the simulated courier maths (web/src/orderRoute.js).
//
//   node --test e2e/orderRoute.test.js        (from the web/ folder)
import assert from "node:assert/strict";
import test from "node:test";
import { bearing, courierProgress, etaText, minutesLeft, pathBetween, pointAt, progressAt, scooterPose, trackPhase } from "../src/orderRoute.js";

const route = {
  simulated: true,
  kind: "straight_line",
  restaurant: { name: "Test kitchen", lat: 12.9, lng: 77.5 },
  pin: { lat: 12.94, lng: 77.58 },
  travel_min: 10,
  distance_km: 9.7,
  created: 100,
  out_for_delivery_at: 1000,
  deliver_at: 1600,
  now: 1000,
  progress: 0,
  courier: null,
};
const near = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) < eps, actual + " is not " + expected);

test("progressAt is 0 until pickup, linear on the way and 1 from arrival", () => {
  assert.equal(progressAt(route, 100_000), 0);
  assert.equal(progressAt(route, 1_000_000), 0);
  near(progressAt(route, 1_150_000), 0.25);
  near(progressAt(route, 1_300_000), 0.5);
  assert.equal(progressAt(route, 1_600_000), 1);
  assert.equal(progressAt(route, 9_999_999), 1);
});

test("progressAt survives a missing route, a bad clock and a zero-length trip", () => {
  assert.equal(progressAt(null, 1_300_000), 0);
  assert.equal(progressAt(undefined, 1_300_000), 0);
  assert.equal(progressAt(route, NaN), 0);
  const instant = { ...route, deliver_at: 1000 };
  assert.equal(progressAt(instant, 999_999), 0);
  assert.equal(progressAt(instant, 1_000_000), 1);
});

test("the server status decides the phase and when the scooter may move", () => {
  assert.equal(trackPhase("PLACED"), "waiting");
  assert.equal(trackPhase("ACCEPTED"), "waiting");
  assert.equal(trackPhase("PREPARING"), "waiting");
  assert.equal(trackPhase("OUT_FOR_DELIVERY"), "moving");
  assert.equal(trackPhase("DELIVERED"), "delivered");
  assert.equal(trackPhase("CANCELLED"), "cancelled");
  // The client clock may run ahead: the scooter still waits until the server says it left.
  assert.equal(courierProgress("PREPARING", route, 1_300_000), 0);
  near(courierProgress("OUT_FOR_DELIVERY", route, 1_300_000), 0.5);
  assert.equal(courierProgress("OUT_FOR_DELIVERY", route, 9_999_999), 1);
  assert.equal(courierProgress("DELIVERED", route, 1_300_000), 1);
  assert.equal(courierProgress("CANCELLED", route, 1_300_000), null);
  assert.equal(courierProgress("OUT_FOR_DELIVERY", null, 1_300_000), null);
});

test("pointAt returns the exact ends and the straight-line midpoint", () => {
  assert.deepEqual(pointAt(route, 0), { lat: 12.9, lng: 77.5 });
  assert.deepEqual(pointAt(route, 1), { lat: 12.94, lng: 77.58 });
  assert.deepEqual(pointAt(route, -3), { lat: 12.9, lng: 77.5 });
  assert.deepEqual(pointAt(route, 7), { lat: 12.94, lng: 77.58 });
  const mid = pointAt(route, 0.5);
  near(mid.lat, 12.92);
  near(mid.lng, 77.54);
});

test("a curved path keeps both ends, bows the middle and is deterministic", () => {
  assert.deepEqual(pointAt(route, 0, 0.2), pointAt(route, 0));
  assert.deepEqual(pointAt(route, 1, 0.2), pointAt(route, 1));
  const bowed = pointAt(route, 0.5, 0.2);
  assert.deepEqual(bowed, pointAt(route, 0.5, 0.2));
  const straight = pointAt(route, 0.5);
  const offset = Math.hypot(bowed.lat - straight.lat, bowed.lng - straight.lng);
  near(offset, 0.2 * Math.hypot(0.04, 0.08), 1e-9);
  assert.equal(pathBetween(route, 0, 1).length, 2);
  const curved = pathBetween(route, 0.25, 0.75, 0.2);
  assert.equal(curved.length, 25);
  assert.deepEqual(curved[0], pointAt(route, 0.25, 0.2));
  assert.deepEqual(curved.at(-1), pointAt(route, 0.75, 0.2));
});

test("bearing points the scooter along the trip", () => {
  const o = { lat: 12.9, lng: 77.5 };
  near(bearing(o, { lat: 13.0, lng: 77.5 }), 0, 1e-6);
  near(bearing(o, { lat: 12.9, lng: 77.6 }), 90, 0.05);
  near(bearing(o, { lat: 12.8, lng: 77.5 }), 180, 1e-6);
  near(bearing(o, { lat: 12.9, lng: 77.4 }), 270, 0.05);
  assert.equal(bearing(o, o), 0);
  const east = bearing(route.restaurant, route.pin);
  assert.ok(east > 0 && east < 180, "pin lies east of the kitchen: " + east);
  assert.ok(bearing(route.pin, route.restaurant) > 180);
});

test("scooterPose mirrors the scooter when heading west and limits the tilt", () => {
  assert.deepEqual(scooterPose(90), { flip: false, tilt: 0 });
  assert.deepEqual(scooterPose(270), { flip: true, tilt: 0 });
  assert.deepEqual(scooterPose(80), { flip: false, tilt: -10 });
  assert.deepEqual(scooterPose(100), { flip: false, tilt: 10 });
  assert.deepEqual(scooterPose(280), { flip: true, tilt: -10 });
  assert.deepEqual(scooterPose(260), { flip: true, tilt: 10 });
  assert.deepEqual(scooterPose(0), { flip: false, tilt: -18 });
  assert.deepEqual(scooterPose(180), { flip: false, tilt: 18 });
  assert.deepEqual(scooterPose(359), { flip: true, tilt: -18 });
  assert.deepEqual(scooterPose(450), scooterPose(90));
  assert.deepEqual(scooterPose(NaN), { flip: false, tilt: 0 });
});

test("etaText counts whole minutes down to the simulated arrival", () => {
  assert.equal(minutesLeft(route, 1_000_000), 10);
  assert.equal(minutesLeft(route, 1_000_001), 10);
  assert.equal(minutesLeft(route, 1_540_000), 1);
  assert.equal(minutesLeft(route, 1_700_000), 0);
  assert.equal(etaText(route, 400_000), "About 20 min left");
  assert.equal(etaText(route, 1_541_000), "About 1 min left");
  assert.equal(etaText(route, 1_600_000), "Arriving now");
  assert.equal(etaText(null, 1_600_000), "");
});

test("etaText goes through the app translator when one is given", () => {
  const seen = [];
  const t = (key, fallback, vars) => {
    seen.push([key, fallback, vars]);
    return key;
  };
  assert.equal(etaText(route, 400_000, t), "track.eta_min");
  assert.deepEqual(seen[0], ["track.eta_min", "About {n} min left", { n: 20 }]);
  assert.equal(etaText(route, 1_541_000, t), "track.eta_one");
  assert.equal(etaText(route, 1_600_000, t), "track.eta_now");
});
