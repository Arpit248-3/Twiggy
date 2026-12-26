import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

// Phase 12 — voice agent. Runs against a live server (see playwright.config.ts).
//   1. API: POST /api/voice/intent routes a spoken request (navigate / sign-in help / Genie task).
//   2. UI: with a fake microphone, the orb wakes on "Genie", opens real drawers, hands a food
//      request to Genie and closes panels — the same path a spoken request takes in the browser.

type Fake = { emit(text: string): void; ready(): boolean; lang(): string };

// A scriptable SpeechRecognition and an instant speechSynthesis, installed before the app loads.
async function installFakeVoice(page: Page) {
  await page.addInitScript(() => {
    const live: Array<{ lang: string; seen: unknown[]; onresult: ((e: unknown) => void) | null }> = [];
    class FakeRecognition {
      lang = "en-IN";
      seen: unknown[] = [];
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() { live.push(this); }
      stop() { /* the agent aborts instead */ }
      abort() { const i = live.indexOf(this); if (i >= 0) live.splice(i, 1); }
    }
    const w = window as unknown as Record<string, unknown>;
    w.SpeechRecognition = FakeRecognition;
    w.webkitSpeechRecognition = FakeRecognition;
    w.__fakeVoice = {
      ready() { const rec = live[live.length - 1]; return !!rec && !!rec.onresult; },
      lang() { const rec = live[live.length - 1]; return rec ? rec.lang : ""; },
      emit(text: string) {
        const rec = live[live.length - 1];
        if (!rec || !rec.onresult) throw new Error("microphone is not open");
        rec.seen.push(Object.assign([{ transcript: text }], { isFinal: true }));
        rec.onresult({ resultIndex: rec.seen.length - 1, results: rec.seen });
      },
    };
    // Speak instantly so the test does not wait for a real voice.
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 30);
    };
    window.speechSynthesis.cancel = () => {};
  });
}

// Speak into the fake microphone once it is open (the agent reopens it a moment after each reply).
async function say(page: Page, text: string) {
  await page.waitForFunction(() => (window as unknown as { __fakeVoice: Fake }).__fakeVoice.ready());
  await page.evaluate((t) => (window as unknown as { __fakeVoice: Fake }).__fakeVoice.emit(t), text);
}

async function signUp(page: Page, baseURL: string) {
  const res = await page.request.post("/api/signup", { headers: { Origin: baseURL }, data: {
    email: randomUUID() + "@example.test", password: randomUUID(),
    profile: { address: "Test pin", lat: 12.9716, lng: 77.5946, city: "Bengaluru", budget: 500, allergens: [], diet: "veg" },
  }});
  expect(res.ok()).toBeTruthy();
}

test("voice intent API: sign-in gating, navigation and Genie hand-off", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL! };
  const ask = async (text: string, extra: Record<string, unknown> = {}) => {
    const res = await page.request.post("/api/voice/intent", { headers, data: { text, ...extra } });
    expect(res.ok()).toBeTruthy();
    return res.json();
  };

  // Signed out: a food request becomes "sign in first" and is kept for later; no drawer but auth.
  const guest = await ask("show me veg dosa under 300");
  expect(guest.kind).toBe("sign_in");
  expect(guest.task_text).toBe("show me veg dosa under 300");
  expect(guest.voice_meta.spoken_reply.length).toBeGreaterThan(0);
  expect(guest.voice_meta.ui_actions).toEqual([{ action: "OPEN_PANEL", panel: "auth" }]);
  expect((await ask("open my orders")).kind).toBe("sign_in");

  // A dictated email is put in the form; nothing resembling a password is ever returned.
  const dictated = await ask("my email is asha.k@example.com", { panel: "Sign in" });
  expect(dictated.prefill).toEqual({ email: "asha.k@example.com" });
  expect(JSON.stringify(await ask("my password is hunter2hunter2", { panel: "Sign in" }))).not.toContain("hunter2");

  await signUp(page, baseURL!);
  const nav = await ask("go to the order section");
  expect(nav.route).toBe("ui");
  expect(nav.voice_meta.ui_actions).toEqual([{ action: "OPEN_PANEL", panel: "orders" }]);
  const task = await ask("add two masala dosa to my cart");
  expect(task.route).toBe("task");
  expect(task.task_text).toBe("add two masala dosa to my cart");
  expect(task.voice_meta.spoken_reply).toBe("");            // only Genie may answer a task
  // An order is never approved by a loose "yes": only the exact phrase with a review on screen.
  expect((await ask("yes go ahead", { review: "second" })).route).not.toBe("approve");
  expect((await ask("confirm order")).route).not.toBe("approve");
  expect((await ask("confirm order", { review: "quote" })).route).toBe("approve");

  const wake = await page.request.post("/api/voice/wake", { headers, data: { greeting_utterance: "Namaste Genie" } });
  expect((await wake.json()).voice_meta.spoken_reply.length).toBeGreaterThan(0);
});

test("voice orb: wake word opens real screens, hands food requests to Genie, and closes panels", async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installFakeVoice(page);
  await signUp(page, baseURL!);
  await page.goto("/#explore");

  const orb = page.locator("[data-voice-orb]");
  await expect(orb).toHaveAttribute("data-state", "dormant");
  await orb.locator(".vo-orb").click();
  await expect(orb).toHaveAttribute("data-state", "listening_wake");

  // Not addressed to Genie: ignored.
  await say(page, "please add two samosas");
  await expect(page.locator("dialog.drawer")).toHaveCount(0);

  // The exact example: "hello genie go to the order section".
  await say(page, "Hello Genie, go to the order section");
  await expect(page.locator("dialog.drawer .drawerHead h2")).toHaveText("Orders");
  await expect(page.locator("dialog.drawer [data-voice-orb]")).toBeVisible();   // orb stays reachable
  await expect(page.locator("[data-voice-orb]")).toHaveAttribute("data-state", "awake");

  // Follow-up without the wake word.
  await say(page, "close this panel");
  await expect(page.locator("dialog.drawer")).toHaveCount(0);
  await expect(page.locator("[data-voice-orb]")).toHaveAttribute("data-state", "awake");

  // A food request goes to Genie's real chat, visibly.
  await say(page, "show me veg dosa under 300");
  await expect(page.locator("dialog.drawer .drawerHead h2")).toHaveText("Genie");
  await expect(page.locator("dialog.drawer")).toContainText("show me veg dosa under 300");
  await expect(page.locator("[data-voice-orb]")).toHaveAttribute("data-state", "awake", { timeout: 60000 });

  // Listening language: switch to Hindi, give a Hindi-script command, switch back.
  await say(page, "close this panel");
  await expect(page.locator("dialog.drawer")).toHaveCount(0);
  await page.getByRole("button", { name: /Assistant listens in English/i }).click();
  await expect(page.locator("[data-voice-orb] button", { hasText: "\u0939\u093f\u0928\u094d\u0926\u0940" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fakeVoice: Fake }).__fakeVoice.lang())).toBe("hi-IN");
  await say(page, "\u091c\u0940\u0928\u0940, \u092e\u0947\u0930\u093e \u0915\u093e\u0930\u094d\u091f \u0916\u094b\u0932\u094b");   // "Genie, open my cart"
  await expect(page.locator("dialog.drawer .drawerHead h2")).toHaveText(/Cart|\u0915\u093e\u0930\u094d\u091f/);
  await expect(page.locator("[data-voice-orb]")).toHaveAttribute("data-state", "awake");

  // Privacy shield: focusing any password field closes the microphone.
  await page.evaluate(() => {
    const input = Object.assign(document.createElement("input"), { type: "password" });
    document.querySelector("dialog.drawer")!.appendChild(input);
    input.focus();
  });
  await expect(page.locator("[data-voice-orb]")).toHaveAttribute("data-state", "shield");
  const outcome = await page.evaluate((t) => {
    try { (window as unknown as { __fakeVoice: Fake }).__fakeVoice.emit(t); return "heard"; } catch { return "mic closed"; }
  }, "my password is hunter2");
  expect(outcome).toBe("mic closed");

  expect(errors, `unexpected page errors: ${errors.join(" | ")}`).toHaveLength(0);
});

test("voice orb: a signed-out visitor is guided to sign in and the request is kept", async ({ page }) => {
  await installFakeVoice(page);
  await page.goto("/#explore");
  await page.locator("[data-voice-orb] .vo-orb").click();
  await say(page, "Hey Genie, show me paneer biryani under 400");
  await expect(page.locator("dialog.drawer .drawerHead h2")).toHaveText("Sign in");
  await expect(page.locator("dialog.drawer")).toContainText("Sign in or create an account to send your prompt to Genie.");
});
