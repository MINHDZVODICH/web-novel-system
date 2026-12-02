import {test,expect} from "@playwright/test";
import coverage from "./fixtures/public-routes.json";
import {mkdir,writeFile} from "node:fs/promises";

test("public smoke-test routes render locally without errors or overflow",async({page},info)=>{
  test.setTimeout(180000);
  const errors:string[]=[];
  await page.addInitScript(()=>localStorage.removeItem("chikari-medium"));
  page.on("pageerror",e=>errors.push(e.message));
  const checked:{template:string;path:string;status:number;headings:string[]}[]=[];
  await mkdir("research/implementation",{recursive:true});
  for(const route of coverage.routes){
    const original=new URL(route.requested_url!);
    const path=original.pathname+original.search;
    if (original.pathname === "/chat") continue;
    const response=await page.goto(path);
    expect(response?.status(),path).toBeLessThan(400);
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("heading",{name:"Not Found",exact:true})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path+" overflow").toBe(true);
    checked.push({template:route.template,path,status:response?.status()||0,headings:await page.locator("main h1,main h2").allTextContents()});
    if(["/search","/leaderboard","/lists","/lists/[id]","/u/[username]","/series/[slug]/[chapter]","/novels/[slug]/[chapter]","/contact"].includes(route.template)){
      await page.evaluate(()=>document.fonts.ready);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await page.screenshot({path:`research/implementation/${route.id}-${info.project.name}.png`});
    }
  }
  expect(errors).toEqual([]);
  await writeFile(`research/implementation/routes-${info.project.name}.json`,JSON.stringify({checked:checked.length,errors,routes:checked},null,2));
});

test("novel search, genre picker, and advanced filters respond",async({page})=>{
  await page.goto("/search");
  await expect(page.getByRole("textbox",{name:"Search titles"})).toHaveAttribute("placeholder","Search novels…");
  await page.getByRole("textbox",{name:"Search titles"}).fill("Lord of the Mysteries");
  await expect(page.locator(".catalog-results article")).toHaveCount(1);
  await page.getByRole("textbox",{name:"Search titles"}).fill("");
  await page.getByRole("button",{name:"Genres",exact:true}).click();
  const picker=page.getByRole("group",{name:"Genres",exact:true});
  await picker.getByRole("checkbox",{name:"Action",exact:true}).check();
  await picker.getByRole("button",{name:"Done",exact:true}).click();
  await expect(page.locator(".catalog-results article").first()).toBeVisible();
  await page.getByRole("button",{name:"More filters",exact:true}).click();
  await expect(page.getByRole("spinbutton",{name:"Minimum chapters"})).toBeVisible();
  await page.getByRole("spinbutton",{name:"Minimum chapters"}).fill("99999");
  await expect(page.getByRole("heading",{name:"No series found"})).toBeVisible();
});

test("comic reader settings, chapter navigation and reading history work",async({page})=>{
  await page.goto("/series/the-boxer/1");
  await expect(page.getByRole("img",{name:"Page 1",exact:true})).toBeVisible();
  await expect(page.locator(".header")).toHaveCount(0);
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const drawer=page.getByRole("dialog",{name:"Reader settings",exact:true});
  await expect(drawer).toBeVisible();
  await drawer.getByRole("slider",{name:"Strip width"}).focus();
  await page.keyboard.press("End");
  await expect(drawer.getByRole("slider",{name:"Strip width"})).toHaveValue("100");
  await drawer.getByRole("button",{name:"Next chapter",exact:true}).click();
  await expect(page).toHaveURL(/the-boxer\/2$/);
  await page.getByRole("link",{name:"Home",exact:true}).click();
  await page.goto("/continue-reading");
  await expect(page.getByRole("heading",{name:"The Boxer",exact:true})).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".history-card")).toHaveCount(2);
  await page.getByRole("button",{name:"Remove The Boxer chapter 1 from history"}).click();
  await page.getByRole("button",{name:"Remove The Boxer chapter 2 from history"}).click();
  await expect(page.getByRole("heading",{name:"Pick up where you left off"})).toBeVisible();
});

test("novel reader typography persists and comments open",async({page})=>{
  await page.goto("/novels/lord-of-the-mysteries/1");
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const drawer=page.getByRole("dialog",{name:"Reader settings",exact:true});
  await drawer.getByRole("button",{name:"Georgia",exact:true}).click();
  await drawer.getByRole("slider",{name:"Font size",exact:true}).focus();
  await page.keyboard.press("End");
  await drawer.getByRole("button",{name:"Close settings"}).click();
  await expect(page.locator(".novel-text")).toHaveCSS("font-size","32px");
  await page.reload();
  await expect(page.locator(".novel-text")).toHaveCSS("font-size","32px");
  await page.getByRole("navigation",{name:"Reader",exact:true}).getByRole("button",{name:"Comments",exact:true}).click();
  await expect(page.locator("#chapter-comments")).toBeInViewport();
  await expect(page.getByRole("dialog",{name:"Chapter comments",exact:true})).not.toBeVisible();
});

test("review and public profile navigation stay local",async({page})=>{
  await page.goto("/series/the-boxer?tab=reviews");
  await expect(page.locator(".reviews-list")).toBeVisible();
  await page.locator(".reviews-list .review-preview").first().getByRole("link",{name:"Read review →"}).click();
  await expect(page).toHaveURL(/\/series\/the-boxer\/reviews\/\d+/);
  await page.goto("/u/SEVEN");
  await page.getByRole("button",{name:"Follow",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Log in to follow this reader"})).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link",{name:/477 followers/}).click();
  await expect(page.getByRole("heading",{name:"Followers",exact:true})).toBeVisible();
});

test("list save persists and ranking metrics update",async({page})=>{
  await page.goto("/lists/1-peakmust-read");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await expect(page.getByRole("button",{name:"Saved",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.reload();
  await expect(page.getByRole("button",{name:"Saved",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.goto("/leaderboard");
  await page.getByRole("tab",{name:"Most Followers",exact:true}).click();
  await expect(page.getByText("Ranked by number of followers.",{exact:true})).toBeVisible();
  await page.getByRole("tab",{name:"Reading time",exact:true}).click();
  await expect(page.getByText("Ranked by time spent reading.",{exact:true})).toBeVisible();
  await page.keyboard.press("Home");
  await expect(page.getByRole("tab",{name:"User reputation",exact:true})).toBeFocused();
  await expect(page.getByRole("tab",{name:"User reputation",exact:true})).toHaveAttribute("aria-selected","true");
});

test("contact and reset forms validate without sending to a service",async({page})=>{
  const posts:string[]=[];page.on("request",r=>{if(r.method()==="POST")posts.push(r.url());});
  await page.goto("/contact");
  await page.getByRole("textbox",{name:"Message",exact:true}).fill("UI preview verification only");
  await page.getByRole("button",{name:"Send message",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("saved to the admin Contact inbox");
  await page.goto("/login/reset");
  await page.getByRole("textbox",{name:"Email",exact:true}).fill("preview@example.com");
  await page.getByRole("button",{name:"Send reset link",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("No email has been sent");
  expect(posts).toEqual([]);
});

test("discovery preferences persist exclusions and hidden home sections",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Content preferences",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Content preferences",exact:true});
  await dialog.getByRole("button",{name:"Arrange sections",exact:true}).click();
  await dialog.getByRole("checkbox",{name:"Popular Lists",exact:true}).uncheck();
  await dialog.getByRole("button",{name:"Save preferences",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Popular Lists",exact:true})).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading",{name:"Popular Lists",exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Content preferences",exact:true}).click();
  await dialog.getByRole("switch",{name:"Safe",exact:true}).uncheck();
  await dialog.getByRole("button",{name:"Save preferences",exact:true}).click();
  await expect(page.locator('section[aria-label="Trending"] .empty-state')).toBeVisible();
});

test("unknown IDs and malformed persisted data stay bounded",async({page})=>{
  await page.addInitScript(()=>{localStorage.setItem("chikari-reading-history",'{"invalid":true}');localStorage.setItem("chikari-reader-settings",'{"fontSize":"unsafe","textWidth":-100,"background":"bad"}');localStorage.setItem("chikari-discovery",'{"sectionOrder":["unknown"],"ratings":false}');});
  await page.goto("/toString");
  await expect(page.getByRole("heading",{name:"Not Found",exact:true})).toBeVisible();
  await page.goto("/community/post/__proto__");
  await expect(page.getByRole("heading",{name:"Not Found",exact:true})).toBeVisible();
  await page.goto("/series/the-boxer/1e0");
  await expect(page.getByRole("heading",{name:/not found/i})).toBeVisible();
  await page.goto("/continue-reading");
  await expect(page.getByRole("heading",{name:"Pick up where you left off"})).toBeVisible();
  await page.goto("/novels/lord-of-the-mysteries/1");
  await expect(page.locator(".novel-text")).toHaveCSS("font-size","18px");
});

test("extended screens fit narrow phones and tablets",async({page},info)=>{
  test.skip(info.project.name!=="desktop","One viewport sweep is sufficient.");
  test.setTimeout(90000);
  await page.addInitScript(()=>localStorage.removeItem("chikari-medium"));
  for(const width of [320,768]){
    await page.setViewportSize({width,height:900});
  for(const path of ["/leaderboard","/u/SEVEN","/u/SEVEN/followers","/lists/1-peakmust-read","/novels/lord-of-the-mysteries","/novels/lord-of-the-mysteries/1","/series/the-boxer/1","/contact","/request"]){
      await page.goto(path);
      await expect(page.getByRole("main")).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path+" at "+width).toBe(true);
    }
  }
});

test("continuous reading advances at the end of a sample chapter",async({page})=>{
  await page.goto("/novels/lord-of-the-mysteries/1");
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Reader settings",exact:true});
  await dialog.getByRole("switch",{name:"Continuous scroll",exact:true}).click();
  await dialog.getByRole("button",{name:"Close settings",exact:true}).click();
  await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
  await expect(page).toHaveURL(/lord-of-the-mysteries\/2$/);
});
