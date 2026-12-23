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
