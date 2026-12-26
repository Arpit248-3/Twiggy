// Wake-word detection ("any greeting + Genie") lives in voiceAgentCore.js — plain JavaScript, so it
// is unit-tested without a build step. This module keeps the original import path working.
export { consonantSkeleton, damerauLevenshtein, detectName, detectWake, isGreetingOnly, isWakeToken } from "./voiceAgentCore.js";
export type { WakeResult } from "./voiceAgentCore.js";
