import { test, expect } from "@playwright/test";

test("comment replies stay attached to their parent when sorting", async ({ page }) => {
  await page.goto("/novels/shadow-slave-not-a-very-laid-back-life");
  const comments = page.locator(".book-discussion .comments-section");
  const parent = comments.locator('.comment-thread[data-comment-id="3423053"]');
  for (const sort of ["New", "Top", "Worst", "Old"]) {
    await comments.getByRole("button", { name: /^Sort comments:/ }).click();
    await page.getByRole("menu", { name: "Sort comments", exact: true }).getByRole("menuitemradio", { name: sort, exact: true }).click();
    await expect(comments.locator(".comment-item")).toHaveCount(17);
    const replies = parent.locator(':scope > .comment-replies > .comment-thread');
    await expect(replies).toHaveCount(2);
    await expect(replies.filter({ has: page.locator('#comment-4106445') })).toHaveCount(1);
    await expect(replies.filter({ has: page.locator('#comment-4095281') })).toHaveCount(1);
    expect(await parent.evaluate(element => {
      const reply = element.querySelector('.comment-replies > .comment-thread')!;
      return getComputedStyle(reply, "::after").borderBottomWidth;
    })).toBe("2px");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
