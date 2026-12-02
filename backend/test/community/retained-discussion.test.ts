import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";

async function createTestUser(h: any, prefix = "user") {
  const hex = randomUUID().replace(/-/g, "").slice(0, 8);
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9]/g, "");
  const username = `${cleanPrefix}${hex}`.slice(0, 20);
  const input = {
    username,
    email: `${username}@example.com`,
    password: "Password123!",
  };
  const reg = await h.request({
    method: "POST",
    path: "/api/v1/auth/register",
    body: input,
  });
  assert.equal(reg.status, 201, `Register failed: ${JSON.stringify(reg.body)}`);
  const login = await h.request({
    method: "POST",
    path: "/api/v1/auth/login",
    body: { login: input.username, password: input.password },
  });
  assert.equal(login.status, 200, `Login failed: ${JSON.stringify(login.body)}`);
  return {
    userId: login.body.data.user.id,
    token: login.body.data.accessToken,
    username: input.username,
  };
}

test("Finding 1 regression: GET /posts with omitted parentId must return root posts only; parentId selects replies", { timeout: 30000 }, async () => {
  const pub = await createPublishedFixture("novel");
  const h = pub.h;
  const token = pub.session.accessToken;
  const workId = pub.workId;

  try {
    // 1. Create root comment C1
    const resC1 = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token,
      body: {
        kind: "comment",
        target: { type: "work", id: workId },
        title: "Root Comment 1",
        body: "Top-level comment body.",
      },
    });
    assert.equal(resC1.status, 201, `C1 creation failed: ${JSON.stringify(resC1.body)}`);
    const c1Id = resC1.body.data.id;

    // 2. Create reply R1 to C1
    const resR1 = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token,
      body: {
        kind: "comment",
        target: { type: "work", id: workId },
        parentId: c1Id,
        title: "Reply to C1",
        body: "Reply comment body.",
      },
    });
    assert.equal(resR1.status, 201, `R1 creation failed: ${JSON.stringify(resR1.body)}`);
    const r1Id = resR1.body.data.id;

    // 3. Query GET /posts?targetType=work&targetId=workId without parentId
    const listRoots = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=work&targetId=${workId}`,
      token,
    });
    assert.equal(listRoots.status, 200);
    const rootIds = listRoots.body.data.map((p: any) => p.id);

    // Root list MUST include C1 and MUST NOT include R1
    assert.ok(rootIds.includes(c1Id), "Root listing must contain root comment C1");
    assert.ok(!rootIds.includes(r1Id), "Root listing must NOT contain reply R1 when parentId is omitted");
    assert.equal(listRoots.body.meta.total, 1, "meta.total must only count root posts");

    // 4. Query GET /posts?parentId=c1Id
    const listReplies = await h.request({
      method: "GET",
      path: `/api/v1/posts?parentId=${c1Id}`,
      token,
    });
    assert.equal(listReplies.status, 200);
    const replyIds = listReplies.body.data.map((p: any) => p.id);
    assert.ok(replyIds.includes(r1Id), "Reply listing must contain R1");
    assert.ok(!replyIds.includes(c1Id), "Reply listing must NOT contain C1");
    assert.equal(listReplies.body.meta.total, 1, "meta.total must count replies for parentId");
  } finally {
    await h.close();
  }
});

test("Finding 2 regression: replyCount must strictly agree with canonical visibility predicate", { timeout: 30000 }, async () => {
  const pub = await createPublishedFixture("novel");
  const h = pub.h;
  const authorA = pub.session.user.id;
  const tokenA = pub.session.accessToken;
  const workId = pub.workId;

  try {
    const userB = await createTestUser(h, "reply_b");
    const userC = await createTestUser(h, "reply_c");

    // 1. Author A creates root comment C1
    const resC1 = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: tokenA,
      body: {
        kind: "comment",
        target: { type: "work", id: workId },
        title: "Root Comment for Reply Count Test",
        body: "Root comment body.",
      },
    });
    assert.equal(resC1.status, 201);
    const c1Id = resC1.body.data.id;

    // 2. User B posts reply R1
    const resR1 = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.token,
      body: {
        kind: "comment",
        target: { type: "work", id: workId },
        parentId: c1Id,
        title: "User B Reply",
        body: "User B body.",
      },
    });
    assert.equal(resR1.status, 201);
    const r1Id = resR1.body.data.id;

    // 3. User C posts reply R2
    const resR2 = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userC.token,
      body: {
        kind: "comment",
        target: { type: "work", id: workId },
        parentId: c1Id,
        title: "User C Reply",
        body: "User C body.",
      },
    });
    assert.equal(resR2.status, 201);

    // Baseline: Author A sees replyCount = 2, agreeing with GET /posts?parentId=c1Id
    const getBase = await h.request({
      method: "GET",
      path: `/api/v1/posts/${c1Id}`,
      token: tokenA,
    });
    const listRepliesBase = await h.request({
      method: "GET",
      path: `/api/v1/posts?parentId=${c1Id}`,
      token: tokenA,
    });
    assert.equal(getBase.body.data.replyCount, 2);
    assert.equal(getBase.body.data.replyCount, listRepliesBase.body.data.length, "replyCount must agree with canonical replies list count");

    // Test A: Author A blocks User B
    const blockRes = await h.request({
      method: "PUT",
      path: `/api/v1/me/blocks/${userB.userId}`,
      token: tokenA,
      body: {},
    });
    assert.equal(blockRes.status, 200, `Block failed: ${JSON.stringify(blockRes.body)}`);

    // Author A should now see replyCount = 1 (User B's reply hidden)
    const getAfterBlock = await h.request({
      method: "GET",
      path: `/api/v1/posts/${c1Id}`,
      token: tokenA,
    });
    const listRepliesAfterBlock = await h.request({
      method: "GET",
      path: `/api/v1/posts?parentId=${c1Id}`,
      token: tokenA,
    });
    assert.equal(getAfterBlock.body.data.replyCount, 1, "replyCount for Author A must exclude blocked User B");
    assert.equal(getAfterBlock.body.data.replyCount, listRepliesAfterBlock.body.data.length, "replyCount must agree with canonical replies list count after block");

    // Anonymous viewer (unauthenticated) should see replyCount = 2 (neither blocked globally)
    const getAnon = await h.request({
      method: "GET",
      path: `/api/v1/posts/${c1Id}`,
    });
    const listRepliesAnon = await h.request({
      method: "GET",
      path: `/api/v1/posts?parentId=${c1Id}`,
    });
    assert.equal(getAnon.body.data.replyCount, 2, "replyCount for anonymous viewer must show active unblocked replies");
    assert.equal(getAnon.body.data.replyCount, listRepliesAnon.body.data.length, "replyCount must agree with canonical replies list count for anon");

    // Test B: Admin locks User C (ru.status = 'locked')
    await h.db.user.update({
      where: { id: userC.userId },
      data: { status: "locked" },
    });

    // Author A now sees replyCount = 0 (B is blocked, C is locked)
    const getAfterLockA = await h.request({
      method: "GET",
      path: `/api/v1/posts/${c1Id}`,
      token: tokenA,
    });
    const listRepliesAfterLockA = await h.request({
      method: "GET",
      path: `/api/v1/posts?parentId=${c1Id}`,
      token: tokenA,
    });
    assert.equal(getAfterLockA.body.data.replyCount, 0, "replyCount for Author A must be 0 when B blocked and C locked");
    assert.equal(getAfterLockA.body.data.replyCount, listRepliesAfterLockA.body.data.length, "replyCount must agree with canonical replies list count when all replies inactive/blocked");

    // Anonymous viewer now sees replyCount = 1 (C is locked, B is active)
    const getAnonAfterLock = await h.request({
      method: "GET",
      path: `/api/v1/posts/${c1Id}`,
    });
    const listRepliesAnonAfterLock = await h.request({
      method: "GET",
      path: `/api/v1/posts?parentId=${c1Id}`,
    });
    assert.equal(getAnonAfterLock.body.data.replyCount, 1, "replyCount for anonymous viewer must exclude locked author C");
    assert.equal(getAnonAfterLock.body.data.replyCount, listRepliesAnonAfterLock.body.data.length, "replyCount must agree with canonical replies list count for anon after lock");

    // Test C: Parent post is a reply -> replyCount must be 0
    const userD = await createTestUser(h, "reply_d");
    const getReplyPost = await h.request({
      method: "GET",
      path: `/api/v1/posts/${r1Id}`,
      token: userD.token,
    });
    assert.equal(getReplyPost.status, 200);
    assert.equal(getReplyPost.body.data.replyCount, 0, "Replies to replies are not supported; replyCount of a reply must always be 0");

    // Test D: Parent post author locked -> root post and replies are hidden from canonical listing
    await h.db.user.update({
      where: { id: authorA },
      data: { status: "locked" },
    });
    const listRootsLockedParent = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=work&targetId=${workId}`,
      token: userB.token,
    });
    assert.equal(listRootsLockedParent.body.data.length, 0, "Locked parent author hides root post from post list");
    const listRepliesLockedParent = await h.request({
      method: "GET",
      path: `/api/v1/posts?parentId=${c1Id}`,
      token: userB.token,
    });
    assert.equal(listRepliesLockedParent.body.data.length, 0, "Locked parent author hides descendant replies from canonical replies list");
  } finally {
    await h.close();
  }
});

test("Finding 3 & 4 regression: paired targetType/targetId input validation", { timeout: 30000 }, async () => {
  const pub = await createPublishedFixture("novel");
  const h = pub.h;
  const token = pub.session.accessToken;
  const workId = pub.workId;

  try {
    // 1. targetType without targetId -> 400 VALIDATION_400
    const resOnlyType = await h.request({
      method: "GET",
      path: "/api/v1/posts?targetType=work",
      token,
    });
    assert.equal(resOnlyType.status, 400, "targetType without targetId must return 400");
    assert.equal(resOnlyType.body.error.code, "VALIDATION_400");

    // 2. targetId without targetType -> 400 VALIDATION_400
    const resOnlyId = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetId=${workId}`,
      token,
    });
    assert.equal(resOnlyId.status, 400, "targetId without targetType must return 400");
    assert.equal(resOnlyId.body.error.code, "VALIDATION_400");

    // 3. Both targetType and targetId -> 200 OK
    const resBoth = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=work&targetId=${workId}`,
      token,
    });
    assert.equal(resBoth.status, 200, "Both targetType and targetId must succeed with 200");

    // 4. Neither targetType nor targetId -> 200 OK
    const resNeither = await h.request({
      method: "GET",
      path: "/api/v1/posts",
      token,
    });
    assert.equal(resNeither.status, 200, "Omitted targetType and targetId must succeed with 200");
  } finally {
    await h.close();
  }
});

test("Finding 5 & 8 regression: backend-generated reply notification href points to reachable route without # anchor across novel/comic and chapter/work destinations", { timeout: 30000 }, async () => {
  const pubNovel = await createPublishedFixture("novel");
  const pubComic = await createPublishedFixture("comic");
  const hNovel = pubNovel.h;
  const hComic = pubComic.h;

  try {
    const novelRow = await hNovel.db.work.findUniqueOrThrow({ where: { id: pubNovel.workId } });
    const comicRow = await hComic.db.work.findUniqueOrThrow({ where: { id: pubComic.workId } });
    const novelAuthorToken = pubNovel.session.accessToken;
    const comicAuthorToken = pubComic.session.accessToken;

    const userB = await createTestUser(hNovel, "notif_user_b");
    const userComicB = await createTestUser(hComic, "notif_user_cb");

    // Destination 1: Novel Work
    const resNovelWorkC = await hNovel.request({
      method: "POST",
      path: "/api/v1/posts",
      token: novelAuthorToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubNovel.workId },
        title: "Novel Work Comment",
        body: "Top-level comment on novel work.",
      },
    });
    assert.equal(resNovelWorkC.status, 201);
    const resNovelWorkReply = await hNovel.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.token,
      body: {
        kind: "comment",
        target: { type: "work", id: pubNovel.workId },
        parentId: resNovelWorkC.body.data.id,
        title: "Novel Work Reply",
        body: "Reply on novel work.",
      },
    });
    assert.equal(resNovelWorkReply.status, 201);
    const novelWorkReplyId = resNovelWorkReply.body.data.id;

    // Destination 2: Novel Chapter
    const resNovelChapC = await hNovel.request({
      method: "POST",
      path: "/api/v1/posts",
      token: novelAuthorToken,
      body: {
        kind: "comment",
        target: { type: "chapter", id: pubNovel.chapter.id },
        title: "Novel Chapter Comment",
        body: "Top-level comment on novel chapter.",
      },
    });
    assert.equal(resNovelChapC.status, 201);
    const resNovelChapReply = await hNovel.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.token,
      body: {
        kind: "comment",
        target: { type: "chapter", id: pubNovel.chapter.id },
        parentId: resNovelChapC.body.data.id,
        title: "Novel Chapter Reply",
        body: "Reply on novel chapter.",
      },
    });
    assert.equal(resNovelChapReply.status, 201);
    const novelChapReplyId = resNovelChapReply.body.data.id;

    // Verify Novel Notifications for Author
    const notifsNovel = await hNovel.request({
      method: "GET",
      path: "/api/v1/me/notifications",
      token: novelAuthorToken,
    });
    assert.equal(notifsNovel.status, 200);

    const novelWorkNotif = notifsNovel.body.data.find((n: any) => n.text.includes(resNovelWorkReply.body.data.body));
    assert.ok(novelWorkNotif, "Novel work reply notification must exist");
    assert.equal(novelWorkNotif.href, `/novels/${novelRow.slug}`, "Novel work notification must be reachable page URL without # anchor");
    assert.ok(!novelWorkNotif.href.includes("#"), "Href must not contain # anchor (frozen frontend lacks exact-reply anchoring)");

    const novelChapNotif = notifsNovel.body.data.find((n: any) => n.text.includes(resNovelChapReply.body.data.body));
    assert.ok(novelChapNotif, "Novel chapter reply notification must exist");
    assert.equal(novelChapNotif.href, `/novels/${novelRow.slug}/${pubNovel.chapter.number}`, "Novel chapter notification must use chapter number format without # anchor");
    assert.ok(!novelChapNotif.href.includes("#"), "Href must not contain # anchor");

    // Destination 3: Comic Work
    const resComicWorkC = await hComic.request({
      method: "POST",
      path: "/api/v1/posts",
      token: comicAuthorToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubComic.workId },
        title: "Comic Work Comment",
        body: "Top-level comment on comic work.",
      },
    });
    assert.equal(resComicWorkC.status, 201);
    const resComicWorkReply = await hComic.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userComicB.token,
      body: {
        kind: "comment",
        target: { type: "work", id: pubComic.workId },
        parentId: resComicWorkC.body.data.id,
        title: "Comic Work Reply",
        body: "Reply on comic work.",
      },
    });
    assert.equal(resComicWorkReply.status, 201);

    // Destination 4: Comic Chapter
    const resComicChapC = await hComic.request({
      method: "POST",
      path: "/api/v1/posts",
      token: comicAuthorToken,
      body: {
        kind: "comment",
        target: { type: "chapter", id: pubComic.chapter.id },
        title: "Comic Chapter Comment",
        body: "Top-level comment on comic chapter.",
      },
    });
    assert.equal(resComicChapC.status, 201);
    const resComicChapReply = await hComic.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userComicB.token,
      body: {
        kind: "comment",
        target: { type: "chapter", id: pubComic.chapter.id },
        parentId: resComicChapC.body.data.id,
        title: "Comic Chapter Reply",
        body: "Reply on comic chapter.",
      },
    });
    assert.equal(resComicChapReply.status, 201);

    // Verify Comic Notifications for Author
    const notifsComic = await hComic.request({
      method: "GET",
      path: "/api/v1/me/notifications",
      token: comicAuthorToken,
    });
    assert.equal(notifsComic.status, 200);

    const comicWorkNotif = notifsComic.body.data.find((n: any) => n.text.includes(resComicWorkReply.body.data.body));
    assert.ok(comicWorkNotif, "Comic work reply notification must exist");
    assert.equal(comicWorkNotif.href, `/series/${comicRow.slug}`, "Comic work notification must use /series/:slug without # anchor");
    assert.ok(!comicWorkNotif.href.includes("#"), "Href must not contain # anchor");

    const comicChapNotif = notifsComic.body.data.find((n: any) => n.text.includes(resComicChapReply.body.data.body));
    assert.ok(comicChapNotif, "Comic chapter reply notification must exist");
    assert.equal(comicChapNotif.href, `/series/${comicRow.slug}/${pubComic.chapter.number}`, "Comic chapter notification must use /series/:slug/:chapterNumber without # anchor");
    assert.ok(!comicChapNotif.href.includes("#"), "Href must not contain # anchor");
  } finally {
    await pubComic.h.close();
    await pubNovel.h.close();
  }
});

test("Missing or deleted target fails closed with 404 and does not emit broken fallback notification", { timeout: 30000 }, async () => {
  const pub = await createPublishedFixture("novel");
  const h = pub.h;
  const token = pub.session.accessToken;

  try {
    const userB = await createTestUser(h, "absent_target");

    // 1. Missing work target returns 404 WORK_404
    const fakeWorkId = randomUUID();
    const resMissingWork = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.token,
      body: {
        kind: "comment",
        target: { type: "work", id: fakeWorkId },
        title: "Post on Missing Work",
        body: "Should fail with 404.",
      },
    });
    assert.equal(resMissingWork.status, 404, "Missing work must return 404");
    assert.equal(resMissingWork.body.error.code, "WORK_404");

    // 2. Missing chapter target returns 404 CHAPTER_404
    const fakeChapId = randomUUID();
    const resMissingChap = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.token,
      body: {
        kind: "comment",
        target: { type: "chapter", id: fakeChapId },
        title: "Post on Missing Chapter",
        body: "Should fail with 404.",
      },
    });
    assert.equal(resMissingChap.status, 404, "Missing chapter must return 404");
    assert.equal(resMissingChap.body.error.code, "CHAPTER_404");

    // 3. Create a valid comment on valid work
    const resValidC = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token,
      body: {
        kind: "comment",
        target: { type: "work", id: pub.workId },
        title: "Valid Parent Comment",
        body: "Parent body before deletion.",
      },
    });
    assert.equal(resValidC.status, 201);
    const validParentId = resValidC.body.data.id;

    // Delete the work
    const wRow = await h.db.work.findUnique({ where: { id: pub.workId } });
    await pub.command("POST", "/works/deletions", {
      items: [{ workId: pub.workId, confirmationTitle: wRow?.title, expectedVersion: wRow?.version }],
    });

    // 4. Attempting to reply to a post on a deleted work fails closed with 404 WORK_404
    const resReplyOnDeletedWork = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.token,
      body: {
        kind: "comment",
        target: { type: "work", id: pub.workId },
        parentId: validParentId,
        title: "Reply on Deleted Work",
        body: "Should fail closed.",
      },
    });
    assert.equal(resReplyOnDeletedWork.status, 404, "Reply on deleted work must return 404");
    assert.equal(resReplyOnDeletedWork.body.error.code, "WORK_404");

    // 5. Verify no notification with relative href or starting with # was emitted in DB
    const brokenNotifs = await h.db.$queryRaw<any[]>`
      SELECT id, href FROM notifications WHERE href LIKE '#%' OR href IS NULL
    `;
    assert.equal(brokenNotifs.length, 0, "No notifications with bare # or null href must ever be created");
  } finally {
    await h.close();
  }
});
