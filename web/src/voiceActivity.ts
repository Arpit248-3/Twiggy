// One shared answer to "is any Genie microphone or voice active right now?".
//
// Every useVoiceGenie instance (Genie chat, the cart's review, the hero prompt) reports here, and the
// voice orb subscribes. The browser allows a single speech-recognition session, and an open mic must
// never hear Genie's own voice, so the orb closes its microphone while any of them listens or speaks.

export interface VoiceActivity {
  mic: boolean;
  speaking: boolean;
}

const sources = new Map<symbol, VoiceActivity>();
const listeners = new Set<() => void>();
let snapshot: VoiceActivity = { mic: false, speaking: false };

function recompute(): void {
  let mic = false;
  let speaking = false;
  sources.forEach((activity) => {
    mic = mic || activity.mic;
    speaking = speaking || activity.speaking;
  });
  if (mic === snapshot.mic && speaking === snapshot.speaking) return;
  snapshot = { mic, speaking };
  listeners.forEach((listener) => listener());
}

/** Report one source's state; pass `null` when that source goes away. */
export function reportVoiceActivity(id: symbol, activity: VoiceActivity | null): void {
  if (activity) sources.set(id, activity);
  else sources.delete(id);
  recompute();
}

export function subscribeVoiceActivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getVoiceActivity(): VoiceActivity {
  return snapshot;
}
