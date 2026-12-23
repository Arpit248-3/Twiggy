import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";

test("live chat targets, refusal, receipt, decline and cart controls",async({page,baseURL},info)=>{
  test.setTimeout(90000);
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",msg=>{if(msg.type()==="error")errors.push(msg.text())});
  const headers={Origin:baseURL!};
  const signup=await page.request.post("/api/signup",{headers,data:{
    email:randomUUID()+"@example.test",password:randomUUID(),
    profile:{address:"Test pin",lat:12.9716,lng:77.5946,city:"Bengaluru",budget:500,allergens:[],diet:"veg"}
  }});
  expect(signup.ok()).toBeTruthy();
  await page.goto("/#explore");
  await page.locator(".shopBar").getByText("Genie").click();
  const sheet=page.locator(".drawer");
  const ask=async(text:string)=>{
    await sheet.getByLabel("Ask Genie").fill(text);
    await sheet.getByRole("button",{name:"Send",exact:true}).click();
    await expect(sheet.locator(".chatLog p").last()).toContainText("Genie ·");
  };
  await ask("Chennai mein ek veg meal bhej do under 400");
  await expect(sheet.locator('[data-chip="budget"]')).toContainText("₹399");
  await expect(sheet.locator(".chatLog")).toContainText("Chennai");
  await ask("order Chinese food in Bengaluru I have a soy allergy");
  await expect(sheet.locator('[data-chip="allergens"]')).toContainText("soy");
  await expect(sheet.locator(".chatLog")).toContainText("No eligible Chinese");
  await expect(page.locator('select[aria-label="Exclude allergen"] option:checked')).toContainText("soy");
  await expect(sheet.locator(".miniBasket")).toContainText("Empty basket");
  const add=()=>page.request.post("/api/tools/add_to_cart",{headers,data:{dish_id:"D0001"}});
  expect((await (await add()).json()).total).toBe(343);
  await page.reload();
  await page.locator(".shopBar").getByText("Genie").click();
  await sheet.getByText("Preview simulated order").click();
  await expect(sheet.locator(".chatLog p").last()).toContainText("₹343");
  await expect(sheet.getByText("Review your order")).toBeVisible();
  await sheet.getByRole("button",{name:"Decline"}).click();
  const notice=sheet.locator(".genieNotice");
  await expect(notice).toContainText("cart is unchanged");
  await expect(notice).toBeInViewport({ratio:1});
  expect(await notice.evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.getBoundingClientRect().top>=document.querySelector(".drawerHead")!.getBoundingClientRect().bottom-1)).toBe(true);
  expect(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  if(process.env.TWIGGY_SCREENSHOTS)await page.screenshot({path:process.env.TWIGGY_SCREENSHOTS+"/"+info.project.name+"-decline.png",animations:"disabled"});
  await sheet.getByText(/Manage cart/).click();
  await sheet.getByText("Remove D0001").click();
  await expect(sheet.locator(".miniBasket")).toContainText("Empty basket");
  expect((await (await add()).json()).total).toBe(343);
  await page.reload();
  await page.locator(".shopBar").getByText("Genie").click();
  await sheet.getByText(/Manage cart/).click();
  await sheet.getByText("Clear cart").click();
  await expect(sheet.locator(".miniBasket")).toContainText("Empty basket");
  expect(await (await page.request.get("/api/orders")).json()).toEqual([]);
  expect(errors).toEqual([]);
});
