import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import path from "node:path";

test("custom dropdowns, backdrop & Escape drawer closing, custom allergens, and 5-theme visual verification", async ({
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

  await page.goto("/#explore");
  await expect(page.locator(".metric")).toHaveCount(4);

  // Zero native <select> elements anywhere on Home / Explore
  await expect(page.locator("select")).toHaveCount(0);

  // Custom accessible ThemedSelect works via keyboard (ArrowDown + Enter) and outside click
  const etaBtn = page.getByRole("button", { name: "Maximum ETA" });
  await etaBtn.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("listbox", { name: "Maximum ETA" })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(etaBtn).toHaveAttribute("data-value", "15");
  await etaBtn.click();
  await expect(page.getByRole("listbox", { name: "Maximum ETA" })).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(page.getByRole("listbox", { name: "Maximum ETA" })).toHaveCount(0);

  // Sign up and verify custom allergens hub + 0 <select> inside Profile
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const sheet = page.locator(".drawer");
  await sheet.getByRole("button", { name: "Create account" }).click();
  await expect(sheet.locator("select")).toHaveCount(0);
  await sheet.getByLabel("Email").fill(`ui_${randomUUID()}@example.test`);
  await sheet.getByLabel(/Password/).fill("DesignPolish#2026");
  await sheet.getByLabel("Delivery address").fill("Indiranagar Stage 2, Bengaluru");
  await sheet.getByLabel("Latitude").fill("12.9716");
  await sheet.getByLabel("Longitude").fill("77.5946");
  await sheet.getByLabel("Basket limit").fill("600");
  await sheet.getByLabel("Add custom allergen").fill("mushroom");
  await sheet.getByRole("button", { name: "Add exclusion" }).click();
  await expect(sheet.locator(".customChipList")).toContainText("mushroom");
  await sheet.getByRole("button", { name: "Create account" }).click();
  await expect(sheet).toHaveCount(0, { timeout: 15000 });

  // Custom allergen persists across reload and shows inside Genie + Explore
  await page.reload();
  await expect(page.getByRole("button", { name: "Exclude allergen" })).toContainText("mushroom");
  await page.locator(".shopBar").getByRole("button", { name: "Genie" }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("select")).toHaveCount(0);
  await expect(sheet.locator('[data-chip="allergens"]')).toContainText("mushroom");
  await expect(sheet.locator(".unverifiedBanner")).toContainText("mushroom");

  async function clickOutsideSheet() {
    const box = (await sheet.boundingBox())!;
    if (box.x > 16) await page.mouse.click(box.x - 16, Math.min(240, box.y + 80));
    else await page.mouse.click(box.x + box.width / 2, Math.max(8, box.y - 16));
  }

  // Backdrop click-outside dismissal AND Escape dismissal across drawers
  await clickOutsideSheet();
  await expect(sheet).toHaveCount(0);

  await page.locator(".shopBar").getByRole("button", { name: "Orders" }).click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  await page.locator(".shopBar").getByRole("button", { name: /Cart/ }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".liveScooter")).toBeVisible();
  await clickOutsideSheet();
  await expect(sheet).toHaveCount(0);

  await page.locator(".shopBar").getByRole("button", { name: "Profile" }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".customChipList")).toContainText("mushroom");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  // Verify all 5 themes render distinct structural tokens, zero overflow, zero errors
  const seenRadii = new Set<string>();
  const screenshotDir = path.resolve(process.cwd(), "..", "evidence", "private", "ui-polish");
  for (const [idx, t] of (["ember", "candy", "garden", "wok", "dosa"] as const).entries()) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.locator(".themeToggle").click();
    await page.locator(".themeOption").nth(idx).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", t);
    const radius = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--radiusUi").trim());
    seenRadii.add(radius);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
    await page.screenshot({ path: path.join(screenshotDir, `${info.project.name}-${t}.png`), animations: "disabled" });
  }
  // Capture Explore KPI metrics + redesigned Genie drawer in active Ember theme
  await page.locator(".themeToggle").click();
  await page.locator(".themeOption").first().click();
  await page.locator("#explore").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(screenshotDir, `${info.project.name}-explore-ember.png`), animations: "disabled" });
  await page.locator(".shopBar").getByRole("button", { name: "Genie" }).click();
  await expect(sheet).toBeVisible();
  await page.screenshot({ path: path.join(screenshotDir, `${info.project.name}-genie-ember.png`), animations: "disabled" });
  await page.keyboard.press("Escape");
  expect(seenRadii.size).toBeGreaterThanOrEqual(4);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
