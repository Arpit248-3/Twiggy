import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("Phase 8 geo-spatial, multi-branch, voice rescue, saved spots & corridor across all 5 themes", async ({ page, baseURL }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });

  // 1. Deterministically mock /api/location/* endpoints so CI never depends on external OSM uptime.
  await page.route("**/api/location/search*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            display_name: "Vijayanagar, Bengaluru, Karnataka, India",
            short_address: "Vijayanagar, Bengaluru",
            lat: 12.9719,
            lng: 77.5326,
            resolved_city: "Bengaluru",
            nearest_city: "Bengaluru",
            serviceable: true,
            distance_km: 6.7,
            degraded: false,
          },
          {
            display_name: "Indiranagar 100 Feet Road, Bengaluru, Karnataka, India",
            short_address: "Indiranagar, Bengaluru",
            lat: 12.9784,
            lng: 77.6408,
            resolved_city: "Bengaluru",
            nearest_city: "Bengaluru",
            serviceable: true,
            distance_km: 5.0,
            degraded: false,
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
        address: "Indiranagar 100 Feet Road, Bengaluru",
        city: "Bengaluru",
        nearest_city: "Bengaluru",
        serviceable: true,
        distance_km: 5.0,
        degraded: false,
      }),
    });
  });
  await page.route("**/api/location/resolve*", async (route) => {
    const url = new URL(route.request().url());
    const q = (url.searchParams.get("q") || "").toLowerCase();
    const canonical = q.includes("bang") || q.includes("beng") ? "Bengaluru" : null;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        query: q,
        canonical_city: canonical,
        matched: Boolean(canonical),
      }),
    });
  });

  // 2. Stub SpeechRecognition for Voice "Did You Mean...?" 2-retry rescue flow
  await page.addInitScript(() => {
    class MockSpeechRecognition {
      lang = "en-IN";
      interimResults = false;
      continuous = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        this.onstart?.();
        setTimeout(() => {
          const idx = (window as unknown as { __twiggyMockVoiceIdx?: number }).__twiggyMockVoiceIdx ?? 0;
          const scripts = [
            "Collej Gate pe veg khana",
            "Collej Gate pe veg khana",
          ];
          const transcript = scripts[Math.min(idx, scripts.length - 1)];
          (window as unknown as { __twiggyMockVoiceIdx?: number }).__twiggyMockVoiceIdx = idx + 1;
          this.onresult?.({
            results: {
              length: 1,
              0: {
                isFinal: true,
                length: 1,
                0: { transcript },
              },
            },
          });
          this.onend?.();
        }, 30);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = MockSpeechRecognition;
  });

  // Sign up isolated Bengaluru user
  const res = await page.request.post("/api/signup", {
    headers: { Origin: baseURL! },
    data: {
      email: randomUUID() + "@example.test",
      password: randomUUID(),
      profile: {
        city: "Bengaluru",
        lat: 12.9716,
        lng: 77.5946,
        address: "MG Road, Bengaluru",
        diet: "veg",
        allergens: [],
        budget: 500,
      },
    },
  });
  expect(res.ok()).toBeTruthy();

  await page.goto("/#explore");
  const bar = page.locator(".shopBar");
  const sheet = page.locator("dialog.drawer");
  const closeDrawer = async () => {
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  };

  // Fetch real Bengaluru restaurants from live backend for deterministic Multi-Branch & Wrong-Locality UI checks
  const browseResp = await page.request.post("/api/browse", {
    headers: { Origin: baseURL! },
    data: { city: "Bengaluru", diet: "veg", allergens: [] },
  });
  expect(browseResp.ok()).toBeTruthy();
  const browseData = await browseResp.json();
  const firstKitchen = browseData.restaurants[0];
  const secondKitchen = browseData.restaurants[1] || firstKitchen;
  expect(firstKitchen).toBeTruthy();

  // 3. Saved Spot Nickname create at Indiranagar (distinct from Home pin MG Road) + reload persistence
  await bar.getByText("Profile").click();
  await expect(sheet).toBeVisible();
  const mapSearch = sheet.getByLabel("Search area, street, or landmark");
  await mapSearch.fill("Indiranagar");
  const optionIndiranagar = sheet.getByRole("option", { name: /Indiranagar, Bengaluru/i });
  await expect(optionIndiranagar).toBeVisible({ timeout: 10000 });
  await optionIndiranagar.click();
  const spotInput = sheet.getByLabel("Save current pin as nickname");
  await spotInput.fill("College Gate");
  await sheet.getByRole("button", { name: /Save spot/i }).click();
  await expect(sheet.locator(".savedSpotChipBtn", { hasText: "College Gate" })).toBeVisible({ timeout: 10000 });
  await closeDrawer();

  // Reload page and confirm persistence via SQLite/Postgres
  await page.reload();
  await expect(bar.getByText("Profile")).toBeVisible();
  await bar.getByText("Profile").click();
  await expect(sheet.locator(".savedSpotChipBtn", { hasText: "College Gate" })).toBeVisible({ timeout: 10000 });
  await closeDrawer();

  // 4. "On My Way Home" Corridor panel in Explore (real /api/location/corridor-search with Saved Spot -> Home)
  await page.getByRole("button", { name: "On My Way", exact: true }).click();
  const corridorPanel = page.locator(".corridorPanel");
  await expect(corridorPanel).toBeVisible();
  // Select Saved Spot "College Gate" as Start via ThemedSelect
  const startSelect = corridorPanel.getByRole("button", { name: /Start from saved spot/i });
  await startSelect.click();
  await page.getByRole("option", { name: /College Gate/i }).click();
  await corridorPanel.getByRole("button", { name: "2.5 km", exact: true }).click();
  await corridorPanel.getByRole("button", { name: /Find kitchens on my way/i }).click();
  await expect(corridorPanel.locator(".corridorSummaryBar")).toBeVisible({ timeout: 15000 });
  await expect(corridorPanel.locator(".corridorStopCard").first()).toBeVisible({ timeout: 15000 });
  // Verify Leaflet polyline / overlay vector rendered inside corridor map
  await expect(corridorPanel.locator(".leaflet-overlay-pane svg path").first()).toBeVisible({ timeout: 10000 });
  // Collapse corridor panel in Explore
  await page.getByRole("button", { name: "On My Way", exact: true }).click();
  await expect(corridorPanel).toHaveCount(0);

  // 5. Area-Fence create via API -> Explore chip + radius resize (4 km / 6 km) + clear
  const fenceRes = await page.request.post("/api/session/area-fence", {
    headers: { Origin: baseURL! },
    data: {
      action: "set",
      label: "Vijayanagar",
      lat: 12.9719,
      lng: 77.5326,
      radius_km: 2.5,
      mode: "area_fence",
    },
  });
  expect(fenceRes.ok()).toBeTruthy();

  await bar.getByText("Genie").click();
  const areaPill = sheet.locator('[data-chip="area-fence"]');
  await expect(areaPill).toContainText("Vijayanagar (2.5 km)", { timeout: 10000 });
  await areaPill.getByRole("button", { name: "4 km", exact: true }).click();
  await expect(areaPill).toContainText("(4 km)", { timeout: 10000 });
  await areaPill.getByRole("button", { name: "6 km", exact: true }).click();
  await expect(areaPill).toContainText("(6 km)", { timeout: 10000 });
  // Open mini-map inside Area-Fence pill and verify Leaflet circle renders
  await areaPill.getByRole("button", { name: "Toggle area fence map preview" }).click();
  await expect(sheet.locator(".fenceMapDrawer .leaflet-overlay-pane path").first()).toBeVisible({ timeout: 10000 });
  await areaPill.getByRole("button", { name: "Clear area fence" }).click();
  await expect(areaPill).toHaveCount(0, { timeout: 10000 });

  // 6. Selective deterministic NDJSON mock ONLY for Multi-Branch Disambiguation & Wrong-Locality Guard cards + Voice 2-retry check
    let voiceRetryCounter = 0;
    await page.route("**/api/chat", async (route) => {
    const postData = JSON.parse(route.request().postData() || "{}");
    const txt = String(postData.text || "");
    const trace = {
      verified: true,
      self_corrected: false,
      correction_reason: "",
      plan: { goal_summary: "Verify geo-spatial and branch disambiguation state safely" },
      tool_steps: [],
      taste_dna_used: false,
      slack_minutes: null,
      unverified_custom_allergens: [],
      injection_warnings: [],
      diet_ok: true,
      allergen_ok: true,
      budget_ok: true,
      eta_ok: true,
      price_math_ok: true,
      policy_gate_ok: true,
      geo_grounding_verified: true,
      critic_checks: [
        { name: "diet_ok", passed: true },
        { name: "allergen_ok", passed: true },
        { name: "budget_ok", passed: true },
        { name: "eta_ok", passed: true },
        { name: "price_math_ok", passed: true },
        { name: "policy_gate_ok", passed: true },
        { name: "geo_grounding_verified", passed: true },
      ],
    };

    if (txt.includes("__MULTI_BRANCH_DEMO__")) {
      const lines = [
        JSON.stringify({
          type: "branch_disambiguation",
          brand_query: firstKitchen.name,
          brand_root: firstKitchen.name,
          deadline_min: 30,
          all_miss_deadline: false,
          shortfall_min: null,
          outlets: [
            {
              restaurant_id: firstKitchen.restaurant_id,
              name: `${firstKitchen.name} (MG Road)`,
              cuisine: firstKitchen.cuisine,
              locality_label: "MG Road, Bengaluru",
              distance_km: 1.4,
              travel_min: 14,
              min_prep_min: 22,
              eta_min: 36,
              rating: 4.5,
              eligible_dish_count: 8,
              badges: ["Closest"],
              fits_deadline: false,
              deadline_shortfall_min: 6,
              recommended_reason: "Closest to your pin, but misses 30 min target by 6 min.",
            },
            {
              restaurant_id: secondKitchen.restaurant_id,
              name: `${firstKitchen.name} (Indiranagar)`,
              cuisine: secondKitchen.cuisine,
              locality_label: "Indiranagar, Bengaluru",
              distance_km: 2.8,
              travel_min: 12,
              min_prep_min: 12,
              eta_min: 24,
              rating: 4.8,
              eligible_dish_count: 10,
              badges: ["Best Rated", "Fastest ETA", "Deadline Pick"],
              fits_deadline: true,
              deadline_shortfall_min: 0,
              recommended_reason: "Faster kitchen (~24 min) — meets your 30 min deadline.",
            },
          ],
        }),
        JSON.stringify({ type: "glass_box_trace", ...trace }),
        JSON.stringify({ type: "text", delta: "Found 2 matching outlets. Pick the branch you want." }),
        JSON.stringify({ type: "done", usage: [] }),
      ];
      await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: lines.join("\n") + "\n" });
      return;
    }

    if (txt.includes("__WRONG_LOCALITY_DEMO__")) {
      const lines = [
        JSON.stringify({
          type: "wrong_locality_guard",
          shop_exists: true,
          shop_query: firstKitchen.name,
          restaurant_id: firstKitchen.restaurant_id,
          shop_name: firstKitchen.name,
          actual_locality: "Indiranagar, Bengaluru",
          requested_locality: "Vijayanagar",
          distance_km: 11.4,
          eta_min: 34,
          alternatives_in_locality: [
            {
              restaurant_id: secondKitchen.restaurant_id,
              name: secondKitchen.name,
              cuisine: secondKitchen.cuisine,
              rating: secondKitchen.rating,
              distance_km: 1.2,
              eta_min: 22,
              eligible_dish_count: 6,
              top_dish: {
                id: secondKitchen.dishes[0].id,
                name: secondKitchen.dishes[0].name,
                price: secondKitchen.dishes[0].price,
              },
            },
          ],
          actions: [
            {
              id: "order_actual",
              label: `Order from ${firstKitchen.name} (11.4 km away, 34 min)`,
              restaurant_id: firstKitchen.restaurant_id,
            },
            {
              id: "see_locality_spots",
              label: "See top eligible spots inside Vijayanagar",
              locality: "Vijayanagar",
              lat: 12.9719,
              lng: 77.5326,
              radius_km: 2.5,
            },
          ],
        }),
        JSON.stringify({ type: "glass_box_trace", ...trace }),
        JSON.stringify({
          type: "text",
          delta: `${firstKitchen.name} is in Indiranagar, Bengaluru (11.4 km from Vijayanagar). Choose an action below.`,
        }),
        JSON.stringify({ type: "done", usage: [] }),
      ];
      await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: lines.join("\n") + "\n" });
      return;
    }

    if (postData.source === "voice") {
      voiceRetryCounter += 1;
      const retryCount = voiceRetryCounter;
      const lines = [
        JSON.stringify({
          type: "voice_confirmation",
          raw_heard: "Collej Gate",
          candidates: [
            {
              label: "Saved Spot: College Gate",
              canonical: "College Gate",
              kind: "saved_spot",
              score: 0.79,
            },
            {
              label: "Kitchen: " + firstKitchen.name,
              canonical: firstKitchen.name,
              kind: "restaurant",
              score: 0.68,
              restaurant_id: firstKitchen.restaurant_id,
            },
          ],
          actions: ["accept", "pick_map", "type_instead"],
          retry_count: retryCount,
          suggest_typing: retryCount >= 2,
        }),
        JSON.stringify({ type: "glass_box_trace", ...trace }),
        JSON.stringify({
          type: "text",
          delta: retryCount >= 2 ? "Voice stayed ambiguous after 2 tries — tap a match or type below." : 'Voice heard "Collej Gate". Confirm your match below.',
        }),
        JSON.stringify({ type: "done", usage: [] }),
      ];
      await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: lines.join("\n") + "\n" });
      return;
    }

    await route.continue();
  });

  // Trigger Multi-Branch Disambiguation card + 1-tap selectOutlet
  await sheet.getByLabel("Ask Genie").fill("__MULTI_BRANCH_DEMO__");
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  const branchCard = sheet.locator(".branchDisambigCard");
  await expect(branchCard).toBeVisible({ timeout: 10000 });
  await expect(branchCard).toContainText("Deadline Pick");
  await expect(branchCard).toContainText("Closest");
  await branchCard.getByRole("button", { name: "Use this outlet" }).first().click();
  await expect(sheet.locator('[data-chip="selected-outlet"]')).toBeVisible({ timeout: 10000 });

  // Trigger Wrong-Locality Guard card + verify recovery button sets Area-Fence
  await sheet.getByLabel("Ask Genie").fill("__WRONG_LOCALITY_DEMO__");
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  const wlCard = sheet.locator(".wrongLocalityCard");
  await expect(wlCard).toBeVisible({ timeout: 10000 });
  await expect(wlCard).toContainText("11.4 km");
  await wlCard.getByRole("button", { name: /See top eligible spots inside Vijayanagar/i }).click();
  await expect(sheet.locator('[data-chip="area-fence"]')).toContainText("Vijayanagar", { timeout: 10000 });

  // Trigger Voice "Did You Mean...?" rescue chips + 2-retry focus
  await sheet.getByRole("button", { name: "Start voice input" }).click();
  await expect(sheet.getByLabel("Ask Genie")).toHaveValue(/Collej Gate/i, { timeout: 5000 });
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  const rescueStrip = sheet.locator(".voiceRescueStrip");
  await expect(rescueStrip).toBeVisible({ timeout: 10000 });
  await expect(rescueStrip).toContainText("Yes, use College Gate");

  // Retry 2 via voice -> auto-focuses Ask Genie input + shows bilingual retry hint
  await sheet.getByRole("button", { name: "Start voice input" }).click();
  await expect(sheet.getByLabel("Ask Genie")).toHaveValue(/Collej Gate/i, { timeout: 5000 });
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  await expect(rescueStrip.locator(".voiceRetryHint")).toBeVisible({ timeout: 10000 });
  await expect(sheet.getByLabel("Ask Genie")).toBeFocused();

  // Check Pick on Map toggle works inside voice rescue strip, then dismiss with Type instead
  await rescueStrip.getByRole("button", { name: /Pick on Map/i }).click();
  await expect(rescueStrip.locator(".voiceMapBox .mapPickerCanvas")).toBeVisible({ timeout: 10000 });
  await rescueStrip.getByRole("button", { name: "Type instead" }).click();
  await expect(rescueStrip).toHaveCount(0);

  // Also test real Hinglish saved spot chat hit (route falls through to live backend!)
  await sheet.getByLabel("Ask Genie").fill("College Gate ke paas veg khana");
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  await expect(sheet.locator(".audit")).toContainText("/7", { timeout: 15000 });
  await closeDrawer();

  // 7. Cross-check all 5 themes on BOTH Desktop (1366x900) and Mobile (390x844):
  // 0 native <select>, 0 horizontal overflow, 0 errors
  for (const vp of [
    { name: "desktop", width: 1366, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const [i, themeName] of ["ember", "candy", "garden", "wok", "dosa"].entries()) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.locator(".themeToggle").click();
      await page.locator(".themeOption").nth(i).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", themeName);
      await bar.getByText("Genie").click();
      await expect(sheet).toBeVisible();
      await expect(page.locator("select")).toHaveCount(0);
      expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await closeDrawer();
    }
  }

  // Zero auto-placed orders and zero page/console errors
  expect(await (await page.request.get("/api/orders")).json()).toEqual([]);
  expect(errors).toEqual([]);
});
