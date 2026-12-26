import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";

test("live chat targets, refusal, receipt, decline and cart controls",async({page,baseURL},info)=>{
  test.setTimeout(90000);
  const pageErrors:string[]=[];
  const unexpectedConsoleErrors:string[]=[];
  page.on("pageerror",error=>pageErrors.push(error.message));
  page.on("console",msg=>{
    if(msg.type()!=="error")return;
    const text=msg.text();
    if(text.includes("401 (Unauthorized)"))return;
    unexpectedConsoleErrors.push(text);
  });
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
  await expect(page.getByRole("button", { name: "Exclude allergen" })).toContainText("soy");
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
  expect(pageErrors).toEqual([]);
  expect(unexpectedConsoleErrors).toEqual([]);
});

test("incognito auth, Dr. AIT pin, bina soya persistence across checkout, and Edit targets sync",async({page})=>{
  test.setTimeout(90000);
  const pageErrors:string[]=[];
  const unexpectedConsoleErrors:string[]=[];
  page.on("pageerror",error=>pageErrors.push(error.message));
  page.on("console",msg=>{
    if(msg.type()!=="error")return;
    const text=msg.text();
    if(text.includes("401 (Unauthorized)"))return;
    unexpectedConsoleErrors.push(text);
  });
  const email=randomUUID()+"@example.test";
  const password=randomUUID();

  await page.goto("/#explore");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  const sheet=page.locator(".drawer");
  await sheet.getByRole("button",{name:"Create account"}).click();
  await sheet.getByLabel("Email").fill(email);
  await sheet.getByLabel(/Password/).fill(password);
  await sheet.getByLabel("Delivery address").fill("Dr. AIT Campus");
  await sheet.getByLabel("Latitude").fill("12.963");
  await sheet.getByLabel("Longitude").fill("77.507");
  await sheet.getByLabel("Basket limit").fill("500");
  await sheet.getByRole("button",{name:"Create account"}).click();
  await expect(sheet).toHaveCount(0,{timeout:15000});

  await page.reload();
  await page.getByRole("button",{name:"Profile"}).click();
  await expect(sheet.getByLabel("Latitude")).toHaveValue("12.963");
  await expect(sheet.getByLabel("Longitude")).toHaveValue("77.507");
  await sheet.getByRole("button",{name:"Sign out"}).click();
  await expect(page.locator(".shopBar")).toContainText("Guest browsing",{timeout:15000});
  expect((await page.request.get("/api/profile")).status()).toBe(401);

  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await sheet.getByLabel("Email").fill(email);
  await sheet.getByLabel(/Password/).fill(password);
  await sheet.getByRole("button",{name:"Sign in"}).click();
  await expect(sheet).toHaveCount(0,{timeout:15000});
  await page.getByRole("button",{name:"Profile"}).click();
  await expect(sheet.getByLabel("Latitude")).toHaveValue("12.963");
  await page.getByLabel(/Minimise panel|Close panel/).click();

  await page.locator(".shopBar").getByRole("button",{name:"Genie"}).click();
  await sheet.getByLabel("Ask Genie").fill("bina soya");
  await sheet.getByRole("button",{name:"Send",exact:true}).click();
  await expect(sheet.locator('[data-chip="allergens"]')).toContainText("soy");
  await expect(sheet.locator(".chatLog p").nth(1)).toContainText("Genie ·",{timeout:10000});

  await sheet.getByLabel("Ask Genie").fill("show me veg desserts in Bengaluru");
  await sheet.getByRole("button",{name:"Send",exact:true}).click();
  await expect(sheet.locator(".chatLog p").nth(3).or(sheet.locator(".genieNotice"))).toBeVisible({timeout:10000});
  await expect(sheet.locator(".miniBasket")).toContainText("Empty basket");

  const origin=new URL(page.url()).origin;
  const add=await page.request.post("/api/tools/add_to_cart",{headers:{Origin:origin},data:{dish_id:"D2724"}});
  expect((await add.json()).total).toBe(92);
  await page.reload();
  await page.locator(".shopBar").getByRole("button",{name:"Genie"}).click();
  await sheet.getByRole("button",{name:"Preview simulated order"}).click();
  await expect(sheet.locator(".chatLog p").last()).toContainText("₹92");
  await sheet.getByRole("button",{name:/Approve/}).click();
  await expect(sheet.getByRole("heading",{name:"Orders"})).toBeVisible({timeout:15000});
  await expect(sheet.locator(".timeline")).toContainText("placed");
  const placedOrders=await (await page.request.get("/api/orders")).json();
  expect(placedOrders).toHaveLength(1);
  await sheet.getByRole("button",{name:/Cancel simulated/}).click();
  await expect(sheet.locator(".timeline")).toContainText("cancelled");

  await page.getByLabel(/Minimise panel|Close panel/).click();
  await page.locator(".shopBar").getByRole("button",{name:"Genie"}).click();
  await expect(sheet.locator('[data-chip="allergens"]')).toContainText("soy");
  await sheet.getByRole("button",{name:"Edit targets"}).click();
  await sheet.locator(".constraintsEdit").getByLabel("soy",{exact:true}).uncheck();
  await sheet.getByRole("button",{name:"Save constraints"}).click();
  await expect(sheet.locator('[data-chip="allergens"]')).toContainText("none");
  expect(pageErrors).toEqual([]);
  expect(unexpectedConsoleErrors).toEqual([]);
});

test("voice mishearing one-tap correction chip and Hinglish 100 rupee budget sync",async({page})=>{
  test.setTimeout(90000);
  const pageErrors:string[]=[];
  const unexpectedConsoleErrors:string[]=[];
  page.on("pageerror",err=>pageErrors.push(err.message));
  page.on("console",msg=>{
    if(msg.type()!=="error")return;
    const txt=msg.text();
    if(txt.includes("401 (Unauthorized)"))return;
    unexpectedConsoleErrors.push(txt);
  });
  await page.addInitScript(()=>{
    let calls=0;
    class FakeSpeech{
      lang="en-IN";interimResults=true;continuous=false;maxAlternatives=1;
      onstart:(()=>void)|null=null;onresult:((ev:any)=>void)|null=null;onerror:((ev:any)=>void)|null=null;onend:(()=>void)|null=null;
      start(){
        calls+=1;
        this.onstart?.();
        const phrase=calls===1?"veg lunch in Mangalore under 300":"veg dinner in Hydrabad under 400";
        this.onresult?.({results:{length:1,0:{isFinal:true,length:1,0:{transcript:phrase}}}});
        this.onend?.();
      }
      stop(){this.onend?.()}
      abort(){this.onend?.()}
    }
    (window as any).SpeechRecognition=FakeSpeech;
  });

  await page.goto("/#explore");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  const sheet=page.locator(".drawer");
  await sheet.getByRole("button",{name:"Create account"}).click();
  await sheet.getByLabel("Email").fill(`voice_${randomUUID()}@example.test`);
  await sheet.getByLabel(/Password/).fill("VoiceSafePass#2026");
  await sheet.getByLabel("Delivery address").fill("Indiranagar Pin, Bengaluru");
  await sheet.getByLabel("Latitude").fill("12.963");
  await sheet.getByLabel("Longitude").fill("77.507");
  await sheet.getByLabel("Basket limit").fill("500");
  await sheet.getByRole("button",{name:"Create account"}).click();
  await expect(sheet).toHaveCount(0,{timeout:15000});

  await page.locator(".shopBar").getByRole("button",{name:"Genie"}).click();
  await expect(sheet.locator('[data-chip="budget"]')).toContainText("₹500");

  await sheet.getByRole("button",{name:"Start voice input"}).click();
  const input=sheet.getByLabel("Ask Genie");
  await expect(input).toHaveValue("veg lunch in Mangalore under 300");
  await expect(sheet.locator(".chatLog p")).toHaveCount(0);
  await expect(sheet.locator(".voiceCorrections")).toContainText("Did you mean Bengaluru");
  await sheet.getByRole("button",{name:"Use Bengaluru"}).click();
  await expect(input).toHaveValue("veg lunch in Bengaluru under 300");
  await expect(sheet.locator(".chatLog p")).toHaveCount(0);
  await expect(sheet.locator(".voiceCorrections")).toHaveCount(0);

  await sheet.getByRole("button",{name:"Start voice input"}).click();
  await expect(input).toHaveValue("veg dinner in Hydrabad under 400");
  await sheet.getByRole("button",{name:/Keep “Hydrabad”/}).click();
  await expect(input).toHaveValue("veg dinner in Hydrabad under 400");
  await expect(sheet.locator(".voiceCorrections")).toHaveCount(0);

  await input.fill("mujhe spicy khana h 100 rupees k under");
  await sheet.getByRole("button",{name:"Send",exact:true}).click();
  await expect(sheet.locator('[data-chip="budget"]')).toContainText("₹99",{timeout:10000});
  await expect(sheet.locator('[data-chip="spice"]')).toContainText("≥4/5");
  await expect(sheet.locator(".chatLog p").last()).toContainText("No eligible");

  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
  const drawerOverflow=await sheet.evaluate(el=>el.scrollWidth>el.clientWidth+1);
  expect(overflow).toBe(false);
  expect(drawerOverflow).toBe(false);
  expect(pageErrors).toEqual([]);
  expect(unexpectedConsoleErrors).toEqual([]);
});
