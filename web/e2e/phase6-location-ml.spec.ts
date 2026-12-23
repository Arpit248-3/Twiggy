import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("MapLocationPicker search persists across reload, Bangalore same-city search works, and voice resolves Madras", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (text.includes("401 (Unauthorized)")) return;
    consoleErrors.push(text);
  });

  // Deterministic mocks for OSM/Nominatim/backend geo endpoints so headless Chromium never relies on external uptime.
  await page.route("**/api/location/search*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            display_name: "Koramangala 4th Block, Bengaluru, Karnataka, India",
            short_address: "Koramangala 4th Block, Bengaluru",
            lat: 12.9352,
            lng: 77.6245,
            resolved_city: "Bengaluru",
            nearest_city: "Bengaluru",
            serviceable: true,
            distance_km: 4.5,
          },
        ],
        degraded: false,
      }),
    });
  });

  await page.route("**/api/location/reverse*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        address: "Koramangala 4th Block, Bengaluru",
        lat: 12.9352,
        lng: 77.6245,
        resolved_city: "Bengaluru",
        nearest_city: "Bengaluru",
        serviceable: true,
        distance_km: 4.5,
        degraded: false,
      }),
    });
  });

  await page.route("**/api/location/resolve*", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q")?.toLowerCase() || "";
    const resolved = q === "madras" ? "Chennai" : q === "bombay" ? "Mumbai" : null;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        query: q,
        canonical_city: resolved,
        relation: resolved ? "geo_centroid" : "unknown",
        confidence: resolved ? 0.95 : 0.0,
        serviceable: Boolean(resolved),
        source: "mock",
      }),
    });
  });

  await page.addInitScript(() => {
    class FakeSpeech {
      lang = "en-IN";
      interimResults = true;
      continuous = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onresult: ((ev: any) => void) | null = null;
      onerror: ((ev: any) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        this.onstart?.();
        this.onresult?.({
          results: {
            length: 1,
            0: { isFinal: true, length: 1, 0: { transcript: "veg spicy lunch in Madras under 300" } },
          },
        });
        this.onend?.();
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    (window as any).SpeechRecognition = FakeSpeech;
  });

  // Sign up cleanly via UI inside Profile drawer
  await page.goto("/#explore");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const sheet = page.locator(".drawer");
  await sheet.getByRole("button", { name: "Create account" }).click();
  await expect(sheet.locator(".mapPickerCanvas")).toBeVisible();
  await expect(sheet.locator("select")).toHaveCount(0);

  await sheet.getByLabel("Email").fill(`map_${randomUUID()}@example.test`);
  await sheet.getByLabel(/Password/).fill("MapPickerPass#2026");

  // Search Koramangala via MapLocationPicker combobox and click result
  const mapSearch = sheet.getByRole("combobox", { name: /Search area, street, or landmark/ });
  await mapSearch.fill("Koramangala");
  const list = sheet.getByRole("listbox", { name: "Matching delivery locations" });
  await expect(list).toBeVisible();
  await list.getByRole("option").first().click();

  await expect(sheet.getByLabel("Delivery address")).toHaveValue("Koramangala 4th Block, Bengaluru");
  await expect(sheet.getByLabel("Latitude")).toHaveValue("12.9352");
  await expect(sheet.getByLabel("Longitude")).toHaveValue("77.6245");
  await sheet.getByRole("button", { name: "Create account" }).click();
  await expect(sheet).toHaveCount(0, { timeout: 15000 });

  // Reload page (F5 equivalent) and confirm picked location persists in Profile
  await page.reload();
  await page.locator(".shopBar").getByRole("button", { name: "Profile" }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel("Delivery address")).toHaveValue("Koramangala 4th Block, Bengaluru");
  await expect(sheet.getByLabel("Latitude")).toHaveValue("12.9352");
  await expect(sheet.getByLabel("Longitude")).toHaveValue("77.6245");

  // Escape closes Profile drawer cleanly even with Leaflet map mounted
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  // "veg dosa in Bangalore" for a Bengaluru user searches Bengaluru normally without recipientSwitchCard
  await page.locator(".shopBar").getByRole("button", { name: "Genie" }).click();
  await expect(sheet).toBeVisible();
  const genieInput = sheet.getByLabel("Ask Genie");
  await genieInput.fill("veg dosa in Bangalore");
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  await expect(sheet.locator(".chatLog p").last()).toContainText("Bengaluru", { timeout: 10000 });
  await expect(sheet.locator(".recipientSwitchCard")).toHaveCount(0);

  // Voice input resolving "Madras" dynamically via /api/location/resolve offers one-tap [Use Chennai] without auto-sending
  await sheet.getByRole("button", { name: "Start voice input" }).click();
  await expect(genieInput).toHaveValue("veg spicy lunch in Madras under 300");
  await expect(sheet.locator(".voiceCorrections")).toContainText("Did you mean Chennai");
  await sheet.getByRole("button", { name: "Use Chennai" }).click();
  await expect(genieInput).toHaveValue("veg spicy lunch in Chennai under 300");

  // Backdrop click closes Genie drawer cleanly
  const box = (await sheet.boundingBox())!;
  if (box.x > 16) await page.mouse.click(box.x - 16, Math.min(240, box.y + 80));
  else await page.mouse.click(box.x + box.width / 2, Math.max(8, box.y - 16));
  await expect(sheet).toHaveCount(0);

  // All 5 themes render cleanly with 0 native <select>, 0 horizontal overflow
  for (const [idx, t] of (["ember", "candy", "garden", "wok", "dosa"] as const).entries()) {
    await page.locator(".themeToggle").click();
    await page.locator(".themeOption").nth(idx).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", t);
    await expect(page.locator("select")).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(overflow).toBe(false);
  }

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  void info;
});
