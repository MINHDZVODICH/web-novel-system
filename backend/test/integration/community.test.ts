import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createW3Harness } from "./w3-harness";

async function createTestCoverAsset(
  db: any,
  params: {
    id?: string;
    ownerId: string;
    state?: string;
  },
) {
  const id = params.id ?? randomUUID();
  const state = params.state ?? "ready";
  await db.mediaAsset.create({
    data: {
      id,
      ownerId: params.ownerId,
      purpose: "cover",
      state,
      sourceKey: `raw/${id}.jpg`,
      declaredMime: "image/jpeg",
      declaredSize: 1024,
      sourceVersionId: "v1",
      checksum: "abc123checksum",
      verifiedObjectKey: state === "ready" ? `covers/${id}.jpg` : null,
      mime: "image/jpeg",
      sizeBytes: 1024,
      width: 800,
      height: 1000,
    },
  });
  return id;
}

test("community comments/reviews, replies->notifications, votes, saved posts, reports, and scope restrictions", async () => {
  const pubWork = await createPublishedFixture();
  const h = await createW3Harness();
  try {
    const userA = await h.registerUser("member");
    const userB = await h.registerUser("member");

    // Fake bearer tokens must fail closed (401), never impersonate
    for (const fake of ["user-victim", "admin-token", "not.a.jwt"]) {
      const deniedPost = await h.request({
        method: "POST",
        path: "/api/v1/posts",
        token: fake,
        body: {
          kind: "comment",
          target: { type: "work", id: pubWork.workId },
          title: "Spoof",
          body: "Should be denied",
        },
      });
      assert.equal(deniedPost.status, 401);

      const deniedGet = await h.request({
        method: "GET",
        path: `/api/v1/posts?targetType=work&targetId=${pubWork.workId}`,
        token: fake,
      });
      assert.equal(deniedGet.status, 401);
    }

    // Negative validation: standalone board, wall/user, removed kind 'post', invalid review/comment states rejected (400)
    for (const badPayload of [
      {
        kind: "comment",
        target: { type: "board", id: randomUUID() },
        title: "Board target",
        body: "Should fail validation",
      },
      {
        kind: "comment",
        target: { type: "user", id: userA.userId },
        title: "Wall target",
        body: "Should fail validation",
      },
      {
        kind: "post",
        target: { type: "work", id: pubWork.workId },
        title: "Removed kind",
        body: "Should fail validation",
      },
      {
        kind: "review",
        target: { type: "work", id: pubWork.workId },
        title: "Review missing rating",
        body: "Needs rating",
      },
      {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "Comment with rating",
        body: "Should not have rating",
        rating: 5,
      },
    ]) {
      const badRes = await h.request({
        method: "POST",
        path: "/api/v1/posts",
        token: userA.accessToken,
        body: badPayload,
      });
      assert.equal(badRes.status, 400, JSON.stringify(badPayload));
    }

    // Create root comment on published story as userA
    const created = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "Story Discussion",
        body: "Hello novel readers!",
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const postId = created.body.data.id as string;
    assert.equal(created.body.data.author.id, userA.userId);
    assert.equal(created.body.data.likes, 0);

    // Create story review with rating as userA
    const reviewRes = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "review",
        target: { type: "work", id: pubWork.workId },
        title: "Excellent novel",
        body: "A gripping read from start to finish.",
        rating: 9,
      },
    });
    assert.equal(reviewRes.status, 201, JSON.stringify(reviewRes.body));
    assert.equal(reviewRes.body.data.rating, 9);
    assert.equal(reviewRes.body.data.kind, "review");

    // Reply as userB -> creates notification for userA
    const reply = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "",
        body: "Nice comment from userB",
        parentId: postId,
      },
    });
    assert.equal(reply.status, 201, JSON.stringify(reply.body));

    const workSlug = (await pubWork.work()).slug;
    const notifsA = await h.request({
      method: "GET",
      path: "/api/v1/me/notifications",
      token: userA.accessToken,
    });
    assert.equal(notifsA.status, 200);
    assert.ok(
      notifsA.body.data.some(
        (n: any) =>
          n.type === "reply" && n.href === `/novels/${workSlug}`,
      ),
    );

    // Vote and remove vote as userB
    const up = await h.request({
      method: "PUT",
      path: `/api/v1/posts/${postId}/vote`,
      token: userB.accessToken,
      body: { value: 1 },
    });
    assert.equal(up.status, 200);
    assert.equal(up.body.data.likes, 1);
    assert.equal(up.body.data.currentVote, 1);

    const down = await h.request({
      method: "PUT",
      path: `/api/v1/posts/${postId}/vote`,
      token: userB.accessToken,
      body: { value: -1 },
    });
    assert.equal(down.status, 200);
    assert.equal(down.body.data.likes, 0);
    assert.equal(down.body.data.dislikes, 1);

    const unvote = await h.request({
      method: "DELETE",
      path: `/api/v1/posts/${postId}/vote`,
      token: userB.accessToken,
    });
    assert.equal(unvote.status, 200);
    assert.equal(unvote.body.data.likes, 0);
    assert.equal(unvote.body.data.dislikes, 0);

    // Save & unsave post as userB
    const save = await h.request({
      method: "PUT",
      path: `/api/v1/me/saved-posts/${postId}`,
      token: userB.accessToken,
    });
    assert.equal(save.status, 200);
    const savedList = await h.request({
      method: "GET",
      path: "/api/v1/me/saved-posts",
      token: userB.accessToken,
    });
    assert.equal(savedList.status, 200);
    assert.equal(savedList.body.data.length, 1);
    assert.equal(savedList.body.data[0].id, postId);

    const unsave = await h.request({
      method: "DELETE",
      path: `/api/v1/me/saved-posts/${postId}`,
      token: userB.accessToken,
    });
    assert.equal(unsave.status, 200);

    // Report post as userB
    const report = await h.request({
      method: "POST",
      path: "/api/v1/reports",
      token: userB.accessToken,
      body: {
        target: { type: "post", id: postId },
        reason: "Testing report flow",
      },
    });
    assert.equal(report.status, 201, JSON.stringify(report.body));
    assert.equal(report.body.data.status, "new");
  } finally {
    await h.close();
    await pubWork.h.close();
  }
});

test("community parent visibility: blocked users cannot reply, nested replies rejected, soft-delete hides reply chain", async () => {
  const pubWork = await createPublishedFixture();
  const h = await createW3Harness();
  try {
    const userA = await h.registerUser("member");
    const userB = await h.registerUser("member");

    // 1. userA creates root comment
    const rootRes = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "Root discussion",
        body: "Author A root comment",
      },
    });
    assert.equal(rootRes.status, 201);
    const rootId = rootRes.body.data.id as string;

    // 2. userA blocks userB -> userB cannot reply to userA's comment (404), no notification inserted
    await h.db.userBlock.create({
      data: { blockerId: userA.userId, blockedId: userB.userId },
    });

    const blockedReply = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "",
        body: "Sneaky reply from blocked B",
        parentId: rootId,
      },
    });
    assert.equal(blockedReply.status, 404);

    const replyCountAfterBlock = await h.db.post.count({
      where: { parentId: rootId },
    });
    assert.equal(replyCountAfterBlock, 0);

    const notifsA = await h.db.notification.count({
      where: { userId: userA.userId, type: "reply" },
    });
    assert.equal(notifsA, 0);

    // 3. userA unblocks userB -> userB can reply (201)
    await h.db.userBlock.deleteMany({
      where: { blockerId: userA.userId, blockedId: userB.userId },
    });

    const allowedReply = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userB.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "",
        body: "Legitimate reply from userB",
        parentId: rootId,
      },
    });
    assert.equal(allowedReply.status, 201);
    const replyId = allowedReply.body.data.id as string;

    // 4. Nested replies to replies are rejected with 400 VALIDATION_400
    const nestedReply = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "",
        body: "Attempting nested reply to a reply",
        parentId: replyId,
      },
    });
    assert.equal(nestedReply.status, 400);

    // 5. Soft-deleting root comment hides replies from direct GET and list queries
    await h.request({
      method: "DELETE",
      path: `/api/v1/posts/${rootId}`,
      token: userA.accessToken,
    });

    assert.equal(
      (await h.request({ method: "GET", path: `/api/v1/posts/${replyId}` }))
        .status,
      404,
    );
    const listRes = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=work&targetId=${pubWork.workId}`,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 0);
  } finally {
    await h.close();
    await pubWork.h.close();
  }
});

test("community enforces post target visibility after work hide, chapter unpublish, and user block, while allowing stale vote/save cleanup", async () => {
  const pubWork = await createPublishedFixture();
  const pubChapterWork = await createPublishedFixture();
  const pubBlockWork = await createPublishedFixture();
  const h = await createW3Harness();
  try {
    const userA = await h.registerUser("member");
    const userB = await h.registerUser("member");
    const ch = await h.db.chapter.findFirstOrThrow({
      where: { workId: pubChapterWork.workId },
    });

    // 1. Create posts on published work and published chapter
    const workPostRes = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "review",
        target: { type: "work", id: pubWork.workId },
        title: "Work review",
        body: "Sensitive work post body",
        rating: 9,
      },
    });
    assert.equal(workPostRes.status, 201, JSON.stringify(workPostRes.body));
    const workPostId = workPostRes.body.data.id as string;

    const chapterPostRes = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "comment",
        target: { type: "chapter", id: ch.id },
        title: "",
        body: "Sensitive chapter post body",
      },
    });
    assert.equal(
      chapterPostRes.status,
      201,
      JSON.stringify(chapterPostRes.body),
    );
    const chapterPostId = chapterPostRes.body.data.id as string;

    // userB saves & votes on both while public
    for (const pid of [workPostId, chapterPostId]) {
      assert.equal(
        (
          await h.request({
            method: "PUT",
            path: `/api/v1/me/saved-posts/${pid}`,
            token: userB.accessToken,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await h.request({
            method: "PUT",
            path: `/api/v1/posts/${pid}/vote`,
            token: userB.accessToken,
            body: { value: 1 },
          })
        ).status,
        200,
      );
    }

    // Verify visible before hiding/unpublishing
    assert.equal(
      (await h.request({ method: "GET", path: `/api/v1/posts/${workPostId}` }))
        .status,
      200,
    );
    assert.equal(
      (
        await h.request({
          method: "GET",
          path: `/api/v1/posts/${chapterPostId}`,
        })
      ).status,
      200,
    );

    // 2. Hide work & unpublish chapter
    await h.db.work.update({
      where: { id: pubWork.workId },
      data: { visibility: "private" },
    });
    await h.db.chapter.update({
      where: { id: ch.id },
      data: { publishedAt: null, publishedRevisionId: null },
    });

    // Direct GET (anon & userB & userA) must return 404 without body/counts
    for (const pid of [workPostId, chapterPostId]) {
      for (const tok of [undefined, userA.accessToken, userB.accessToken]) {
        const direct = await h.request({
          method: "GET",
          path: `/api/v1/posts/${pid}`,
          token: tok,
        });
        assert.equal(direct.status, 404);
        assert.equal(direct.body.data, undefined);
      }
      // Re-voting / re-saving on hidden target must fail (404)
      assert.equal(
        (
          await h.request({
            method: "PUT",
            path: `/api/v1/posts/${pid}/vote`,
            token: userB.accessToken,
            body: { value: -1 },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await h.request({
            method: "PUT",
            path: `/api/v1/me/saved-posts/${pid}`,
            token: userB.accessToken,
          })
        ).status,
        404,
      );
    }

    // List & saved-posts must exclude hidden work & unpublished chapter BEFORE count/pagination
    const listWork = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=work&targetId=${pubWork.workId}`,
    });
    assert.equal(listWork.status, 200);
    assert.equal(listWork.body.data.length, 0);
    assert.equal(listWork.body.meta.total, 0);

    const listChapter = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=chapter&targetId=${ch.id}`,
    });
    assert.equal(listChapter.status, 200);
    assert.equal(listChapter.body.data.length, 0);
    assert.equal(listChapter.body.meta.total, 0);

    const savedB = await h.request({
      method: "GET",
      path: "/api/v1/me/saved-posts",
      token: userB.accessToken,
    });
    assert.equal(savedB.status, 200);
    assert.equal(savedB.body.data.length, 0);
    assert.equal(savedB.body.meta.total, 0);

    // 3. Intentional cleanup of own stale saved/vote state succeeds without leaking counts
    const unsaveHidden = await h.request({
      method: "DELETE",
      path: `/api/v1/me/saved-posts/${workPostId}`,
      token: userB.accessToken,
    });
    assert.equal(unsaveHidden.status, 200);
    const unvoteHidden = await h.request({
      method: "DELETE",
      path: `/api/v1/posts/${chapterPostId}/vote`,
      token: userB.accessToken,
    });
    assert.equal(unvoteHidden.status, 200);
    assert.equal(unvoteHidden.body.data.likes, 0);
    assert.equal(unvoteHidden.body.data.currentVote, 0);

    const remainingSaved = await h.db.savedPost.count({
      where: { userId: userB.userId, postId: workPostId },
    });
    const remainingVote = await h.db.postVote.count({
      where: { userId: userB.userId, postId: chapterPostId },
    });
    assert.equal(remainingSaved, 0);
    assert.equal(remainingVote, 0);

    // 4. User block hides userA's story comments from userB (direct & list)
    const blockPostRes = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubBlockWork.workId },
        title: "Block post",
        body: "Blocked test",
      },
    });
    assert.equal(blockPostRes.status, 201);
    const blockPostId = blockPostRes.body.data.id as string;

    await h.db.userBlock.create({
      data: { blockerId: userB.userId, blockedId: userA.userId },
    });
    assert.equal(
      (
        await h.request({
          method: "GET",
          path: `/api/v1/posts/${blockPostId}`,
          token: userB.accessToken,
        })
      ).status,
      404,
    );
    const blockedList = await h.request({
      method: "GET",
      path: `/api/v1/posts?authorId=${userA.userId}`,
      token: userB.accessToken,
    });
    assert.equal(blockedList.status, 200);
    assert.equal(blockedList.body.data.length, 0);
  } finally {
    await h.close();
    await pubBlockWork.h.close();
    await pubChapterWork.h.close();
    await pubWork.h.close();
  }
});

test("community owner PATCH /posts/:postId and DELETE /posts/:postId enforce auth, ownership, validation, visibility, and soft delete", async () => {
  const pubWork = await createPublishedFixture();
  const h = await createW3Harness();
  try {
    const owner = await h.registerUser("member");
    const other = await h.registerUser("member");

    // Create a comment + a reply + save it to verify soft-delete cascades visibility
    const created = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: owner.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "Original Title",
        body: "Original body",
      },
    });
    assert.equal(created.status, 201);
    const postId = created.body.data.id as string;

    const reply = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: other.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "",
        body: "Reply on comment",
        parentId: postId,
      },
    });
    assert.equal(reply.status, 201);
    const replyId = reply.body.data.id as string;

    assert.equal(
      (
        await h.request({
          method: "PUT",
          path: `/api/v1/me/saved-posts/${postId}`,
          token: other.accessToken,
        })
      ).status,
      200,
    );

    // 1. Unauthenticated and fake bearer denied (401)
    for (const tok of [undefined, "user-victim", "admin-token"]) {
      assert.equal(
        (
          await h.request({
            method: "PATCH",
            path: `/api/v1/posts/${postId}`,
            token: tok,
            body: { title: "No auth", body: "No auth" },
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await h.request({
            method: "DELETE",
            path: `/api/v1/posts/${postId}`,
            token: tok,
          })
        ).status,
        401,
      );
    }

    // 2. Non-owner denied (403)
    assert.equal(
      (
        await h.request({
          method: "PATCH",
          path: `/api/v1/posts/${postId}`,
          token: other.accessToken,
          body: { title: "Hijack", body: "Hijack" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/posts/${postId}`,
          token: other.accessToken,
        })
      ).status,
      403,
    );

    // 3. Invalid bodies rejected (400)
    for (const badBody of [
      {},
      { body: "   " },
      { title: "x".repeat(201) },
      { body: "ok", kind: "review" },
      { body: "ok", expectedVersion: 1 },
      { attachmentId: "not-a-uuid" },
    ]) {
      assert.equal(
        (
          await h.request({
            method: "PATCH",
            path: `/api/v1/posts/${postId}`,
            token: owner.accessToken,
            body: badBody,
          })
        ).status,
        400,
        JSON.stringify(badBody),
      );
    }

    // 4. Owner PATCH succeeds (200) and returns updated Post
    const updated = await h.request({
      method: "PATCH",
      path: `/api/v1/posts/${postId}`,
      token: owner.accessToken,
      body: { title: "Edited Title", body: "Edited body" },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.title, "Edited Title");
    assert.equal(updated.body.data.body, "Edited body");

    // 5. Locked account cannot edit/delete even with valid token
    await h.db.user.update({
      where: { id: owner.userId },
      data: { status: "locked" },
    });
    assert.equal(
      (
        await h.request({
          method: "PATCH",
          path: `/api/v1/posts/${postId}`,
          token: owner.accessToken,
          body: { body: "Locked user" },
        })
      ).status,
      401,
    );
    await h.db.user.update({
      where: { id: owner.userId },
      data: { status: "active" },
    });

    // 6. Hidden work target rejects owner PATCH and DELETE (404)
    const hiddenWork = await createPublishedFixture();
    try {
      const workPost = await h.request({
        method: "POST",
        path: "/api/v1/posts",
        token: owner.accessToken,
        body: {
          kind: "comment",
          target: { type: "work", id: hiddenWork.workId },
          title: "Work Comment",
          body: "Visible while public",
        },
      });
      assert.equal(workPost.status, 201);
      const workPostId = workPost.body.data.id as string;

      await h.db.work.update({
        where: { id: hiddenWork.workId },
        data: { visibility: "private" },
      });
      assert.equal(
        (
          await h.request({
            method: "PATCH",
            path: `/api/v1/posts/${workPostId}`,
            token: owner.accessToken,
            body: { body: "After hide" },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await h.request({
            method: "DELETE",
            path: `/api/v1/posts/${workPostId}`,
            token: owner.accessToken,
          })
        ).status,
        404,
      );
    } finally {
      await hiddenWork.h.close();
    }

    // 7. Owner soft-DELETE succeeds (200, data: null); post + replies hidden & further PATCH/DELETE return 404
    const deleted = await h.request({
      method: "DELETE",
      path: `/api/v1/posts/${postId}`,
      token: owner.accessToken,
    });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal(deleted.body.data, null);

    assert.equal(
      (await h.request({ method: "GET", path: `/api/v1/posts/${postId}` }))
        .status,
      404,
    );
    assert.equal(
      (await h.request({ method: "GET", path: `/api/v1/posts/${replyId}` }))
        .status,
      404,
    );
    assert.equal(
      (
        await h.request({
          method: "PATCH",
          path: `/api/v1/posts/${postId}`,
          token: owner.accessToken,
          body: { body: "After delete" },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/posts/${postId}`,
          token: owner.accessToken,
        })
      ).status,
      404,
    );

    const listAfter = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=work&targetId=${pubWork.workId}`,
    });
    assert.equal(listAfter.status, 200);
    assert.equal(listAfter.body.data.length, 0);

    const savedAfter = await h.request({
      method: "GET",
      path: "/api/v1/me/saved-posts",
      token: other.accessToken,
    });
    assert.equal(savedAfter.status, 200);
    assert.equal(savedAfter.body.data.length, 0);
  } finally {
    await h.close();
    await pubWork.h.close();
  }
});

test("community post attachments fail closed on non-null attachmentId and permit null or omitted", async () => {
  const pubWork = await createPublishedFixture();
  const h = await createW3Harness();
  try {
    const userA = await h.registerUser("member");
    const userB = await h.registerUser("member");

    const coverAssetA = await createTestCoverAsset(h.db, {
      ownerId: userA.userId,
      state: "ready",
    });
    const foreignCoverB = await createTestCoverAsset(h.db, {
      ownerId: userB.userId,
      state: "ready",
    });

    // 1. Negative tests on creation: any non-null attachmentId fails closed with 400
    for (const badAttachment of [
      randomUUID(),
      coverAssetA,
      foreignCoverB,
    ]) {
      const badCreate = await h.request({
        method: "POST",
        path: "/api/v1/posts",
        token: userA.accessToken,
        body: {
          kind: "comment",
          target: { type: "work", id: pubWork.workId },
          title: "Attachment Test",
          body: "Non-null attachment must fail closed",
          attachmentId: badAttachment,
        },
      });
      assert.equal(badCreate.status, 400, `Expected 400 for ${badAttachment}`);
    }

    // 2. Successful creation with attachmentId omitted or null
    const createdOmitted = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "Omitted Attachment",
        body: "Permitted post",
      },
    });
    assert.equal(createdOmitted.status, 201);
    const postId = createdOmitted.body.data.id as string;
    assert.equal(createdOmitted.body.data.attachmentUrl, null);

    const createdNull = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: userA.accessToken,
      body: {
        kind: "comment",
        target: { type: "work", id: pubWork.workId },
        title: "Null Attachment",
        body: "Permitted post with explicit null",
        attachmentId: null,
      },
    });
    assert.equal(createdNull.status, 201);
    assert.equal(createdNull.body.data.attachmentUrl, null);

    // Direct GET confirms attachmentUrl is null
    const getRes = await h.request({
      method: "GET",
      path: `/api/v1/posts/${postId}`,
    });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.attachmentUrl, null);

    // 3. Negative tests on PATCH: non-null attachmentId fails closed with 400
    for (const badAttachment of [
      randomUUID(),
      coverAssetA,
      foreignCoverB,
    ]) {
      const patchBad = await h.request({
        method: "PATCH",
        path: `/api/v1/posts/${postId}`,
        token: userA.accessToken,
        body: { attachmentId: badAttachment },
      });
      assert.equal(patchBad.status, 400, `Expected 400 on patch for ${badAttachment}`);
    }

    // 4. Successful PATCH with attachmentId: null succeeds and returns attachmentUrl: null
    const patchNull = await h.request({
      method: "PATCH",
      path: `/api/v1/posts/${postId}`,
      token: userA.accessToken,
      body: { attachmentId: null },
    });
    assert.equal(patchNull.status, 200);
    assert.equal(patchNull.body.data.attachmentUrl, null);

    const getAfterPatch = await h.request({
      method: "GET",
      path: `/api/v1/posts/${postId}`,
    });
    assert.equal(getAfterPatch.status, 200);
    assert.equal(getAfterPatch.body.data.attachmentUrl, null);
  } finally {
    await h.close();
    await pubWork.h.close();
  }
});
