import {test,expect, type Page} from "@playwright/test";
import {randomUUID} from "node:crypto";

async function basket(page:Page,id="D0001",price=343){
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
  if(id==="D0001")await sheet.getByLabel("dairy").check();
  await sheet.getByRole("button",{name:"Create account"}).press("Enter");
  await expect(sheet).toHaveCount(0);
  await page.getByLabel("Search menus").fill(id);
  await expect(page.locator(".store")).toHaveCount(1);
  await page.locator(".store").press("Enter");
  await page.getByRole("button",{name:"Add to cart"}).press("Enter");
  await expect(page.locator(".summary")).toContainText("₹"+price);
  await expect(page.locator(".summary .shop")).toContainText("Cart · ₹"+price);
  await page.keyboard.press("Escape");
  await page.locator(".shopBar").getByText(/Cart/).press("Enter");
  await expect(sheet).toContainText(id);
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
  await sheet.getByRole("button",{name:"Remove"}).click();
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

test("deadline proposal needs acceptance and an independent review",async({page},info)=>{
  test.setTimeout(60000);
  const sheet=await basket(page,"D2716",138);
  await sheet.getByText(/Deadline Guardian/).click();
  await sheet.getByLabel("Cart cap").fill("100");
  await sheet.getByText("Apply targets").click();
  await expect(sheet).toContainText("save ₹46");
  await expect(sheet).toContainText("7 min faster");
  await expect(sheet).toContainText("D2724");
  await expect(sheet).toContainText("Other compatible options");
  await expect(sheet).toContainText("★ 4.8");
  await expect(sheet).toContainText("★ 4");
  await sheet.getByText("Accept and review").scrollIntoViewIfNeeded();
  if(process.env.TWIGGY_SCREENSHOTS)await page.screenshot({path:process.env.TWIGGY_SCREENSHOTS+"/"+info.project.name+"-swap.png",animations:"disabled"});
  await sheet.getByText("Accept and review").click();
  await expect(sheet).toContainText("Review your order");
  await expect(sheet.getByRole("button",{name:/Approve/})).toContainText("₹92");
  expect(await (await page.request.get("/api/orders")).json()).toEqual([]);
  await sheet.getByRole("button",{name:"Decline"}).click();
  await expect(sheet).toContainText("cart is unchanged");
});

test("second tab changes invalidate review, network failures preserve the basket",async({page})=>{
  test.setTimeout(60000);
  const sheet=await basket(page);
  await sheet.getByRole("button",{name:/Preview simulated/}).click();
  await expect(sheet).toContainText("Review your order");
  const origin=new URL(page.url()).origin;
  const mutation=await page.request.post("/api/tools/edit_cart",{headers:{Origin:origin},data:{action:"set",quantity:2,dish_id:"D0001"}});
  expect((await mutation.json()).total).toBe(686);
  await sheet.getByRole("button",{name:/Approve/}).click();
  await expect(sheet).toContainText("₹686");
  expect(await (await page.request.get("/api/orders")).json()).toEqual([]);
  await page.route("**/api/tools/edit_cart",route=>route.abort());
  await sheet.getByLabel("Decrease quantity").click();
  await expect(sheet.getByRole("alert").first()).toBeVisible();
  await expect(sheet.locator("h3").first()).toContainText("₹686");
  await page.unroute("**/api/tools/edit_cart");
  await page.request.post("/api/logout",{headers:{Origin:origin},data:{}});
  await sheet.getByLabel("Decrease quantity").click();
  await expect(sheet.getByRole("heading",{name:"Sign in"})).toBeVisible();
});
