import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  ownedWorkToManuscript,
  chapterDraftToChapter,
  publishedChapters,
} from "../components/author/author-store";
import type { OwnedWork } from "../features/author/models";
import type { ChapterDraft } from "../features/chapters/models";

test("Live Backend+Postgres Integration: Author flow, PG persistence, optimistic concurrency 409, and publishedA/draftB isolation", async () => {
  const { createCatalogFixture }: any = await import("../../backend/test/helpers/catalog-fixture" as any);
  const f = await createCatalogFixture();
  try {
    console.log("1. Testing real author access and capability contract...");
    const meRes = await f.h.request({
      method: "GET",
      path: "/api/v1/me",
      token: f.session.accessToken,
    });
    assert.equal(meRes.status, 200);
    // Real server capabilities present in AuthUser:
    assert.equal(typeof meRes.body.data.canAuthor, "boolean");
    assert.equal(typeof meRes.body.data.canCreateWork, "boolean");
    assert.equal(typeof meRes.body.data.canEditWork, "boolean");
    assert.equal(meRes.body.data.canAuthor, true);

    console.log("2. Creating novel with real UUID taxonomies and cover in PostgreSQL...");
    const novelTitle = "The Iron Citadel " + randomUUID().slice(0, 6);
    const createRes = await f.create({
      title: novelTitle,
      synopsis: "A sentinel defends the northern frontier against the creeping darkness.",
      medium: "novel",
      coverId: f.cover.id,
      genreIds: [f.genre.id],
      warningIds: [f.warning.id],
      declaredContentRating: "mature",
    });
    assert.equal(createRes.status, 201);
    const workData: OwnedWork = createRes.body.data;
    assert.equal(workData.title, novelTitle);
    assert.equal(workData.version, 1);
    assert.equal(workData.canEditWork, true);

    // SQL verification: Confirm novel is actually persisted in PostgreSQL table:
    const sqlWork = await f.h.db.work.findUnique({ where: { id: workData.id } });
    assert.ok(sqlWork, "Work must exist in PostgreSQL database");
    assert.equal(sqlWork.title, novelTitle);

    console.log("3. Reloading owned works from GET /api/v1/me/works...");
    const listRes = await f.h.request({
      method: "GET",
      path: "/api/v1/me/works?page=1&limit=20",
      token: f.session.accessToken,
    });
    assert.equal(listRes.status, 200);
    const foundWork = listRes.body.data.find((w: any) => w.id === workData.id);
    assert.ok(foundWork, "Created work must appear in server-persisted owned works list");

    const manuscript = ownedWorkToManuscript(foundWork);
    assert.equal(manuscript.title, novelTitle);
    assert.equal(manuscript.canEditWork, true);

    console.log("4. Updating work details with expectedVersion (optimistic concurrency)...");
    const updatedSynopsis = "Updated synopsis reflecting the deep frost.";
    const patchRes = await f.h.request({
      method: "PATCH",
      path: `/api/v1/works/${workData.id}`,
      token: f.session.accessToken,
      body: {
        expectedVersion: 1,
        synopsis: updatedSynopsis,
      },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.version, 2);
    assert.equal(patchRes.body.data.synopsis, updatedSynopsis);

    // Concurrency conflict test: Sending stale expectedVersion=1 MUST return 409 VERSION_409:
    const conflictRes = await f.h.request({
      method: "PATCH",
      path: `/api/v1/works/${workData.id}`,
      token: f.session.accessToken,
      body: {
        expectedVersion: 1, // Stale!
        synopsis: "This valid synopsis is at least thirty characters long to test 409.",
      },
    });
    assert.equal(conflictRes.status, 409);
    assert.equal(conflictRes.body.error?.code, "VERSION_409");

    console.log("5. Creating and publishing chapter 1 (Public Version A)...");
    const bodyA = "The sentinels kept their torches burning all night long through the bitter cold.".repeat(5);
    const createChapterRes = await f.h.request({
      method: "POST",
      path: `/api/v1/works/${workData.id}/chapters`,
      token: f.session.accessToken,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        number: 1,
        title: "Chapter 1: The First Torch",
        content: { kind: "text", body: bodyA },
        sourceMode: "text",
        policyVersion: 1,
        expectedWorkVersion: 2,
      },
    });
    assert.equal(createChapterRes.status, 201);
    const chapterId = createChapterRes.body.data.id;

    // Publish chapter 1:
    const publishRes = await f.h.request({
      method: "POST",
      path: `/api/v1/works/${workData.id}/chapters/${chapterId}/publications`,
      token: f.session.accessToken,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        expectedVersion: 1,
        acceptedGuidelines: true,
      },
    });
    assert.equal(publishRes.status, 201);
    assert.equal(publishRes.body.data.state, "published");

    console.log("6. Testing regression: Author modifies chapter draft (Draft B) -> Public remains Public A...");
    const bodyB = "Secret unpublished draft: The torches were suddenly extinguished by a shadow.".repeat(5);
    const draftSaveRes = await f.h.request({
      method: "PATCH",
      path: `/api/v1/works/${workData.id}/chapters/${chapterId}/draft`,
      token: f.session.accessToken,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        expectedVersion: 2, // Chapter version incremented after publication
        title: "Chapter 1: Extinguished Torches",
        content: { kind: "text", body: bodyB },
        sourceMode: "text",
        policyVersion: 1,
      },
    });
    assert.equal(draftSaveRes.status, 200);
    const modifiedDraftData: ChapterDraft = draftSaveRes.body.data;
    assert.equal(modifiedDraftData.state, "draft"); // Deviated from published!
    assert.equal(modifiedDraftData.title, "Chapter 1: Extinguished Torches");

    // Retrieve public reading view: MUST STILL BE VERSION A:
    // Update work to public and releasing to allow public reading:
    await f.h.db.work.update({
      where: { id: workData.id },
      data: { status: "releasing", visibility: "public" },
    });

    const publicReadRes = await f.h.request({
      method: "GET",
      path: `/api/v1/works/${workData.id}/chapters/${chapterId}?contentMode=all`,
    });
    assert.equal(publicReadRes.status, 200);
    const pubData = publicReadRes.body.data;
    assert.equal(pubData.title, "Chapter 1: The First Torch");
    assert.equal(pubData.body, bodyA);
    assert.notEqual(pubData.title, "Chapter 1: Extinguished Torches");
    assert.notEqual(pubData.body, bodyB);

    // Test client viewmodel mapping:
    const mappedChapter = chapterDraftToChapter(modifiedDraftData, {
      id: chapterId,
      number: 1,
      title: "Chapter 1: The First Torch",
      body: bodyA,
      state: "draft",
      scheduledAt: "",
      updated: new Date().toISOString(),
      publishedVersion: {
        number: 1,
        title: "Chapter 1: The First Torch",
        body: bodyA,
        publishedAt: publishRes.body.data.publishedAt,
      },
    });
    const publicChaptersList = publishedChapters({
      ...manuscript,
      chapters: [mappedChapter],
    });
    assert.equal(publicChaptersList.length, 1);
    assert.equal(publicChaptersList[0].title, "Chapter 1: The First Torch");
    assert.equal(publicChaptersList[0].body, bodyA);
    assert.equal(publicChaptersList[0].state, "published");

    console.log("7. Deleting work with confirmationTitle...");
    const preDeleteWork = await f.h.db.work.findUniqueOrThrow({ where: { id: workData.id } });
    const deleteRes = await f.h.request({
      method: "DELETE",
      path: `/api/v1/works/${workData.id}`,
      token: f.session.accessToken,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        expectedVersion: preDeleteWork.version,
        confirmationTitle: novelTitle,
      },
    });
    assert.equal(deleteRes.status, 200);

    // SQL verification: confirm work is deleted from database:
    const deletedSqlWork = await f.h.db.work.findUnique({ where: { id: workData.id } });
    assert.equal(deletedSqlWork, null, "Work must be deleted from PostgreSQL database");

    console.log("✓ Live backend + PostgreSQL integration passed with all assertions verified!");
  } finally {
    await f.h.close();
  }
});
