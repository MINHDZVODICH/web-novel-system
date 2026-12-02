import { test, expect } from "@playwright/test";
import { createMockOpenCodeServer } from "./helpers/story-advisor-server";

test("History sits before New chat, restores chats and filters, and survives reload", async ({ page }) => {
  const server = await createMockOpenCodeServer();
  try {
    await page.addInitScript(url => localStorage.setItem('chikari-opencode-settings', JSON.stringify({ connection: { url, password: 'test' }, model: { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' }, remember: true })), server.url);
    await page.goto('/novels');
    await page.getByRole('button', { name: 'Find a story', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Story advisor' });
    const history = panel.getByRole('button', { name: 'History', exact: true });
    const newChat = panel.getByRole('button', { name: 'New chat', exact: true });
    const historyBox = (await history.boundingBox())!, newChatBox = (await newChat.boundingBox())!;
    expect(historyBox.x + historyBox.width).toBeLessThanOrEqual(newChatBox.x);
    await history.click();
    await expect(panel.getByText('No chat history yet.')).toBeVisible();
    await panel.getByRole('button', { name: 'Back to chat' }).click();
    for (const [question, genre, answer] of [['Fantasy novels', 'fantasy', 'First fantasy response.'], ['Romance novels', 'romance', 'Second romance response.']]) {
      server.configureResponses({ intentResponse: { action: 'search', scope: 'new', language: 'en', filterPatch: { set: { genres: [genre] } } }, recommendationNDJSON: JSON.stringify({ type: 'message', text: answer }) + '\n' });
      await page.getByPlaceholder('Tell me what you like…').fill(question);
      await panel.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(panel.getByText(answer, { exact: true })).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
      if (genre === 'fantasy') await newChat.click();
    }
    await history.click();
    const list = panel.locator('.advisor-history-list');
    await expect(list.locator('button')).toHaveCount(2);
    await list.getByRole('button', { name: /Fantasy novels/ }).click();
    await expect(panel.getByText('First fantasy response.', { exact: true })).toBeVisible();
    await expect(panel.getByText('Second romance response.', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Active filters')).toContainText('Fantasy');
    expect(server.counts.prompts).toBe(4);
    await page.reload();
    await page.getByRole('button', { name: 'Find a story', exact: true }).click();
    await expect(panel.getByText('First fantasy response.', { exact: true })).toBeVisible();
    await history.click();
    await expect(list.locator('button')).toHaveCount(2);
    await list.getByRole('button', { name: /Romance novels/ }).click();
    await expect(panel.getByText('Second romance response.', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Active filters')).toContainText('Romance');
    expect(server.counts.prompts).toBe(4);
  } finally { await page.close(); await server.close(); }
});

test("switching away from a pending chat restores it as interrupted without auto-retry", async ({ page }) => {
  const server = await createMockOpenCodeServer();server.configureResponses({ hold: true });
  try {
    await page.addInitScript(url => localStorage.setItem('chikari-opencode-settings', JSON.stringify({ connection: { url, password: 'test' }, model: { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' }, remember: true })), server.url);
    await page.goto('/novels');await page.getByRole('button', { name: 'Find a story', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Story advisor' });
    await page.getByPlaceholder('Tell me what you like…').fill('Fantasy novels');
    await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => server.counts.prompts).toBe(1);
    await panel.getByRole('button', { name: 'New chat', exact: true }).click();
    await panel.getByRole('button', { name: 'History', exact: true }).click();
    await panel.locator('.advisor-history-list').getByRole('button', { name: /Fantasy novels/ }).click();
    await expect(panel.locator('.advisor-notice')).toContainText('Reply interrupted.');
    await expect(panel.getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
    expect(server.counts.prompts).toBe(1);
  } finally { await page.close(); await server.close(); }
});

test("history stays isolated between guest and signed-in reader", async ({ page }) => {
  await page.goto('/novels');
  await page.evaluate(() => sessionStorage.setItem('story-advisor-history:guest', JSON.stringify([{ id: 'guest-chat', updatedAt: Date.now(), state: { version: 1, sourceVersion: '', messages: [{ id: 'guest-question', role: 'user', text: 'Guest fantasy search', createdAt: Date.now() }], filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] } } }])));
  await page.goto('/login?next=%2Fnovels');
  await page.getByLabel('Username or email').fill('DemoReader');
  await page.getByLabel('Password', { exact: true }).fill('Demo123!');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL('/novels');
  await page.getByRole('button', { name: 'Find a story', exact: true }).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByText('No chat history yet.')).toBeVisible();
  await page.evaluate(() => { localStorage.removeItem('chikari-local-account');window.dispatchEvent(new Event('chikari-account')); });
  await expect(page.locator('.advisor-history-list').getByRole('button', { name: /Guest fantasy search/ })).toBeVisible();
});
