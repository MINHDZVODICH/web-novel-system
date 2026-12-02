import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";

async function createTestUser(h: any, prefix = "reader") {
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
  assert.equal(reg.status, 201);
  const login = await h.request({
    method: "POST",
    path: "/api/v1/auth/login",
    body: { login: input.username, password: input.password },
  });
  assert.equal(login.status, 200);
  return {
    userId: login.body.data.user.id,
    token: login.body.data.accessToken,
    username: input.username,
  };
}

test("Finding 6 & Retention Policy: work deletion leaves polymorphic records intact in DB while APIs hide them safely; notification inbox honestly retains historical text and href", { timeout: 30000 }, async () => {
  const pub = await createPublishedFixture("novel");
  const h = pub.h;
  const authorToken = pub.session.accessToken;
  const authorUserId = pub.session.user.id;
  const workId = pub.workId;
  const chapterId = pub.chapter.id;

  try {
    const reader = await createTestUser(h, "retention_reader");

    // 1. Post on work
    const resWorkPost = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: authorToken,
      body: {
        kind: "comment",
        target: { type: "work", id: workId },
        title: "Work Level Comment",
        body: "Work comment body for retention verification.",
      },
    });
    assert.equal(resWorkPost.status, 201);
    const workPostId = resWorkPost.body.data.id;

    // 2. Post on chapter
    const resChapPost = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: authorToken,
      body: {
        kind: "comment",
        target: { type: "chapter", id: chapterId },
        title: "Chapter Level Comment",
        body: "Chapter comment body for retention verification.",
      },
    });
    assert.equal(resChapPost.status, 201);
    const chapPostId = resChapPost.body.data.id;

    // 3. Reader votes on work post
    const resVote = await h.request({
      method: "PUT",
      path: `/api/v1/posts/${workPostId}/vote`,
      token: reader.token,
      body: { value: 1 },
    });
    assert.equal(resVote.status, 200);

    // 4. Reader saves work post
    const resSave = await h.request({
      method: "PUT",
      path: `/api/v1/me/saved-posts/${workPostId}`,
      token: reader.token,
    });
    assert.equal(resSave.status, 200);

    // 5. Reader replies to work post (generates notification for author)
    const resReply = await h.request({
      method: "POST",
      path: "/api/v1/posts",
      token: reader.token,
      body: {
        kind: "comment",
        target: { type: "work", id: workId },
        parentId: workPostId,
        title: "Reader Reply",
        body: "Reply by reader to author comment.",
      },
    });
    assert.equal(resReply.status, 201);
    const replyPostId = resReply.body.data.id;

    // 6. Reader files content report on work post
    const resReport = await h.request({
      method: "POST",
      path: "/api/v1/reports",
      token: reader.token,
      body: {
        target: { type: "post", id: workPostId },
        reason: "Testing report retention across work deletion.",
      },
    });
    assert.equal(resReport.status, 201);
    const reportId = resReport.body.data.id;

    // Baseline counts BEFORE deletion
    const beforeCounts = {
      workPosts: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM posts WHERE target_type='work' AND target_id=${workId.toLowerCase()}`)[0].c,
      chapterPosts: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM posts WHERE target_type='chapter' AND target_id=${chapterId.toLowerCase()}`)[0].c,
      postVotes: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM post_votes WHERE post_id IN (${workPostId}::uuid, ${chapPostId}::uuid, ${replyPostId}::uuid)`)[0].c,
      savedPosts: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM saved_posts WHERE post_id IN (${workPostId}::uuid, ${chapPostId}::uuid, ${replyPostId}::uuid)`)[0].c,
      notifications: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM notifications WHERE user_id = ${authorUserId}::uuid AND type = 'reply'`)[0].c,
      reports: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM content_reports WHERE id=${reportId}::uuid`)[0].c,
    };
    assert.ok(beforeCounts.workPosts >= 2, "Must have work posts");
    assert.ok(beforeCounts.chapterPosts >= 1, "Must have chapter posts");
    assert.ok(beforeCounts.postVotes >= 1, "Must have votes");
    assert.ok(beforeCounts.savedPosts >= 1, "Must have saved posts");
    assert.ok(beforeCounts.notifications >= 1, "Must have notifications");
    assert.ok(beforeCounts.reports >= 1, "Must have reports");

    // Execute Work Deletion via author command API
    const wRow = await h.db.work.findUnique({ where: { id: workId } });
    const delRes = await pub.command("POST", "/works/deletions", {
      items: [{ workId, confirmationTitle: wRow?.title, expectedVersion: wRow?.version }],
    });
    assert.equal(delRes.status, 200, `Work deletion failed: ${JSON.stringify(delRes.body)}`);

    // Counts AFTER deletion in PostgreSQL
    const afterCounts = {
      workPosts: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM posts WHERE target_type='work' AND target_id=${workId.toLowerCase()}`)[0].c,
      chapterPosts: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM posts WHERE target_type='chapter' AND target_id=${chapterId.toLowerCase()}`)[0].c,
      postVotes: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM post_votes WHERE post_id IN (${workPostId}::uuid, ${chapPostId}::uuid, ${replyPostId}::uuid)`)[0].c,
      savedPosts: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM saved_posts WHERE post_id IN (${workPostId}::uuid, ${chapPostId}::uuid, ${replyPostId}::uuid)`)[0].c,
      notifications: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM notifications WHERE user_id = ${authorUserId}::uuid AND type = 'reply'`)[0].c,
      reports: (await h.db.$queryRaw<any[]>`SELECT count(*)::int as c FROM content_reports WHERE id=${reportId}::uuid`)[0].c,
    };

    // Prove current database state: rows are preserved (not cascaded or lost)
    assert.equal(afterCounts.workPosts, beforeCounts.workPosts, "Work posts remain in DB");
    assert.equal(afterCounts.chapterPosts, beforeCounts.chapterPosts, "Chapter posts remain in DB");
    assert.equal(afterCounts.postVotes, beforeCounts.postVotes, "Post votes remain in DB");
    assert.equal(afterCounts.savedPosts, beforeCounts.savedPosts, "Saved posts remain in DB");
    assert.equal(afterCounts.notifications, beforeCounts.notifications, "Notifications remain in DB");
    assert.equal(afterCounts.reports, beforeCounts.reports, "Reports remain in DB");

    // Verify API read/write behavior handles deleted work safely:
    // 1. GET /posts/:postId returns 404 (does not leak deleted work content)
    const getDeletedPost = await h.request({
      method: "GET",
      path: `/api/v1/posts/${workPostId}`,
      token: reader.token,
    });
    assert.equal(getDeletedPost.status, 404, "Deleted work post must return 404");

    // 2. GET /posts (list) does not include posts of deleted works
    const listPosts = await h.request({
      method: "GET",
      path: `/api/v1/posts?targetType=work&targetId=${workId}`,
      token: reader.token,
    });
    assert.equal(listPosts.status, 200);
    assert.equal(listPosts.body.data.length, 0, "List posts must return empty for deleted work");

    // 3. GET /me/saved-posts hides saved posts of deleted works
    const listSaved = await h.request({
      method: "GET",
      path: "/api/v1/me/saved-posts",
      token: reader.token,
    });
    assert.equal(listSaved.status, 200);
    const savedIds = listSaved.body.data.map((p: any) => p.id);
    assert.ok(!savedIds.includes(workPostId), "Saved posts must not expose post from deleted work");

    // 4. DELETE /posts/:postId/vote safely zeroes out
    const removeVoteRes = await h.request({
      method: "DELETE",
      path: `/api/v1/posts/${workPostId}/vote`,
      token: reader.token,
    });
    assert.equal(removeVoteRes.status, 200);
    assert.equal(removeVoteRes.body.data.likes, 0);

    // 5. Bounded Notification Behavior: Notifications in author's inbox remain readable (200 OK)
    // but honestly retain historical reply text snippet and target href. They do NOT disappear
    // automatically without a dedicated notification scrubbing/lifecycle policy.
    const notifs = await h.request({
      method: "GET",
      path: "/api/v1/me/notifications",
      token: authorToken,
    });
    assert.equal(notifs.status, 200);
    const replyNotif = notifs.body.data.find((n: any) => n.text.includes(resReply.body.data.body));
    assert.ok(replyNotif, "Notification for reader reply remains in author's inbox");
    assert.ok(replyNotif.text.includes("New reply:"), "Notification retains historic reply preview text");
    assert.equal(replyNotif.href, `/novels/${wRow!.slug}`, "Notification retains historic target href");

    // 6. Reports & Audit History: content reports and audit logs remain intact in PostgreSQL
    // for moderation accountability and compliance. They are NOT deleted absent coordinator decision.
    const reportsAfter = await h.db.contentReport.findMany({ where: { id: reportId } });
    assert.equal(reportsAfter.length, 1, "Content report must remain intact for audit/moderation");
  } finally {
    await h.close();
  }
});
