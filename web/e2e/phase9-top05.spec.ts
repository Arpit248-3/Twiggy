import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("Phase 9 Top-0.5%: ETA bands, AgentOps drawer probes, Beat-Last-Order, Split-Bill UPI QR & 5 themes", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  const opsGuestCalls: string[] = [];
  let signedIn = false;
  let expect422 = false;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() !== "error") return;
    if (!signedIn && e.text().includes("401 (Unauthorized)")) return;
    if (expect422 && e.text().includes("422")) return;
    errors.push(e.text());
  });
  page.on("request", (req) => {
    if (!signedIn && req.url().includes("/api/ops/")) opsGuestCalls.push(req.url());
  });

  // 1. Guest mode: 0 calls to /api/ops/* and 0 console errors on Inspect Genie
  await page.goto("/#explore");
  const shopScope = page.locator(".shop");
  const bar = page.locator(".shopBar");
  const inspectBtn = shopScope.getByRole("button", { name: /Inspect Genie/i });
  await inspectBtn.click();
  const opsDialog = page.locator("dialog.agentOpsDialog");
  await expect(opsDialog).toBeVisible();
  await expect(opsDialog).toContainText("Sign in to Inspect Genie");
  expect(opsGuestCalls).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(opsDialog).not.toBeVisible();

  // Check Probabilistic ETA bands on Matching Dishes view
  await page.locator(".metric").nth(1).click();
  const firstEtaPill = page.locator(".store.dishCard .etaBandPill").first();
  await expect(firstEtaPill).toBeVisible({ timeout: 10000 });
  await expect(firstEtaPill).toContainText(/\d+–\d+m/);

  // 2. Sign up isolated Bengaluru account cleanly
  const signupRes = await page.request.post("/api/signup", {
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
        budget: 1500,
      },
    },
  });
  expect(signupRes.ok()).toBeTruthy();
  signedIn = true;

  await page.reload();
  await page.locator("#explore").scrollIntoViewIfNeeded();
  await expect(bar).toContainText("Saved preferences", { timeout: 10000 });

  const sheet = page.locator("dialog.drawer").first();

  async function dismissBackdrop(dlg: ReturnType<typeof page.locator>) {
    const box = await dlg.boundingBox();
    expect(box).toBeTruthy();
    if (box!.x > 20) {
      await page.mouse.click(5, Math.min(200, Math.max(20, box!.y + 40)));
    } else {
      await page.mouse.click(40, Math.max(5, box!.y - 20));
    }
  }

  // 3. Open Inspect Genie authenticated: verify metrics + run 2 sandboxed Judge Probes + Escape/backdrop close
  await inspectBtn.click();
  await expect(opsDialog).toBeVisible();
  await expect(opsDialog.locator(".opsKpiGrid")).toBeVisible({ timeout: 10000 });
  await expect(opsDialog).toContainText("Cold vs Cached Latency");
  await expect(opsDialog).toContainText("SQL Cache Hit Rates");

  const probeCards = opsDialog.locator(".opsProbeCard");
  await probeCards.nth(0).getByRole("button", { name: /Run probe/i }).click();
  await expect(probeCards.nth(0)).toContainText("PASS", { timeout: 10000 });
  await expect(probeCards.nth(0)).toContainText("0 Cart Mutations verified");

  await probeCards.nth(1).getByRole("button", { name: /Run probe/i }).click();
  await expect(probeCards.nth(1)).toContainText("PASS", { timeout: 10000 });
  await expect(probeCards.nth(1)).toContainText("0 Cart Mutations verified");

  // Backdrop click dismissal
  await dismissBackdrop(opsDialog);
  await expect(opsDialog).not.toBeVisible();

  // Re-open & Escape dismissal
  await inspectBtn.click();
  await expect(opsDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opsDialog).not.toBeVisible();

  // Confirm 0 cart mutations after probes
  const cartAfterProbes = await (await page.request.post("/api/tools/view_cart", { headers: { Origin: baseURL! }, data: {} })).json();
  expect(cartAfterProbes.lines).toEqual([]);

  // 4. Open Genie -> Beat My Last Order shows honest zero-history state before first order
  await bar.getByRole("button", { name: "Genie", exact: true }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: /Beat My Last Order/i }).click();
  const beatCard = sheet.locator(".beatLastCard");
  await expect(beatCard).toBeVisible({ timeout: 10000 });
  await expect(beatCard).toContainText(/No previous orders yet/i);
  await page.keyboard.press("Escape");
  await expect(sheet).not.toBeVisible();

  // 5. Add a dish cleanly & place a simulated order so Beat-My-Last-Order has real history
  const addRes = await page.request.post("/api/tools/add_to_cart", {
    headers: { Origin: baseURL! },
    data: { dish_id: "D0001", quantity: 1 },
  });
  expect(addRes.ok()).toBeTruthy();

  await bar.getByRole("button", { name: /Cart/i }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".etaBandPill").first()).toBeVisible({ timeout: 10000 });
  await sheet.getByRole("button", { name: /Preview simulated order/i }).click();
  await expect(sheet.locator(".reviewCard")).toBeVisible({ timeout: 10000 });
  await sheet.getByRole("button", { name: /Approve · ₹/i }).click();
  await expect(bar).toContainText("Cart · ₹0", { timeout: 10000 });

  // Inside Orders drawer -> click Beat My Last Order -> side-by-side comparison renders
  await expect(sheet.locator("dialog.drawer, .orderCard").first()).toBeVisible({ timeout: 10000 });
  await sheet.getByRole("button", { name: /Beat My Last Order/i }).click();
  await expect(beatCard).toContainText("Last Order Baseline", { timeout: 10000 });
  await expect(beatCard).toContainText("Today’s Pareto Upgrades");
  await expect(beatCard.locator(".beatAddBtn").first()).toBeVisible();

  // Also test order-level Split Bill & UPI QR toggle in Orders
  await sheet.getByRole("button", { name: /Split Bill & UPI QR/i }).first().click();
  const splitCard = sheet.locator(".splitBillCard").first();
  await expect(splitCard).toBeVisible({ timeout: 10000 });
  await expect(splitCard).toContainText(/Sum matches ₹/i);

  // WhatsApp split copy
  await splitCard.getByRole("button", { name: /Copy WhatsApp Split/i }).click();
  await expect(splitCard).toContainText("Copied WhatsApp Split");

  // Invalid VPA rejected inline cleanly (422)
  expect422 = true;
  await splitCard.getByLabel(/Host UPI ID/i).fill("not-a-valid-vpa");
  await splitCard.getByRole("button", { name: /Generate UPI Links/i }).click();
  await expect(splitCard.locator(".splitFieldError")).toContainText(/Invalid UPI VPA/i, { timeout: 10000 });
  expect422 = false;

  // Valid VPA generates local pure-<svg> QR + Payee VPA + manual Paid checkbox
  await splitCard.getByLabel(/Host UPI ID/i).fill("squad.host@okicici");
  await splitCard.getByLabel("Payee Name").fill("Aarav Host");
  await splitCard.getByLabel(/GST ₹/i).fill("18");
  await splitCard.getByRole("button", { name: /Generate UPI Links/i }).click();
  const qrSvg = splitCard.locator(".upiQrBox svg.upiQrSvg").first();
  await expect(qrSvg).toBeVisible({ timeout: 10000 });
  await expect(splitCard).toContainText("squad.host@okicici");
  await expect(splitCard.locator("a.upiPayLink").first()).toHaveAttribute("href", /^upi:\/\/pay\?.*cu=INR/);

  await splitCard.getByRole("checkbox").first().check();
  await expect(splitCard).toContainText(/1\/\d+ paid/);

  await page.keyboard.press("Escape");
  await expect(sheet).not.toBeVisible();

  // 6. Test Squad Feast inside Genie also attaches SplitBillCard automatically
  await bar.getByRole("button", { name: "Genie", exact: true }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: /Squad Feast/i }).click();
  await sheet.getByLabel(/Paste WhatsApp chat/i).fill("Me: veg no peanuts, Sam wants veg");
  await sheet.getByRole("button", { name: "Review paste" }).click();
  await expect(sheet.getByRole("button", { name: "Find a shared kitchen" })).toBeEnabled({ timeout: 10000 });
  await sheet.getByRole("button", { name: "Find a shared kitchen" }).click();
  const squadSplit = sheet.locator(".splitBillCard").first();
  await expect(squadSplit).toBeVisible({ timeout: 15000 });
  await expect(squadSplit).toContainText(/Sum matches ₹/i);
  await page.keyboard.press("Escape");

  // 7. Responsive & 5-Theme Parity Audit (1366x900 desktop & 390x844 mobile)
  for (const vp of [
    { width: 1366, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    for (const [i, themeName] of ["ember", "candy", "garden", "wok", "dosa"].entries()) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.locator(".themeToggle").click();
      await page.locator(".themeOption").nth(i).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", themeName);
      await expect(page.locator("select")).toHaveCount(0);

      await inspectBtn.click();
      await expect(opsDialog).toBeVisible();
      expect(await opsDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await page.keyboard.press("Escape");
      await expect(opsDialog).not.toBeVisible();
    }
  }

  // Only 1 intentionally placed order; zero unintended orders; zero console/page errors
  const finalOrders = await (await page.request.get("/api/orders")).json();
  expect(finalOrders.length).toBe(1);
  expect(errors).toEqual([]);
});
