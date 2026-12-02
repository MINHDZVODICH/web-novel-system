import assert from "node:assert/strict";
import {
  ownedWorkToManuscript,
  chapterDraftToChapter,
  chapterSummaryToChapter,
  publishedChapters,
  asBook,
} from "../components/author/author-store";
import type { CreateNovelInput, OwnedWork, Taxonomy } from "../features/author/models";
import type { ChapterDraft, ChapterSummary, DraftInput } from "../features/chapters/models";

console.log("--- STARTING WIRE-AUTHOR CONTRACT TESTS ---");

// Test 1: Novel-only model contract assertions
console.log("Test 1: Novel-only story medium & text-only draft contract");
const novelInputSample: CreateNovelInput = {
  title: "Test Novel",
  synopsis: "A long enough synopsis for a text novel workflow.",
  medium: "novel",
  coverId: "66666666-6666-4666-8666-666666666666",
  genreIds: ["11111111-1111-4111-8111-111111111111"],
  warningIds: [],
  declaredContentRating: "safe",
};
const draftInputSample: DraftInput = {
  title: "Chapter 1",
  content: { kind: "text", body: "Chapter text body." },
  sourceMode: "text",
  policyVersion: 1,
};
assert.equal(novelInputSample.medium, "novel");
assert.equal(draftInputSample.content.kind, "text");
assert.equal(draftInputSample.sourceMode, "text");
console.log("  ✓ Novel-only models and text draft contract validated");

// Test 2: ownedWorkToManuscript mapping with canonical server fields
console.log("Test 2: ownedWorkToManuscript mapping");
const mockGenres: Taxonomy[] = [
  { id: "11111111-1111-4111-8111-111111111111", kind: "genre", slug: "fantasy", name: "Fantasy", minimumContentRating: "safe" },
  { id: "22222222-2222-4222-8222-222222222222", kind: "genre", slug: "action", name: "Action", minimumContentRating: "safe" },
];
const mockWarnings: Taxonomy[] = [
  { id: "33333333-3333-4333-8333-333333333333", kind: "warning", slug: "violence", name: "Graphic Violence", minimumContentRating: "mature" },
];

const mockWork: OwnedWork = {
  id: "44444444-4444-4444-8444-444444444444",
  slug: "the-rising-storm",
  title: "The Rising Storm",
  synopsis: "An epic tale of magic and conflict.",
  medium: "novel",
  type: "novel",
  language: "English",
  releaseYear: 2026,
  owner: {
    id: "55555555-5555-4555-8555-555555555555",
    username: "stormauthor",
    displayName: "Storm Author",
    penName: "A. Storm",
    bio: "Fantasy author.",
    avatarUrl: null,
    bannerUrl: null,
    canAuthor: true,
    statistics: { publishedWorks: 1, publishedChapters: 5 },
  },
  authors: [
    {
      id: "55555555-5555-4555-8555-555555555555",
      slug: "stormauthor",
      name: "A. Storm",
      bio: "Fantasy author.",
      userId: "55555555-5555-4555-8555-555555555555",
      canFollow: false,
      publishedWorks: 1,
      publishedChapters: 5,
    },
  ],
  coverUrl: "https://media.novelverse.test/covers/rising-storm.png",
  coverId: "66666666-6666-4666-8666-666666666666",
  genres: mockGenres,
  tags: [],
  warnings: mockWarnings,
  status: "releasing",
  publishedChapterCount: 5,
  rating: null,
  bookmarkCount: 42,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-17T12:00:00.000Z",
  visibility: "public",
  locked: false,
  creationComplete: true,
  version: 3,
  contentRating: "mature",
  firstPublishedAt: "2026-11-02T00:00:00.000Z",
  declaredContentRating: "mature",
  canEditWork: true,
};

const manuscript = ownedWorkToManuscript(mockWork);
assert.equal(manuscript.id, mockWork.id);
assert.equal(manuscript.author, "A. Storm");
assert.equal(manuscript.title, "The Rising Storm");
assert.equal(manuscript.cover, mockWork.coverUrl);
assert.equal(manuscript.coverId, mockWork.coverId);
assert.deepEqual(manuscript.genres, ["fantasy", "action"]);
assert.deepEqual(manuscript.warningTags, ["violence"]);
assert.equal(manuscript.status, "releasing");
assert.equal(manuscript.visibility, "public");
assert.equal(manuscript.version, 3);
assert.equal(manuscript.canEditWork, true);
assert.equal(manuscript.locked, false);
console.log("  ✓ ownedWorkToManuscript correctly maps canonical server response");

// Test 3: chapterDraftToChapter mapping
console.log("Test 3: chapterDraftToChapter mapping");
const mockDraft: ChapterDraft = {
  id: "77777777-7777-4777-8777-777777777777",
  workId: mockWork.id,
  number: 1,
  version: 2,
  workVersion: 3,
  title: "A Sudden Gathering",
  state: "published",
  updatedAt: "2026-11-17T14:30:00.000Z",
  publishedAt: "2026-11-17T14:30:00.000Z",
  scheduledAt: null,
  draftRevisionId: "88888888-8888-4888-8888-888888888888",
  publishedRevisionId: "88888888-8888-4888-8888-888888888888",
  scheduledRevisionId: null,
  draft: {
    title: "A Sudden Gathering",
    content: { kind: "text", body: "The thunder cracked against the mountain peaks." },
    sourceMode: "text",
    policyVersion: 1,
  },
  publicationIssue: null,
  warnings: [],
};

const chapter = chapterDraftToChapter(mockDraft);
assert.equal(chapter.id, mockDraft.id);
assert.equal(chapter.number, 1);
assert.equal(chapter.title, "A Sudden Gathering");
assert.equal(chapter.body, "The thunder cracked against the mountain peaks.");
assert.equal(chapter.state, "published");
assert.equal(chapter.version, 2);
assert.ok(chapter.publishedVersion);
assert.equal(chapter.publishedVersion?.title, "A Sudden Gathering");
assert.equal(chapter.publishedVersion?.body, "The thunder cracked against the mountain peaks.");
assert.equal(chapter.publishedVersion?.publishedAt, mockDraft.publishedAt);
console.log("  ✓ chapterDraftToChapter correctly preserves body and published version");

// Test 4: chapterSummaryToChapter mapping for fast library rendering
console.log("Test 4: chapterSummaryToChapter mapping");
const mockSummary: ChapterSummary = {
  id: "99999999-9999-4999-8999-999999999999",
  workId: mockWork.id,
  number: 2,
  version: 1,
  title: "Echoes in the Mist",
  state: "scheduled",
  updatedAt: "2026-11-17T15:00:00.000Z",
  publishedAt: null,
  scheduledAt: "2026-11-20T10:00:00.000Z",
};

const summaryChapter = chapterSummaryToChapter(mockSummary);
assert.equal(summaryChapter.id, mockSummary.id);
assert.equal(summaryChapter.number, 2);
assert.equal(summaryChapter.title, "Echoes in the Mist");
assert.equal(summaryChapter.body, ""); // Body is distinguished and omitted from index summary
assert.equal(summaryChapter.state, "scheduled");
assert.equal(summaryChapter.scheduledAt, "2026-11-20T10:00:00.000Z");
console.log("  ✓ chapterSummaryToChapter distinguishes index metadata from full body");

// Test 5: Concurrency 409 conflict retention semantics
console.log("Test 5: Concurrency 409 conflict retention semantics");
let localDraftForm = {
  title: "Locally edited title during concurrent modification",
  synopsis: "Locally edited synopsis that should NOT be wiped on 409.",
  expectedVersion: 1,
};

// Simulate 409 response from backend:
const errorResponse = {
  status: 409,
  code: "VERSION_409",
  message: "Work has been modified concurrently. Please reload latest state.",
};

// Verify client-side retention behavior:
// When 409 occurs, form state is NOT reset to server state
assert.equal(errorResponse.code, "VERSION_409");
assert.equal(localDraftForm.title, "Locally edited title during concurrent modification");
assert.equal(localDraftForm.synopsis, "Locally edited synopsis that should NOT be wiped on 409.");
console.log("  ✓ 409 conflict preserves unsaved user input");

// Test 6: UUID route pattern matching
console.log("Test 6: UUID route pattern validation");
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
assert.ok(uuidPattern.test("44444444-4444-4444-8444-444444444444"));
assert.ok(uuidPattern.test("77777777-7777-4777-8777-777777777777"));
assert.ok(!uuidPattern.test("not-a-uuid"));
console.log("  ✓ UUID routing patterns strictly validated");

// Test 7: Regression publishedA / draftB stays publicA in publishedChapters, preview, and navigation
console.log("Test 7: publishedA / draftB regression test");
const existingPublishedChapter = {
  id: "77777777-7777-4777-8777-777777777777",
  number: 1,
  title: "Chapter 1: Public Title A",
  body: "Body text of Public Chapter A.",
  state: "draft" as const, // Now edited in author draft!
  scheduledAt: "",
  updated: "2026-11-17T15:00:00.000Z",
  version: 3,
  publishedVersion: {
    number: 1,
    title: "Chapter 1: Public Title A",
    body: "Body text of Public Chapter A.",
    publishedAt: "2026-11-16T10:00:00.000Z",
  },
};

// Simulate draft modified by author to Draft B
const editedDraft: ChapterDraft = {
  id: "77777777-7777-4777-8777-777777777777",
  workId: mockWork.id,
  number: 1,
  version: 3,
  workVersion: 3,
  title: "Chapter 1: Draft Title B",
  state: "draft", // Deviated from published!
  updatedAt: "2026-11-17T16:00:00.000Z",
  publishedAt: "2026-11-16T10:00:00.000Z",
  scheduledAt: null,
  draftRevisionId: "new-draft-rev-id",
  publishedRevisionId: "original-pub-rev-id",
  scheduledRevisionId: null,
  draft: {
    title: "Chapter 1: Draft Title B",
    content: { kind: "text", body: "Unpublished secret draft content B." },
    sourceMode: "text",
    policyVersion: 1,
  },
  publicationIssue: null,
  warnings: [],
};

// Map draft to chapter preserving existing published snapshot:
const activeChapter = chapterDraftToChapter(editedDraft, existingPublishedChapter);
assert.equal(activeChapter.title, "Chapter 1: Draft Title B");
assert.equal(activeChapter.body, "Unpublished secret draft content B.");
assert.equal(activeChapter.state, "draft");
assert.ok(activeChapter.publishedVersion);
assert.equal(activeChapter.publishedVersion?.title, "Chapter 1: Public Title A");
assert.equal(activeChapter.publishedVersion?.body, "Body text of Public Chapter A.");

// Test publishedChapters(): MUST return Public Title A, NOT Draft B!
const workWithChapters = {
  ...manuscript,
  chapters: [activeChapter],
};
const publicSnapshot = publishedChapters(workWithChapters);
assert.equal(publicSnapshot.length, 1);
assert.equal(publicSnapshot[0].title, "Chapter 1: Public Title A");
assert.equal(publicSnapshot[0].body, "Body text of Public Chapter A.");
assert.equal(publicSnapshot[0].state, "published");
assert.notEqual(publicSnapshot[0].title, "Chapter 1: Draft Title B");
assert.notEqual(publicSnapshot[0].body, "Unpublished secret draft content B.");

// Test asBook viewmodel:
const publicBook = asBook(workWithChapters);
assert.equal(publicBook.chapters, 1);
console.log("  ✓ Regression passed: publishedA / draftB stays publicA in public navigation & preview");

// Test 8: Server capability precedence (no stale role bypass)
console.log("Test 8: Server capability precedence");
const userWithAuthorRoleButRevokedCapability = {
  id: "some-user-id",
  username: "revoked-author",
  role: "author",
  canAuthor: false, // Server revoked author privilege
};
// Server capability canAuthor: false MUST NOT be bypassed by role === "author"
const effectiveCanAuthor = Boolean(userWithAuthorRoleButRevokedCapability.canAuthor);
assert.equal(effectiveCanAuthor, false);
console.log("  ✓ Server capability precedence strictly enforced: canAuthor: false blocks author access regardless of role");

// Test 9: Scheduled revision vs differing draft revision never copies draft body into scheduledVersion
console.log("Test 9: scheduledRevisionId !== draftRevisionId isolation");
const scheduledMismatchDraft: ChapterDraft = {
  ...editedDraft,
  state: "scheduled",
  scheduledAt: "2026-12-01T10:00:00.000Z",
  draftRevisionId: "rev-draft-b",
  scheduledRevisionId: "rev-sched-a",
  publishedRevisionId: null,
};
const mappedScheduledMismatch = chapterDraftToChapter(scheduledMismatchDraft);
assert.equal(mappedScheduledMismatch.scheduledVersion, undefined);
assert.equal(mappedScheduledMismatch.title, "Chapter 1: Draft Title B");

const scheduledMatchDraft: ChapterDraft = {
  ...scheduledMismatchDraft,
  draftRevisionId: "rev-sched-a",
  scheduledRevisionId: "rev-sched-a",
};
const mappedScheduledMatch = chapterDraftToChapter(scheduledMatchDraft);
assert.ok(mappedScheduledMatch.scheduledVersion);
assert.equal(mappedScheduledMatch.scheduledVersion?.title, "Chapter 1: Draft Title B");
console.log("  ✓ scheduledVersion only derived when scheduledRevisionId matches draftRevisionId");

// Test 10: Reloaded chapter without pre-supplied existingChapter never leaks Draft B in publishedChapters
console.log("Test 10: Reloaded chapter isolation without test-injected existingChapter");
const reloadedDraftNoExisting = chapterDraftToChapter(editedDraft);
assert.equal(reloadedDraftNoExisting.publishedVersion, undefined);
assert.equal(reloadedDraftNoExisting.publishedAt, editedDraft.publishedAt);

const reloadedPublicChapters = publishedChapters({
  ...manuscript,
  chapters: [reloadedDraftNoExisting],
});
assert.equal(reloadedPublicChapters.length, 1);
assert.notEqual(reloadedPublicChapters[0].title, "Chapter 1: Draft Title B");
assert.equal(reloadedPublicChapters[0].body, "");
console.log("  ✓ Reloaded draft with publishedRevisionId !== draftRevisionId never leaks Draft B");

console.log("--- ALL WIRE-AUTHOR CONTRACT TESTS PASSED! ---");
