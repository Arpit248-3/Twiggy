import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("4x habit promotion dislike toggle persistence and cross-city recipient mode", async ({ page }) => {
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
  await expect(page.locator("select")).toHaveCount(0);

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const sheet = page.locator(".drawer");
  await sheet.getByRole("button", { name: "Create account" }).click();
  await sheet.getByLabel("Email").fill(`p5_${randomUUID()}@example.test`);
  await sheet.getByLabel(/Password/).fill("Phase5Guard#2026");
  await sheet.getByLabel("Delivery address").fill("Indiranagar 100ft Rd, Bengaluru");
  await sheet.getByLabel("Latitude").fill("12.9716");
  await sheet.getByLabel("Longitude").fill("77.5946");
  await sheet.getByLabel("Basket limit").fill("500");
  await sheet.getByRole("button", { name: "Create account" }).click();
  await expect(sheet).toHaveCount(0, { timeout: 15000 });

  await page.locator(".shopBar").getByRole("button", { name: "Genie" }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("select")).toHaveCount(0);

  const sendMsg = async (msg: string) => {
    await sheet.getByLabel("Ask Genie").fill(msg);
    await sheet.getByRole("button", { name: "Send", exact: true }).click();
    await expect(sheet.locator(".chatLog p").last()).toContainText("Genie ·", { timeout: 10000 });
  };

  // Turns 1..3 must NOT show 4x habit promotion card; Turn 4 triggers it cleanly.
  await sendMsg("no cilantro");
  await expect(sheet.getByRole("region", { name: "Habit confirmation" })).toHaveCount(0);
  await sendMsg("avoid cilantro");
  await expect(sheet.getByRole("region", { name: "Habit confirmation" })).toHaveCount(0);
  await sendMsg("without cilantro");
  await expect(sheet.getByRole("region", { name: "Habit confirmation" })).toHaveCount(0);
  await sendMsg("bina cilantro");

  const habitCard = sheet.getByRole("region", { name: "Habit confirmation" });
  await expect(habitCard).toBeVisible();
  await expect(habitCard).toContainText("cilantro");
  await expect(habitCard).toContainText("Excluded 4×");
  await habitCard.getByRole("button", { name: "Save as Dietary Dislike (Toggleable)" }).click();

  const dislikeBtn = sheet.locator('[data-dislike="cilantro"]');
  await expect(dislikeBtn).toBeVisible();
  await expect(dislikeBtn).toHaveAttribute("aria-pressed", "true");

  // Flip dislike OFF and verify persistence across F5 reload
  await dislikeBtn.click();
  await expect(dislikeBtn).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await page.locator(".shopBar").getByRole("button", { name: "Genie" }).click();
  await expect(sheet.locator('[data-dislike="cilantro"]')).toHaveAttribute("aria-pressed", "false");

  // Cross-city request triggers Recipient Switch Card without silently mutating home profile
  await sendMsg("order veg meal in Pune");
  const recCard = sheet.getByRole("region", { name: "Cross-city recipient switch" });
  await expect(recCard).toBeVisible();
  await recCard.getByRole("button", { name: /Order for someone in Pune/i }).click();
  await recCard.getByLabel("Name").fill("Aarav");
  await recCard.getByLabel(/Address in Pune/).fill("FC Road, Deccan, Pune");
  await expect(recCard.locator("select")).toHaveCount(0);
  await recCard.getByRole("button", { name: "Switch delivery to Pune" }).click();

  const banner = sheet.getByTestId("recipient-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Aarav");
  await expect(banner).toContainText("Pune");
  await expect(sheet.locator('[data-chip="city"]')).toContainText("Pune");

  // Close drawer, reload, and confirm recipient mode persists cleanly across reload & Back to Self restores Home
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("#explore .sectionHead")).toContainText("Pune");
  await page.reload();
  await expect(page.getByTestId("recipient-banner")).toContainText("Aarav");
  await expect(page.locator("#explore .sectionHead")).toContainText("Pune");
  await page.getByTestId("recipient-banner").getByRole("button", { name: "Back to Self" }).click();
  await expect(page.getByTestId("recipient-banner")).toHaveCount(0);
  await expect(page.locator("#explore .sectionHead")).toContainText("Bengaluru");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow).toBe(false);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
