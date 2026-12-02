import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const id = "local-11111111-1111-4111-8111-111111111111";
const text = "A quiet story about a lighthouse keeper returning to the harbor. ".repeat(8);
async function init(page: Page, extra: Record<string, unknown> = {}) {
  await page.addInitScript(({id, text, extra}) => {
    if (localStorage.getItem("chikari-author-v1")) return;
    const now = new Date().toISOString();
    localStorage.setItem("chikari-author-v1", JSON.stringify({version:1, enabled:["demo-reader"], books:[{id,owner:"demo-reader",author:"DemoReader",title:"Review manuscript",description:"A lighthouse keeper follows the last light into an unfamiliar harbor.",cover:"/assets/public/series-3536-cover_400.webp",genres:["action"],planned:20,language:"English",visibility:"public",status:"releasing",hidden:false,creationComplete:true,chapters:[{id:"opening",number:1,title:"The first light",body:text,state:"published",scheduledAt:"",final:false,updated:now}],warning:"",created:now,updated:now,...extra}]}));
  }, {id,text,extra});
}
async function login(page: Page, next: string, username = "DemoReader") {
  await page.goto("/login?next="+encodeURIComponent(next));
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password",{exact:true}).fill("Demo123!");
  await page.getByRole("button",{name:"Log in",exact:true}).click();
  await expect(page).toHaveURL(next);
}
test("creation draft resume must preserve separately published chapters", async({page})=>{
  const now = new Date().toISOString();
  await init(page,{creationComplete:false,status:"draft",chapters:[{id:"opening",number:1,title:"The first light",body:text,state:"draft",scheduledAt:"",final:false,updated:now}]});
  await login(page,`/author/works/${id}/write`);
  await page.getByLabel("Chapter title",{exact:true}).fill("A second chapter");
  await page.getByLabel("Chapter content",{exact:true}).fill(text);
  await page.getByRole("checkbox",{name:/I have read/}).check();
  await page.getByRole("button",{name:"Publish chapter",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Chapter published successfully");
  const before = await page.evaluate(()=>JSON.parse(localStorage.getItem("chikari-author-v1")!).books[0].chapters);
  expect(before).toHaveLength(2);
  await page.goto("/author");
  await page.getByRole("link",{name:"Continue setup",exact:true}).click();
  await page.getByRole("button",{name:"Create novel",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Novel created successfully");
  const after = await page.evaluate(()=>JSON.parse(localStorage.getItem("chikari-author-v1")!).books[0].chapters);
  expect(after).toHaveLength(2);
  expect(after.find((c: {number:number}) => c.number === 2)).toEqual(before.find((c: {number:number}) => c.number === 2));
});
test("saving draft edits must not withdraw the published chapter", async({page})=>{
  await init(page);
  await login(page,`/author/works/${id}/write/opening`);
  await page.getByLabel("Chapter title", {exact:true}).fill("Private correction");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  const chapters = await page.evaluate(()=>JSON.parse(localStorage.getItem("chikari-author-v1")!).books[0].chapters);
  expect(chapters[0].state).toBe("draft");
  expect(chapters[0].publishedVersion.title).toBe("The first light");
  await page.goto(`/novels/${id}/1`);
  await expect(page.locator(".novel-chapter-heading")).toContainText("The first light");
  await expect(page.locator(".novel-chapter-heading")).not.toContainText("Private correction");
});
test("owned private manuscripts must remain accessible in their bookmark library", async({page})=>{
  await init(page,{visibility:"private"});
  await login(page,`/novels/${id}`);
  await page.getByRole("button",{name:"Bookmark",exact:true}).click();
  await page.getByRole("button",{name:"Reading",exact:true}).click();
  await page.goto("/profile/bookmarks");
  await page.getByRole("button",{name:/^Show novels/}).click();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("chikari-member:demo-reader")!).bookmarks["novel:"+"local-11111111-1111-4111-8111-111111111111"].status)).toBe("Reading");
  await expect(page.getByRole("link",{name:"Review manuscript",exact:true})).toBeVisible();
});
test("local author bookmarks must survive the supported JSON export and import", async({page})=>{
  await init(page);
  await login(page,`/novels/${id}`);
  await page.getByRole("button",{name:"Bookmark",exact:true}).click();
  await page.getByRole("button",{name:"Reading",exact:true}).click();
  await page.goto("/profile/bookmarks");
  await page.getByRole("button",{name:/^Show novels/}).click();
  await page.getByText("Export",{exact:true}).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button",{name:"JSON",exact:true}).click();
  const download = await downloaded;
  const bytes = await readFile((await download.path())!);
  await page.goto("/profile/bookmarks/import");
  await page.getByLabel("Import bookmark file").setInputFiles({name:"export.json",mimeType:"application/json",buffer:bytes});
  await expect(page.getByRole("button",{name:"Import 1 bookmarks",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Import 1 bookmarks",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Imported 1 bookmarks.");
  await page.goto("/profile/bookmarks");
  await page.getByRole("button",{name:/^Show novels/}).click();
  await expect(page.getByRole("link",{name:"Review manuscript",exact:true})).toBeVisible();
});
test("newly registered public reader profiles must remain visible after logout", async({page})=>{
  await page.goto("/signup");
  await page.getByLabel("Username",{exact:true}).fill("ReviewAuthor");
  await page.getByLabel("Email",{exact:true}).fill("review-author@example.com");
  await page.getByLabel("Password",{exact:true}).fill("Demo123!");
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Local account created");
  await login(page,"/u/ReviewAuthor","ReviewAuthor");
  await expect(page.getByRole("heading",{name:"ReviewAuthor",exact:true})).toBeVisible();
  await page.evaluate(()=>{
    const user=JSON.parse(localStorage.getItem("chikari-local-account")!);
    const key="chikari-member:"+user.id;
    const data=JSON.parse(localStorage.getItem(key)||"{}");
    localStorage.setItem(key,JSON.stringify({...data,bio:"The registered reader biography."}));
    localStorage.removeItem("chikari-local-account");window.dispatchEvent(new Event("chikari-account"));
  });
  await page.goto("/u/ReviewAuthor");
  await expect(page.getByRole("heading",{name:"ReviewAuthor",exact:true})).toBeVisible();
  await expect(page.getByText("The registered reader biography.",{exact:true})).toBeVisible();
  await login(page,"/u/ReviewAuthor");
  await expect(page.getByText("The registered reader biography.",{exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"Edit profile",exact:true})).toHaveCount(0);
  await page.evaluate(()=>{
    const user=JSON.parse(localStorage.getItem("chikari-local-users-v1")!)[0];
    const key="chikari-member:"+user.id, data=JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key,JSON.stringify({...data,visibility:{"Public profile":false}}));
  });
  await page.reload();
  await expect(page.getByRole("heading",{name:"Private profile",exact:true})).toBeVisible();
  await expect(page.getByText("The registered reader biography.",{exact:true})).toHaveCount(0);
});

 test("registered reader feedback reaches the admin with the correct sender", async ({page}) => {
  await page.goto("/signup");
  await page.getByLabel("Username",{exact:true}).fill("FeedbackReader");
  await page.getByLabel("Email",{exact:true}).fill("feedback-reader@example.com");
  await page.getByLabel("Password",{exact:true}).fill("Demo123!");
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Local account created");
  await login(page,"/profile/overview","FeedbackReader");
  await page.evaluate(()=>{
    const user=JSON.parse(localStorage.getItem("chikari-local-account")!);
    localStorage.setItem("chikari-member:"+user.id,JSON.stringify({posts:[{id:12345,kind:"post",scope:"board:site-feedback",title:"Registered reader feedback",body:"Please improve the chapter controls.",rating:null,created:new Date().toISOString()}]}));
    localStorage.removeItem("chikari-local-account");window.dispatchEvent(new Event("chikari-account"));
  });
  await page.goto("/login?next=/admin/feedback");
  await page.getByLabel("Username or email").fill("Admin");
  await page.getByLabel("Password",{exact:true}).fill("AdminDemo2026!");
  await page.getByRole("button",{name:"Log in",exact:true}).click();
  await expect(page).toHaveURL("/admin/feedback");
  await page.getByRole("button").filter({hasText:"Registered reader feedback"}).click();
  await expect(page.locator(".admin-feedback-detail")).toContainText("FeedbackReader");
  await expect(page.locator(".admin-feedback-detail")).toContainText("Please improve the chapter controls.");
 });
