import { test, expect, type Locator } from "@playwright/test";

test("five different scenes turn with scroll and the choice survives reload", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const price = page.getByLabel("Maximum price");
  await price.fill("421");
  const posters = new Set<string>();
  for (const theme of ["ember", "candy", "garden", "wok", "dosa"]) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.locator(".themeToggle").click();
    const options = page.locator(".themeOption");
    await expect(options).toHaveCount(5);
    await options.nth(posters.size).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const poster = page.locator(".bowl img");
    await poster.evaluate((el: HTMLImageElement) => el.decode());
    posters.add((await poster.getAttribute("src"))!);
    await expect(price).toHaveValue("421");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-frame", "0");
    await page.evaluate(() =>
      window.scrollTo({ top: 180, behavior: "instant" }),
    );
    await expect
      .poll(async () => Number(await canvas.getAttribute("data-frame")))
      .toBeGreaterThan(2);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(posters.size).toBe(5);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dosa");
  await page.locator(".themeToggle").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".themeToggle")).toBeFocused();
  await expect(page.locator(".chooser")).toBeHidden();
});
test("the featured image, zoom, expanded viewer and kitchen menu stay in sync", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  await page.goto("/#explore");
  const kitchen = page.locator(".store").first();
  await expect(kitchen).toBeVisible();
  async function checkTilt(card: Locator) {
    if (info.project.name !== "laptop") return;
    await card.hover({ position: { x: 35, y: 26 } });
    await expect
      .poll(() => card.evaluate((e) => getComputedStyle(e).transform))
      .toContain("matrix3d");
  }
  await checkTilt(kitchen);
  const name = await kitchen.locator(".featuredName").innerText();
  const art = (await kitchen
    .locator("img.menuArt")
    .getAttribute("src"))!.replace("thumb", "food");
  await kitchen.click();
  const summary = page.locator(".summary h3");
  const image = page.locator(".dishShow img");
  const percent = page.locator(".dishShow .percent");
  await expect(summary).toHaveText(name);
  await expect(image).toHaveAttribute("src", art);
  await image.evaluate((el: HTMLImageElement) => el.decode());
  const lens = page.locator(".dishShow .lens");
  await lens.hover();
  await expect(percent).toHaveText(
    info.project.name === "laptop" ? "135%" : "100%",
  );
  await lens.click();
  await expect(percent).toHaveText("200%");
  await page.getByLabel("Zoom out", { exact: true }).click();
  await expect(percent).toHaveText("150%");
  await percent.click();
  await expect(percent).toHaveText("100%");
  await page.locator(".expand").click();
  const expanded = page.locator(".imageDialog");
  await expect(expanded).toBeVisible();
  await expect(expanded.locator("img")).toHaveAttribute("src", art);
  await expanded.getByLabel("Zoom in", { exact: true }).click();
  await page.keyboard.press("=");
  await page.keyboard.press("=");
  await page.keyboard.press("=");
  await expect(expanded.locator(".percent")).toHaveText("300%");
  await page.keyboard.press("Escape");
  await expect(expanded).toHaveCount(0);
  await expect(summary).toBeVisible();
  await page.getByLabel("Next dish").click();
  const rows = page.locator(".menuList .dish");
  await expect(rows).toHaveCount(25);
  const second = await rows.nth(1).locator("b").innerText();
  await expect(summary).toHaveText(second);
  await page.getByLabel("Previous dish").click();
  await expect(summary).toHaveText(name);
  await page.locator(".jump").click();
  await expect(rows.nth(1)).toBeInViewport();
  await checkTilt(rows.nth(1));
  await rows.nth(1).click();
  await expect(summary).toHaveText(second);
  await expect(image).toHaveAttribute(
    "src",
    (await rows.nth(1).locator("img").getAttribute("src"))!.replace(
      "thumb",
      "food",
    ),
  );
  await expect(image).toBeInViewport();
  await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".menuList .warn").first()).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(kitchen).toBeFocused();
});
test("an individual dish opens on its own illustration and price", async ({
  page,
}) => {
  await page.goto("/#explore");
  await page.locator(".metric").nth(2).click();
  const card = page.locator(".dishCard").nth(1);
  const id = await card.locator(".storeInfo b").innerText();
  const price = await card.locator(".storeBottom b").innerText();
  const art = (await card.locator("img.menuArt").getAttribute("src"))!.replace(
    "thumb",
    "food",
  );
  await card.click();
  await expect(page.locator(".summary h3")).toHaveText(id);
  await expect(page.locator(".facts b")).toHaveText(price);
  await expect(page.locator(".dishShow img")).toHaveAttribute("src", art);
  await expect(page.locator(".dish.chosen b")).toHaveText(id);
});

test("regional and size labels resolve to one illustration without changing the dish", async ({
  page,
}) => {
  await page.goto("/#explore");
  await page.getByRole("button", { name: "City", exact: true }).click();
  await page.getByRole("option", { name: "Delhi" }).click();
  await page.getByLabel("Search menus").fill("Veg Thali (Coastal) (");
  const card = page.locator(".store").filter({ hasText: "Veg Thali (Coastal) (" }).first();
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  const name = await card.locator(".featuredName").innerText();
  const art = card.locator(".menuArt");
  await expect(art).toHaveAttribute("src", "/assets/thumb/veg-thali.webp");
  await art.evaluate((el: HTMLImageElement) => el.decode());
  await card.click();
  await expect(page.locator(".summary h3")).toHaveText(name);
  const large = page.locator(".dishShow img");
  await expect(large).toHaveAttribute("src", "/assets/food/veg-thali.webp");
  await large.evaluate((el: HTMLImageElement) => el.decode());
});
