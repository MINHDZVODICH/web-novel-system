import { test, expect } from '@playwright/test';
import {
  saveStoryAdvisorSession,
  loadStoryAdvisorSession,
  clearStoryAdvisorSession,
  type StoredAdvisorState,
} from '../components/public/use-story-advisor';
import realSnapshot from '../data/public/chikari/chikari-novels.json';
import { normalizeAdvisorCatalog } from '../lib/story-advisor-catalog';

test.describe('Task 4: Story Advisor state, storage, and lifecycle tests', () => {
  const catalog = normalizeAdvisorCatalog(realSnapshot);
  const sourceVersion = realSnapshot.fetchedAt;

  test('storage serialization, schema versioning and pruning of invalid book keys', () => {
    // Mock window and sessionStorage
    const storageMock = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => storageMock.get(k) || null,
      setItem: (k: string, v: string) => storageMock.set(k, v),
      removeItem: (k: string) => storageMock.delete(k),
    };

    const state: StoredAdvisorState = {
      version: 1,
      sourceVersion,
      messages: [
        {
          id: 'msg-1',
          role: 'user',
          text: 'Magic stories',
          createdAt: Date.now(),
        },
        {
          id: 'msg-2',
          role: 'assistant',
          records: [
            {
              type: 'recommendation',
              bookKey: 'novel:lord-of-the-mysteries',
              novel: catalog.find((b) => b.slug === 'lord-of-the-mysteries')!,
              reasons: ['Genre: Fantasy'],
            },
            {
              type: 'recommendation',
              bookKey: 'novel:deleted-or-stale-book-key',
              novel: { key: 'novel:deleted-or-stale-book-key', slug: 'deleted' } as any,
              reasons: [],
            },
          ],
          createdAt: Date.now(),
        },
      ],
      filters: {
        genres: ['fantasy'],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        keywords: [],
        unresolved: [],
      },
    };

    saveStoryAdvisorSession('user-1', state, fakeStorage as any);

    // Load back and verify pruning of unknown book keys
    const loaded = loadStoryAdvisorSession('user-1', catalog, sourceVersion, fakeStorage as any);
    expect(loaded).not.toBeNull();
    expect(loaded!.messages.length).toBe(2);

    const assistantMsg = loaded!.messages[1];
    const recs = assistantMsg.records?.filter((r) => r.type === 'recommendation');
    expect(recs?.length).toBe(1);
    if (recs && recs[0].type === 'recommendation') {
      expect(recs[0].bookKey).toBe('novel:lord-of-the-mysteries');
    }

    // Never stores auth tokens or active remote session IDs
    const rawStored = storageMock.get('story-advisor:user-1')!;
    expect(rawStored).not.toContain('password');
    expect(rawStored).not.toContain('token');
    expect(rawStored).not.toContain('ses_');
  });

  test('reload converts pending turn to interrupted and does not auto-submit', () => {
    const storageMock = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => storageMock.get(k) || null,
      setItem: (k: string, v: string) => storageMock.set(k, v),
      removeItem: (k: string) => storageMock.delete(k),
    };

    // Simulate session saved mid-turn (pending)
    const pendingState: StoredAdvisorState = {
      version: 1,
      sourceVersion,
      messages: [
        {
          id: 'msg-1',
          role: 'user',
          text: 'Tell me a story',
          createdAt: Date.now(),
        },
        {
          id: 'msg-2',
          role: 'assistant',
          records: [{ type: 'message', text: 'Preparing recommendations...' }],
          interrupted: false,
          createdAt: Date.now(),
        },
      ],
      filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
      isPending: true,
    };

    saveStoryAdvisorSession('guest', pendingState, fakeStorage as any);

    const restored = loadStoryAdvisorSession('guest', catalog, sourceVersion, fakeStorage as any);
    expect(restored).not.toBeNull();
    expect(restored!.isPending).toBe(false);
    expect(restored!.messages[1].interrupted).toBe(true);
  });

  test('corrupted storage falls back to memory safely without breaking', () => {
    const fakeStorage = {
      getItem: () => 'corrupted { non valid json',
      setItem: () => {},
      removeItem: () => {},
    };

    expect(() => loadStoryAdvisorSession('guest', catalog, sourceVersion, fakeStorage as any)).not.toThrow();
    const result = loadStoryAdvisorSession('guest', catalog, sourceVersion, fakeStorage as any);
    expect(result).toBeNull();
  });

  test('account isolation: separate namespaces and clearing session', () => {
    const storageMock = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => storageMock.get(k) || null,
      setItem: (k: string, v: string) => storageMock.set(k, v),
      removeItem: (k: string) => storageMock.delete(k),
    };

    saveStoryAdvisorSession(
      'alice',
      {
        version: 1,
        sourceVersion,
        messages: [{ id: 'm1', role: 'user', text: "Alice's secrets", createdAt: 1 }],
        filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
      },
      fakeStorage as any
    );

    // Bob loads his session
    const bobState = loadStoryAdvisorSession('bob', catalog, sourceVersion, fakeStorage as any);
    expect(bobState).toBeNull(); // Empty for Bob

    // Clear Alice's session
    clearStoryAdvisorSession('alice', fakeStorage as any);
    const aliceState = loadStoryAdvisorSession('alice', catalog, sourceVersion, fakeStorage as any);
    expect(aliceState).toBeNull();
  });

  test('route allowlist rules: correctly determines allowed vs hidden routes', () => {
    const { isStoryAdvisorRouteAllowed } = require('../components/public/story-advisor');
    expect(isStoryAdvisorRouteAllowed('/')).toBe(true);
    expect(isStoryAdvisorRouteAllowed('/novels')).toBe(true);
    expect(isStoryAdvisorRouteAllowed('/novels/shadow-slave')).toBe(true);
    expect(isStoryAdvisorRouteAllowed('/search')).toBe(true);
    expect(isStoryAdvisorRouteAllowed('/lists')).toBe(true);

    // Disallowed: Chapter reader
    expect(isStoryAdvisorRouteAllowed('/novels/shadow-slave/1')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/novels/shadow-slave/1.5')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/series/some-comic/10')).toBe(false);

    // Disallowed: Admin, Author, Auth, Profile
    expect(isStoryAdvisorRouteAllowed('/admin')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/admin/settings')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/author')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/author/novel-1')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/login')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/signup')).toBe(false);
    expect(isStoryAdvisorRouteAllowed('/profile/bookmarks')).toBe(false);
  });

  test('browser UI: launcher visibility, opening panel, escape focus restoration, and context chip', async ({ page }) => {
    // 1. Visit novel catalog home: launcher should be visible
    await page.goto('/novels');
    const launcher = page.getByRole('button', { name: 'Find a story' });
    await expect(launcher).toBeVisible();

    // 2. Click to open panel
    await launcher.click({ force: true });
    const panel = page.locator('#story-advisor-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'Story advisor' })).toBeVisible();
    await expect(panel.getByText('What would you like to read?')).toBeVisible();

    // 3. Press Escape to close and check focus
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(launcher).toBeFocused();

    // 4. Visit novel detail page: context chip appears
    await page.goto('/novels/weapons-of-mass-destruction');
    await launcher.click({ force: true });
    await expect(panel).toBeVisible();
    const contextBar = panel.locator('.advisor-context-bar');
    await expect(contextBar).toBeVisible();
    await expect(contextBar).toContainText('Weapons of Mass Destruction');

    // Click remove context
    await panel.getByRole('button', { name: 'Remove context' }).click();
    await expect(contextBar).toBeHidden();

    // Close panel
    await page.keyboard.press('Escape');

    // 5. Reader chapter page: launcher must be hidden
    await page.goto('/novels/weapons-of-mass-destruction/1');
    await expect(page.getByRole('button', { name: 'Find a story' })).toBeHidden();
  });
});
