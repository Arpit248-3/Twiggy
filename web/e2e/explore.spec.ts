import { test, expect } from "@playwright/test";
test("read-only menu responds to the filters and exposes no checkout", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator(".metric")).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  await expect(
    page.getByText("Matching dishes", { exact: true }),
  ).toBeVisible();
  if (process.env.TWIGGY_SCREENSHOTS) await page.waitForTimeout(500);
  if (process.env.TWIGGY_SCREENSHOTS)
    await page.screenshot({
      path: process.env.TWIGGY_SCREENSHOTS + "/" + info.project.name + ".png",
      animations: "disabled",
    });
  await page.getByRole("link", { name: "Explore menus" }).click();
  await page.getByRole("button", { name: "City" }).click();
  await page.getByRole("option", { name: "Bengaluru" }).click();
  await page.getByRole("button", { name: "Diet" }).click();
  await page.getByRole("option", { name: "Vegetarian" }).click();
  await page.getByRole("button", { name: "Exclude allergen" }).click();
  await page.getByRole("option", { name: "No peanut" }).click();
  await page.getByLabel("Maximum price").fill("299");
  await page.getByRole("button", { name: "Maximum ETA" }).click();
  await page.getByRole("option", { name: "≤ 30 min" }).click();
  await page.getByRole("button", { name: "Spicy 4+" }).click();
  await expect(page.locator(".metric strong").nth(1)).toHaveText("4");
  await expect(page.locator(".store")).toHaveCount(4);
  await page.locator(".store").filter({ hasText: "Sweet Corner 85" }).click();
  await expect(page.locator("dialog .dish")).toHaveCount(25);
  await expect(
    page.locator("dialog .dish").filter({ hasText: "D2114" }),
  ).toContainText("₹272");
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByLabel("Maximum price").fill("90");
  await expect(page.getByText(/No dishes match/)).toBeVisible();
  await expect(page.locator(".metric strong").nth(1)).toHaveText("0");
  await expect(page.locator(".store")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
