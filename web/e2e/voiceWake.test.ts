// The wake-word logic and its full test table live in voiceAgentCore.js / voiceAgentCore.test.js.
// This keeps the original import path (src/voiceWake.ts) covered.
import assert from "node:assert/strict";
import test from "node:test";
import { detectName, detectWake, isGreetingOnly, isWakeToken, consonantSkeleton } from "../src/voiceWake.ts";

test("voiceWake re-exports the wake detector", () => {
  assert.equal(detectWake("Namaste Genie").wakeOnly, true);
  assert.equal(detectWake("Arre Genie, 200 mein dosa").command, "200 mein dosa");
  assert.equal(detectWake("I watched a great movie about a genie last night").matched, false);
  assert.ok(isWakeToken("jini"));
  assert.equal(isWakeToken("genuine"), false);
  assert.equal(consonantSkeleton("genie"), "gn");
});

test("voiceWake re-exports the greeting-only wake and the name-only detector", () => {
  assert.equal(isGreetingOnly("hello"), true);
  assert.equal(isGreetingOnly("hello how are you"), false);
  assert.deepEqual(detectWake("Namaste"), { matched: true, wakeOnly: true, command: "", index: -1 });
  assert.equal(detectName("Namaste").matched, false);
  assert.equal(detectName("Namaste Genie").matched, true);
});
