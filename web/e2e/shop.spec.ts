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
  await expect(sheet).toHaveCount(0,{timeout:15000});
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

test("aborting SSE stream reconnects with Last-Event-ID and zero duplicate order events",async({page})=>{
  test.setTimeout(60000);
  const sheet=await basket(page);
  await sheet.getByRole("button",{name:/Preview simulated/}).click();
  await expect(sheet).toContainText("Review your order");
  await sheet.getByRole("button",{name:/Approve/}).click();
  await expect(sheet).toContainText("placed");
  const initialOrders=await (await page.request.get("/api/orders")).json();
  expect(initialOrders).toHaveLength(1);
  const firstEventId=String(initialOrders[0].events[0].id);
  const firstEventPayload=JSON.stringify(initialOrders[0].events[0]);

  await page.getByLabel(/Minimise panel|Close panel/).click();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const wireLastIds:string[]=[];
  cdp.on("Network.requestWillBeSentExtraInfo",(ev)=>{
    const hdr=ev.headers["Last-Event-ID"]??ev.headers["last-event-id"];
    if(hdr)wireLastIds.push(String(hdr));
  });
  let streamCalls=0;
  await page.route("**/api/events",async(route)=>{
    streamCalls+=1;
    if(streamCalls===1){
      await route.fulfill({
        status:200,
        headers:{"Content-Type":"text/event-stream","Cache-Control":"no-cache"},
        body:`retry: 100\n\nid: ${firstEventId}\ndata: ${firstEventPayload}\n\n`,
      });
      return;
    }
    if(streamCalls===2){
      await route.abort("connectionreset");
      return;
    }
    await route.continue();
  });

  await page.locator(".shopBar").getByText("Orders").click();
  await expect.poll(()=>streamCalls,{timeout:15000}).toBeGreaterThanOrEqual(3);
  await expect.poll(()=>wireLastIds,{timeout:5000}).toContain(firstEventId);
  await expect(sheet).toContainText("Live updates");
  await sheet.getByRole("button",{name:/Cancel simulated/}).click();
  await expect(sheet).toContainText("cancelled");
  const finalOrders=await (await page.request.get("/api/orders")).json();
  const renderedRows=await sheet.locator(".timeline ol li").allInnerTexts();
  expect(new Set(renderedRows).size).toBe(renderedRows.length);
  expect(renderedRows.length).toBe(finalOrders[0].events.length);
});

test("voice button handles unsupported and denied mic and allows editing transcript without auto-ordering",async({browser,baseURL})=>{
  test.setTimeout(60000);
  const unsupportedCtx=await browser.newContext();
  const p1=await unsupportedCtx.newPage();
  await p1.addInitScript(()=>{
    delete (window as unknown as Record<string,unknown>).SpeechRecognition;
    delete (window as unknown as Record<string,unknown>).webkitSpeechRecognition;
  });
  await p1.goto(baseURL||"http://127.0.0.1:8000/");
  await p1.getByRole("button",{name:"Sign in",exact:true}).click();
  const s1=p1.locator(".drawer");
  await s1.getByRole("button",{name:"Create account"}).click();
  await s1.getByLabel("Email").fill(randomUUID()+"@example.test");
  await s1.getByLabel(/Password/).fill(randomUUID());
  await s1.getByLabel("Delivery address").fill("Test pin");
  await s1.getByLabel("Latitude").fill("12.9716");
  await s1.getByLabel("Longitude").fill("77.5946");
  await s1.getByRole("button",{name:"Create account"}).click();
  await expect(p1.locator(".shopBar")).toContainText("Saved preferences",{timeout:15000});
  await p1.locator(".shopBar").getByRole("button",{name:"Genie"}).click();
  await expect(s1.getByRole("button",{name:"Start voice input"})).toBeVisible();
  await s1.getByRole("button",{name:"Start voice input"}).click();
  await expect(s1).toContainText("Voice input is unavailable");
  await s1.getByLabel("Ask Genie").fill("veg dosa");
  await expect(s1.getByLabel("Ask Genie")).toHaveValue("veg dosa");
  expect(await (await p1.request.get("/api/orders")).json()).toEqual([]);
  await unsupportedCtx.close();

  const speechCtx=await browser.newContext();
  const p2=await speechCtx.newPage();
  await p2.addInitScript(()=>{
    class MockSpeechRecognition {
      lang="";
      interimResults=false;
      continuous=false;
      maxAlternatives=1;
      onstart:(()=>void)|null=null;
      onresult:((e:unknown)=>void)|null=null;
      onerror:((e:unknown)=>void)|null=null;
      onend:(()=>void)|null=null;
      start(){
        const win=window as unknown as {__denySpeech?:boolean};
        if(win.__denySpeech){
          this.onerror?.({error:"not-allowed"});
          return;
        }
        this.onstart?.();
        const text="2 paneer tikka yes";
        this.onresult?.({results:{length:1,0:{isFinal:true,length:1,0:{transcript:text}}}});
        this.onend?.();
      }
      stop(){this.onend?.()}
      abort(){this.onend?.()}
    }
    (window as unknown as Record<string,unknown>).SpeechRecognition=MockSpeechRecognition;
  });
  await p2.goto(baseURL||"http://127.0.0.1:8000/");
  await p2.getByRole("button",{name:"Sign in",exact:true}).click();
  const s2=p2.locator(".drawer");
  await s2.getByRole("button",{name:"Create account"}).click();
  await s2.getByLabel("Email").fill(randomUUID()+"@example.test");
  await s2.getByLabel(/Password/).fill(randomUUID());
  await s2.getByLabel("Delivery address").fill("Test pin");
  await s2.getByLabel("Latitude").fill("12.9716");
  await s2.getByLabel("Longitude").fill("77.5946");
  await s2.getByRole("button",{name:"Create account"}).click();
  await expect(p2.locator(".shopBar")).toContainText("Saved preferences",{timeout:15000});
  await p2.locator(".shopBar").getByRole("button",{name:"Genie"}).click();

  await p2.evaluate(()=>{(window as unknown as {__denySpeech?:boolean}).__denySpeech=true});
  await s2.getByRole("button",{name:"Start voice input"}).click();
  await expect(s2).toContainText("Microphone permission denied");

  await p2.evaluate(()=>{(window as unknown as {__denySpeech?:boolean}).__denySpeech=false});
  await s2.getByRole("button",{name:"Start voice input"}).click();
  await expect(s2.getByLabel("Ask Genie")).toHaveValue("2 paneer tikka yes");
  await expect(s2.locator(".voiceReview")).toContainText("review and edit below before sending");
  expect(await (await p2.request.get("/api/orders")).json()).toEqual([]);

  await s2.getByLabel("Ask Genie").fill("1 paneer tikka");
  await expect(s2.getByLabel("Ask Genie")).toHaveValue("1 paneer tikka");
  await s2.getByRole("button",{name:"Mute voice"}).click();
  await expect(s2.getByRole("button",{name:"Unmute voice"})).toHaveAttribute("aria-pressed","true");
  expect(await (await p2.request.get("/api/orders")).json()).toEqual([]);
  await speechCtx.close();
});

test("hero Ask Genie opens Genie and pre-cart constraint chips fit cleanly across viewports",async({page})=>{
  test.setTimeout(60000);
  await page.goto("/");
  await expect(page.getByRole("link",{name:"Explore menus"})).toBeVisible();
  await expect(page.getByRole("button",{name:/Ask Genie/})).toBeVisible();
  const heroOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
  expect(heroOverflow).toBe(false);

  // Guest clicking Hero Ask Genie flows cleanly through account creation into Genie with preserved draft
  await page.getByLabel("Hero Ask Genie prompt").fill("veg dosa under 300");
  await page.getByRole("button",{name:/Ask Genie/}).click();
  const sheet=page.locator(".drawer");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button",{name:"Create account"}).click();
  await sheet.getByLabel("Email").fill(randomUUID()+"@example.test");
  await sheet.getByLabel(/Password/).fill(randomUUID());
  await sheet.getByLabel("Delivery address").fill("Test pin");
  await sheet.getByLabel("Latitude").fill("12.9716");
  await sheet.getByLabel("Longitude").fill("77.5946");
  await sheet.getByLabel("Basket limit").fill("500");
  await sheet.getByRole("button",{name:"Create account"}).click();

  await expect(sheet.getByRole("heading",{name:"Genie"})).toBeVisible({timeout:15000});
  const bar=sheet.locator(".constraintsBar");
  await expect(bar).toBeVisible();
  for(const chip of ["city","diet","allergens","budget","deadline","language"]){
    await expect(bar.locator(`[data-chip="${chip}"]`)).toBeVisible();
  }
  const barFits=await bar.evaluate(el=>el.getBoundingClientRect().right<=window.innerWidth+1&&el.scrollWidth<=el.clientWidth+1);
  expect(barFits).toBe(true);

  // Edit pre-cart constraint before adding any cart items
  await bar.getByRole("button",{name:"Edit targets"}).click();
  await bar.getByLabel(/Session budget/).fill("300");
  await bar.getByRole("button",{name:"Save constraints"}).click();
  await expect(bar.locator('[data-chip="budget"]')).toContainText("₹300");

  // Close and re-open directly via Hero Ask Genie while signed in
  await page.getByLabel(/Minimise panel|Close panel/).click();
  await page.getByLabel("Hero Ask Genie prompt").fill("south indian breakfast");
  await page.getByRole("button",{name:/Ask Genie/}).click();
  await expect(sheet.getByRole("heading",{name:"Genie"})).toBeVisible();
});
