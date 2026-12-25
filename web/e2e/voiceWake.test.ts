// The wake-word logic and its full test table live in voiceAgentCore.js / voiceAgentCore.test.js.
// This keeps the original import path (src/voiceWake.ts) covered.
import assert from "node:assert/strict";
import test from "node:test";
import { detectWake, isWakeToken, consonantSkeleton } from "../src/voiceWake.ts";

test("voiceWake re-exports the wake detector", () => {
  assert.equal(detectWake("Namaste Genie").wakeOnly, true);
  assert.equal(detectWake("Arre Genie, 200 mein dosa").command, "200 mein dosa");
  assert.equal(detectWake("I watched a great movie about a genie last night").matched, false);
  assert.ok(isWakeToken("jini"));
  assert.equal(isWakeToken("genuine"), false);
  assert.equal(consonantSkeleton("genie"), "gn");
});
