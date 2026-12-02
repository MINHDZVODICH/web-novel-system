import { test, expect, type Page } from "@playwright/test";
import { ACCOUNT_MENU_SECTIONS, MEMBER_SIDEBAR_SECTIONS, NAV_CHUNKS, isMemberRouteCurrent, isRouteCurrent } from "../lib/hci-tokens";

test("homepage renders the complete catalog without errors or page overflow", async ({page}, info) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {if(m.type() === "error") errors.push(m.text());});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Trending",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Most Bookmarked",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Popular Lists",exact:true})).toBeAttached();
  await expect(page.locator("section[aria-label=Trending] article")).toHaveCount(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button",{name:"Content preferences"}).click();
  await page.getByRole("dialog",{name:"Content preferences"}).getByRole("button",{name:"Done"}).click();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path:`research/verified-${info.project.name}.png`});
  expect(errors).toEqual([]);
});

async function loginMember(page: Page, next = "/profile/customization") {
  await page.goto("/login?next=" + encodeURIComponent(next));
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(next);
}

test("member navigation schema and matcher cover subroutes and exclusive theme state", () => {
  const titles = ["Creator", "Profile", "Reading"];
  expect(ACCOUNT_MENU_SECTIONS.map(g => g.title)).toEqual(titles);
  expect(MEMBER_SIDEBAR_SECTIONS.map(g => g.title)).toEqual(titles.slice(0, 3));
  MEMBER_SIDEBAR_SECTIONS.forEach((group, i) => {
    expect(group.links.length).toBeLessThanOrEqual(6);
    expect(group.links.slice(0, ACCOUNT_MENU_SECTIONS[i].links.length)).toEqual(ACCOUNT_MENU_SECTIONS[i].links);
  });
  expect(MEMBER_SIDEBAR_SECTIONS.map(g => g.title)).not.toContain("Community");
  expect(MEMBER_SIDEBAR_SECTIONS.map(g => g.title)).not.toContain("Preferences");
  for (const [path, href] of [["/messages/clubs", "/messages"], ["/profile/bookmarks/import", "/profile/bookmarks"], ["/profile/lists/123", "/profile/lists"], ["/notifications", "/notifications"], ["/u/DemoReader", "/u/"]]) expect(isMemberRouteCurrent(path, "", href)).toBe(true);
  expect(isMemberRouteCurrent("/messages-extra", "", "/messages")).toBe(false);
  expect(isMemberRouteCurrent("/u/DemoReader", "", "/u/", "")).toBe(true);
  expect(isMemberRouteCurrent("/u/SomeoneElse", "", "/u/", "DemoReader")).toBe(false);
});

test("member sidebar shows the requested links at all target widths", async ({ page }) => {
  test.setTimeout(90000);
  await loginMember(page);
  const sidebar = page.getByRole("navigation", { name: "Member navigation", exact: true });
  await expect(sidebar.locator(".member-group-title")).toHaveCount(0);
  await expect(sidebar.locator("a")).toHaveText(["Author Studio", "Public profile", "Customization", "Bookmarks", "History", "My lists", "Saved lists"]);
  for (const width of [320, 390, 640, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [path, label] of [["/profile/customization", "Customization"], ["/profile/bookmarks/import", "Bookmarks"], ["/profile/lists/123", "My lists"]]) {
      await page.goto(path);
      await expect(sidebar.locator('[aria-current="page"]')).toHaveAccessibleName(label);
      await expect(sidebar.locator('[aria-current="page"]')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${width}px`).toBe(true);
    }
  }
});

test("member history clears immediately, restores with Undo and expires accessibly", async ({ page }) => {
  await page.clock.install();
  await loginMember(page, "/series/the-boxer/1");
  await page.goto("/profile/history");
  const clear = page.getByRole("button", { name: "Clear history", exact: true });
  await expect(page.getByRole("heading", { name: "The Boxer", exact: true })).toBeVisible();
  await clear.click();
  await expect(page.getByRole("status")).toContainText("Reading history cleared.");
  await expect(page.getByRole("heading", { name: "The Boxer", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("member:demo-reader:chikari-reading-history") || "[]"))).toHaveLength(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(clear).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { name: "The Boxer", exact: true })).toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem("member:demo-reader:chikari-reading-history"));
  async function blockHistoryWrites() {
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      window.addEventListener("restore-test-storage", () => { Storage.prototype.setItem = original; }, { once: true });
      Storage.prototype.setItem = function(key, value) { if (key.includes("chikari-reading-history")) throw new DOMException("Full", "QuotaExceededError"); original.call(this, key, value); };
    });
  }
  await blockHistoryWrites();
  await clear.click();
  await expect(page.getByRole("status")).toContainText("Could not clear reading history. Existing data was preserved.");
  expect(await page.evaluate(() => localStorage.getItem("member:demo-reader:chikari-reading-history"))).toBe(stored);
  await page.evaluate(() => window.dispatchEvent(new Event("restore-test-storage")));
  await clear.click();
  await blockHistoryWrites();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Could not restore reading history.");
  await page.evaluate(() => window.dispatchEvent(new Event("restore-test-storage")));
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "The Boxer", exact: true })).toBeVisible();
  await clear.click();
  await page.getByRole("button", { name: "Undo", exact: true }).focus();
  await page.clock.fastForward(8001);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "History", exact: true })).toBeFocused();
});

test("shelf period filters change rankings without type controls", async ({page}) => {
  await page.goto("/");
  const shelf = page.locator('section[aria-label="Trending"]');
  await shelf.locator(".filter-trigger").click();
  await shelf.getByRole("menuitemradio",{name:"Today",exact:true}).click();
  await expect(shelf.locator(".filter-trigger")).toHaveAttribute("aria-expanded","false");
  await expect(shelf.locator("article")).not.toHaveCount(0);
  await shelf.locator(".filter-trigger").click();
  await expect(shelf.getByRole("menuitemradio",{name:"Today",exact:true})).toHaveAttribute("aria-checked","true");
  await page.keyboard.press("ArrowDown");
  await expect(shelf.getByRole("menuitemradio",{name:"This week",exact:true})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(shelf.getByRole("menu")).toHaveCount(0);
  await expect(shelf.locator(".filter-trigger")).toBeFocused();
});

test("search dialog supports keyboard, matching and no results", async ({page}, info) => {
  await page.goto("/");
  if(info.project.name === "mobile") await page.getByRole("button",{name:"Search",exact:true}).click();
  else await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog",{name:"Search series"});
  await expect(dialog).toBeVisible();
  const input=dialog.getByRole("textbox",{name:"Search series"});
  await expect(input).toBeFocused();
  await input.fill("boxer");
  await expect(dialog.getByRole("link",{name:/The Boxer/})).toBeVisible();
  await input.fill("zzzznonexistent");
  await expect(dialog.getByText(/No series found/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});

test("bookmark persists after reload and can be removed", async ({page}) => {
  await page.goto("/series/the-boxer");
  await expect(page.getByRole("heading",{name:"The Boxer",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Bookmark",exact:true}).click();
  await expect(page.getByRole("button",{name:"Bookmarked",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.goto("/profile/bookmarks");
  await expect(page.locator("main article")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("link",{name:/The Boxer/})).toBeVisible();
  await page.getByRole("button",{name:"Remove bookmark for The Boxer",exact:true}).click();
  await expect(page.getByText("Your next great read starts here")).toBeVisible();
});

test("menu and content preferences are usable by keyboard", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button",{name:"Menu",exact:true}).click();
  const menu = page.getByRole("dialog",{name:"Navigation",exact:true});
  await expect(menu).toBeVisible();
  await expect(menu.locator(".menu-group-title")).toHaveCount(0);
  await expect(menu.locator(".menu-links a")).toHaveText(["Home", "Leaderboard", "User Lists", "Reading history", "Advanced search", "Random"]);
  await expect(menu.locator('.menu-links a[aria-current="page"]')).toHaveText("Home");
  await menu.getByRole("link",{name:"Leaderboard",exact:true}).click();
  await expect(page).toHaveURL(/\/leaderboard/);
  await page.getByRole("button",{name:"Menu",exact:true}).click();
  await expect(menu.locator('.menu-links a[aria-current="page"]')).toHaveText("Leaderboard");
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Content preferences"}).click();
  const preferences=page.getByRole("dialog",{name:"Content preferences"});
  await preferences.getByLabel("manhwa",{exact:true}).uncheck();
  await preferences.getByRole("button",{name:"Done"}).click();
  await page.goto("/");
  await expect(page.locator('section[aria-label="Trending"] article')).toHaveCount(3);
});

test("advanced search and empty results work", async ({page}) => {
  await page.goto("/search");
  await page.getByRole("textbox",{name:"Search titles"}).fill("The Boxer");
  await expect(page.locator("main article")).toHaveCount(1);
  await page.getByRole("textbox",{name:"Search titles"}).fill("does-not-exist-unique");
  await expect(page.getByRole("heading",{name:"No series found"})).toBeVisible();
  await page.getByRole("button",{name:"Clear filters"}).click();
  await expect(page.locator("main article").first()).toBeVisible();
});

test("auth form validates locally and never submits credentials", async ({page}) => {
  const posts:string[]=[];
  page.on("request",r=>{if(r.method()==="POST")posts.push(r.url());});
  await page.goto("/login");
  await page.getByRole("textbox",{name:"Username or email"}).fill("demo-reader");
  await page.getByLabel("Password",{exact:true}).fill("example-only");
  await page.getByRole("button",{name:"Log in",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Invalid username or password");
  expect(posts).toEqual([]);
});

test("chapter filters and list navigation respond", async ({page}) => {
  await page.goto("/series/the-boxer");
  await expect(page.getByRole("heading",{name:"Chapters",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Mark read episode 121",exact:true}).click();
  await page.getByRole("button",{name:"Read",exact:true}).click();
  await expect(page.locator(".chapter-row")).toHaveCount(1);
  await page.goto("/lists");
  await page.locator(".list-card").first().click();
  await expect(page.locator("h1")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("narrow phone and tablet pages stay inside the viewport", async ({page}) => {
  for(const width of [320,640,768]) {
    await page.setViewportSize({width,height:900});
    for(const path of ["/", "/search", "/series/the-boxer", "/login", "/lists"]) {
      await page.goto(path);
      await expect(page.getByRole("main")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),`${path} at ${width}px`).toBe(true);
    }
  }
});

test("navigation matches route boundaries and sorted searches", () => {
  expect(isRouteCurrent("/", "", "/")).toBe(true);
  expect(isRouteCurrent("/search", "sort=popular&q=boxer", "/search?sort=popular")).toBe(true);
  expect(isRouteCurrent("/search", "sort=trending", "/search?sort=popular")).toBe(false);
  expect(isRouteCurrent("/search", "sort=popular", "/search")).toBe(false);
  expect(isRouteCurrent("/profile/history", "", "/profile")).toBe(true);
  expect(isRouteCurrent("/profile-other", "", "/profile")).toBe(false);
  expect(isRouteCurrent("/profile/customization", "", "/profile")).toBe(true);
  expect(isRouteCurrent("/novels", "", "/")).toBe(false);
  expect(NAV_CHUNKS.reduce((count, group) => count + group.links.length, 0)).toBe(6);
  for (const group of [...NAV_CHUNKS, ...ACCOUNT_MENU_SECTIONS]) expect(group.links.length).toBeLessThanOrEqual(6);
});

test("mobile navigation labels and current pages remain visible on subroutes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/login");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await expect(nav.locator(".bottom-nav-label")).toHaveText(["Home", "Search", "Bookmarks", "Profile"]);
  for (const label of await nav.locator(".bottom-nav-label").all()) await expect(label).toBeVisible();
  for (const [path, label] of [["/profile/customization", "Profile"], ["/profile/bookmarks", "Bookmarks"]]) {
    await page.goto(path);
    await expect(nav.locator('[aria-current="page"]')).toHaveAccessibleName(label);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.goto("/profile/customization");
  await page.locator("header").getByRole("button", { name: "Account", exact: true }).click();
  const account = page.getByRole("dialog", { name: "Account", exact: true });
  await expect(account.locator(".account-group-title")).toHaveCount(0);
  await expect(account.getByRole("link", { name: "Customization", exact: true })).toHaveAttribute("aria-current", "page");
});

test("active filter chips remove only their criterion and return keyboard focus", async ({ page }) => {
  await page.goto("/search?genre=action");
  const search = page.getByRole("textbox", { name: "Search titles" });
  await search.fill("Weapons of Mass Destruction");
  await page.getByRole("button", { name: "More filters" }).click();
  await page.getByRole("spinbutton", { name: "Minimum chapters" }).fill("50");
  const chips = page.getByRole("group", { name: "Active filters" });
  await expect(chips.getByRole("button")).toHaveCount(3);
  const genre = chips.getByRole("button", { name: "Remove filter Genre: Action", exact: true });
  await genre.focus();
  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("Weapons of Mass Destruction");
  await expect(page.getByRole("spinbutton", { name: "Minimum chapters" })).toHaveValue("50");
  await chips.getByRole("button", { name: "Remove filter Min 50 chapters", exact: true }).click();
  await expect(chips.getByRole("button")).toHaveCount(1);
  await expect(page.locator(".catalog-sort [aria-live=polite]")).toHaveText("1 series in this catalog");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(chips).toHaveCount(0);
  await expect(search).toHaveValue("");
});

test("reader sliders show live values and keyboard hints without narrow overflow", async ({ page }) => {
  await page.goto("/novels/lord-of-the-mysteries/1");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Reader settings", exact: true });
  await expect(settings.locator(".reader-shortcuts")).toContainText("← Previous chapter");
  await expect(settings.locator(".reader-shortcuts")).toContainText("S Reader settings");
  for (const label of ["Font size", "Line spacing", "Paragraph spacing", "Text width"]) {
    const slider = settings.getByRole("slider", { name: label, exact: true });
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    const value = await slider.inputValue();
    await expect(slider.locator("xpath=ancestor::label").locator(".reader-range-val")).toHaveText(value + (label === "Text width" ? "%" : ""));
  }
  for (const width of [320, 640, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await settings.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});

test("clear history restores markers and progress with Undo, then expires after eight seconds", async ({ page }) => {
  await page.clock.install();
  await page.goto("/novels/lord-of-the-mysteries/1");
  await page.goto("/series/the-boxer/1");
  await page.goto("/series/the-boxer");
  await page.getByRole("button", { name: "Mark read episode 121", exact: true }).click();
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]"));
  expect(before).toHaveLength(2);
  const clear = page.getByRole("button", { name: "Clear history", exact: true });
  await clear.click();
  await expect(page.getByRole("status")).toContainText("Reading history cleared.");
  await expect(page.getByRole("button", { name: "Mark read episode 121", exact: true })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]").map((p: { key: string }) => p.key))).toEqual(["novel:lord-of-the-mysteries"]);
  await clear.click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(clear).toBeFocused();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]"))).toEqual(before);
  await page.reload();
  await expect(page.getByRole("button", { name: "Mark unread episode 121", exact: true })).toHaveAttribute("aria-pressed", "true");
  await clear.click();
  await page.getByRole("button", { name: "Undo", exact: true }).focus();
  await page.clock.fastForward(7000);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await page.clock.fastForward(1001);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await expect(clear).toBeFocused();
  await expect(page.getByRole("button", { name: "Mark read episode 121", exact: true })).toHaveAttribute("aria-pressed", "false");
});
