import {test,expect, type Page} from "@playwright/test";
import {randomUUID} from "node:crypto";

async function basket(page:Page){
  await page.goto("/#explore");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  const sheet=page.locator(".drawer");
  await sheet.getByRole("button",{name:"Create account"}).click();
  await sheet.getByLabel("Email").fill(randomUUID()+"@example.test");
  await sheet.getByLabel(/Password/).fill(randomUUID());
  await sheet.getByLabel("Delivery address").fill("Test pin");
  await sheet.getByLabel("Latitude").fill("12.9716");
  await sheet.getByLabel("Longitude").fill("77.5946");
  await sheet.getByLabel("Basket limit").fill("1000");
  await sheet.getByLabel("peanut").check();
  await sheet.getByLabel("dairy").check();
  await sheet.getByRole("button",{name:"Create account"}).press("Enter");
  await expect(sheet).toHaveCount(0);
  await page.getByLabel("Search menus").fill("D0001");
  await expect(page.locator(".store")).toHaveCount(1);
  await page.locator(".store").press("Enter");
  await page.getByRole("button",{name:"Add to cart"}).press("Enter");
  await expect(page.locator(".summary")).toContainText("₹343");
  await expect(page.locator(".summary .shop")).toContainText("Cart · ₹343");
  await page.keyboard.press("Escape");
  await page.locator(".shopBar").getByText(/Cart/).press("Enter");
  await expect(sheet).toContainText("D0001");
  return sheet;
}

test("saved profile, quantity, guard and reload use the real server",async({page},info)=>{
  const sheet=await basket(page);
  await expect(sheet.getByLabel("Increase quantity")).toBeEnabled();
  await sheet.getByLabel("Increase quantity").press("Enter");
  await expect(sheet.locator("h3")).toContainText("₹686");
  await expect(sheet.getByLabel("Increase quantity")).toBeEnabled();
  await sheet.getByLabel("Increase quantity").press("Enter");
  await expect(sheet).toContainText("₹29 over");
  await page.reload();
  await page.locator(".shopBar").getByText(/Cart/).click();
  await expect(sheet.locator("h3")).toContainText("₹686");
  expect(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  if(process.env.TWIGGY_SCREENSHOTS)await page.screenshot({path:process.env.TWIGGY_SCREENSHOTS+"/"+info.project.name+"-cart.png"});
  await sheet.getByLabel("Lock",{exact:true}).click();
  await expect(sheet.getByLabel("Unlock")).toBeVisible();
  await sheet.getByText("Remove").click();
  await expect(sheet).toContainText("basket is empty");
});

test("keyboard review, decline, place, reload, push and cancellation",async({page},info)=>{
  test.setTimeout(65000);
  const sheet=await basket(page);
  async function enter(name:RegExp){
    const button=sheet.getByRole("button",{name});
    await expect(button).toBeEnabled();
    await button.press("Enter");
  }
  await enter(/Preview simulated/);
  await expect(sheet).toContainText("Review your order");
  await enter(/Decline/);
  await expect(sheet).toContainText("cart is unchanged");
  expect(await (await page.request.get("/api/orders")).json()).toEqual([]);
  await enter(/Preview simulated/);
  await enter(/Approve/);
  await expect(sheet).toContainText("placed");
  await expect(sheet).toContainText("Live updates");
  const orders=await (await page.request.get("/api/orders")).json();
  expect(orders).toHaveLength(1);expect(orders[0].cart.total).toBe(343);
  if(process.env.TWIGGY_SCREENSHOTS)await page.screenshot({path:process.env.TWIGGY_SCREENSHOTS+"/"+info.project.name+"-order.png",animations:"disabled"});
  await page.reload();
  await page.locator(".shopBar").getByText("Orders").click();
  await enter(/Cancel simulated/);
  await expect(sheet).toContainText("cancelled");
  const after=await (await page.request.get("/api/orders")).json();
  expect(after).toHaveLength(1);expect(after[0].status).toBe("CANCELLED");
});
