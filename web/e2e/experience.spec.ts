import { expect, test } from "@playwright/test";
test("the four cards use real filtered rows and keep price and time together", async ({
  page,
}) => {
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/browse") && r.status() === 200,
  );
  await page.goto("/");
  const live = await (await response).json();
  const dishes = live.restaurants.flatMap((r: any) => r.dishes);
  const metrics = page.locator(".metric");
  const rows = page.locator(".store");
  await expect(metrics).toHaveCount(4);
  await expect(metrics.nth(1).locator("strong")).toHaveText(
    String(dishes.length),
  );
  await metrics.nth(1).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Dishes by rating" }),
  ).toBeVisible();
  await expect(rows.first().locator(".rating")).toHaveText(
    Math.max(...dishes.map((d: any) => d.rating)).toFixed(1),
  );
  await page.locator(".more").click();
  await expect(rows).toHaveCount(24);
  for (const mode of [2, 3]) {
    const sort = mode === 2 ? "price" : "eta_min",
      other = mode === 2 ? "eta_min" : "price";
    const sorted = [...dishes].sort(
      (a, b) => a[sort] - b[sort] || a[other] - b[other] || b.rating - a.rating,
    );
    await metrics.nth(mode).click();
    await expect(metrics.nth(mode)).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(12);
    for (let i = 0; i < 12; i++) {
      await expect(rows.nth(i)).toContainText(sorted[i].name);
      await expect(rows.nth(i).locator(".storeBottom b")).toHaveText(
        "₹" + sorted[i].price,
      );
      await expect(rows.nth(i)).toContainText(sorted[i].eta_min + " min");
    }
    await expect(rows.first().locator(".prep")).toHaveText(
      "Prep " + sorted[0].prep_minutes + "m",
    );
    await expect(rows.first().locator(".travel")).toHaveText(
      "Travel " + (sorted[0].eta_min - sorted[0].prep_minutes) + "m",
    );
    await rows.first().click();
    await expect(page.locator("dialog .dish").first()).toContainText(
      sorted[0].id,
    );
    await expect(page.locator("dialog .dish.chosen")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.infoDialog")).not.toBeVisible();
    await expect(rows.first()).toBeFocused();
  }
  await metrics.nth(0).click();
  await expect(
    page.getByRole("heading", { name: "Kitchens by rating" }),
  ).toBeVisible();
  await expect(page.locator(".dishCard")).toHaveCount(0);
  await expect(rows.first()).toContainText(live.restaurants[0].name);
  await page.getByRole("button", { name: "Exclude allergen" }).click();
  await page.getByRole("option", { name: "No peanut" }).click();
  await page.getByLabel("Maximum price").fill("299");
  await page.getByRole("button", { name: "Maximum ETA" }).click();
  await page.getByRole("option", { name: "≤ 30 min" }).click();
  await page.locator(".heat").click();
  await expect(metrics.nth(1).locator("strong")).toHaveText("4");
  await page.getByLabel("Maximum price").fill("271");
  await expect(page.locator(".empty")).toBeVisible();
  await metrics.nth(3).click();
  await expect(page.locator(".store")).toHaveCount(0);
  await page.locator(".empty button").click();
  await expect(page.getByRole("button", { name: "Exclude allergen" })).toHaveAttribute("data-value", "peanut");
  await expect(page.getByLabel("Maximum price")).toHaveValue("271");
  await expect(page.getByRole("button", { name: "Diet", exact: true })).toHaveAttribute("data-value", "veg");
  await expect(rows.first()).toBeVisible();
});
test("scroll moves the rendered angle and pause and reduced motion are respected", async ({
  page,
}, info) => {
  const errors: string[] = [];
  const seq: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().match(/bowl-(?!00)\d\d\.webp/)) seq.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator(".metric")).toHaveCount(4);
  await expect(page.locator(".bowl img")).toHaveJSProperty("complete", true);
  const box = await page.locator(".bowl img").boundingBox();
  const size = page.viewportSize()!;
  if (info.project.name === "phone") {
    expect(Math.abs(box!.x + box!.width / 2 - size.width / 2)).toBeLessThan(3);
    expect(seq).toEqual([]);
    await page.getByRole("button", { name: "Enable motion" }).click();
  }
  const scroll = (n: number) =>
    page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), n);
  await scroll(190);
  await expect
    .poll(async () =>
      Number(await page.locator("canvas").getAttribute("data-frame")),
    )
    .toBeGreaterThan(3);
  const move = await page.evaluate(() =>
    document.querySelector(".delivery g:last-child")?.getAttribute("transform"),
  );
  await scroll(0);
  await expect(page.locator("canvas")).toHaveAttribute("data-frame", "0");
  expect(
    await page.evaluate(() =>
      document
        .querySelector(".delivery g:last-child")
        ?.getAttribute("transform"),
    ),
  ).not.toBe(move);
  await page.getByRole("button", { name: "Pause motion" }).click();
  await scroll(175);
  await expect(page.locator("canvas")).toHaveAttribute("data-frame", "0");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Enable motion" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Explore menus" }).click();
  await expect(page.locator(".metric").first()).toBeInViewport();
  expect(errors).toEqual([]);
});
test("the hero poster remains usable when a motion asset is missing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let blocked = 0;
  await page.route("**/assets/feast/bowl-*.webp", (r) => {
    if (r.request().url().endsWith("00.webp")) return r.continue();
    blocked++;
    return r.abort();
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Explore menus" }).click();
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await expect(page.locator(".metric").first()).toBeInViewport();
  await expect(page.locator(".store").first()).toBeVisible();
  await expect(page.locator(".bowl img")).toHaveCSS("opacity", "1");
  expect(
    await page
      .locator(".bowl img")
      .evaluate((e: HTMLImageElement) => e.naturalWidth),
  ).toBeGreaterThan(0);
  await expect(page.locator("canvas")).toHaveAttribute("data-frame", "0");
});
test("hover tilt, pause, a new city and the price-only empty state", async ({
  page,
}, info) => {
  await page.goto("/#explore");
  const metric = page.locator(".metric").nth(2);
  await expect(metric).toBeVisible();
  if (info.project.name === "laptop") {
    await metric.hover({ position: { x: 23, y: 22 } });
    await expect
      .poll(() => metric.evaluate((el) => el.style.getPropertyValue("--turnY")))
      .toContain("deg");
    await expect
      .poll(() => metric.evaluate((el) => getComputedStyle(el).transform))
      .toContain("matrix3d");
    await page.getByLabel("Pause motion").click();
    await expect(metric).toBeInViewport();
    await metric.hover();
    await expect(metric).toHaveCSS("transform", "none");
  }
  await page.getByRole("button", { name: "City", exact: true }).click();
  await page.getByRole("option", { name: "Pune" }).click();
  await expect(page.locator(".sectionHead")).toContainText("Pune");
  await page.getByLabel("Maximum price").fill("1");
  await page.getByRole("button", { name: "Edit price limit" }).click();
  await expect(page.getByLabel("Maximum price")).toBeFocused();
  await page.getByLabel("Maximum price").fill("500");
  await expect(page.locator(".store").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
