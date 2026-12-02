import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DatabaseService, type DbTx } from "../../core/database/database.service";
import {
  IDENTITY_READER,
  type IdentityReader,
  type Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { publicEligibility } from "../../shared/policies/public-work";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { isUUID } from "../../shared/validation/uuid";
import { postVisibilityWhere, replyCountSql } from "./post-visibility";

const targetTypes = ["work", "chapter"] as const;
const postKinds = ["comment", "review"] as const;

const queryPostsSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().max(100).optional(),
    kind: z.enum(postKinds).optional(),
    targetType: z.enum(targetTypes).optional(),
    targetId: z.string().uuid().transform((v) => v.toLowerCase()).optional(),
    authorId: z.string().uuid().transform((v) => v.toLowerCase()).optional(),
    parentId: z.string().uuid().transform((v) => v.toLowerCase()).optional(),
    scope: z
      .string()
      .regex(/^(work|chapter):[0-9a-f-]{36}$/i)
      .optional(),
    sort: z.enum(["new", "top", "old"]).default("new"),
    order: z.enum(["asc", "desc"]).optional(),
  })
  .strict()
  .refine(
    (q) => (q.targetType !== undefined) === (q.targetId !== undefined),
    { message: "Both targetType and targetId must be provided together" },
  );

const createPostSchema = z
  .object({
    kind: z.enum(postKinds),
    target: z
      .object({
        type: z.enum(targetTypes),
        id: z.string().uuid().transform((v) => v.toLowerCase()),
      })
      .strict(),
    title: z.string().max(200),
    body: z.string().trim().min(1).max(10000),
    rating: z.number().int().min(1).max(10).nullable().optional(),
    parentId: z
      .string()
      .uuid()
      .transform((v) => v.toLowerCase())
      .nullable()
      .optional(),
    attachmentId: z
      .string()
      .uuid()
      .transform((v) => v.toLowerCase())
      .nullable()
      .optional(),
  })
  .strict();

const voteSchema = z
  .object({ value: z.union([z.literal(-1), z.literal(1)]) })
  .strict();

const patchPostSchema = z
  .object({
    title: z.string().max(200).optional(),
    body: z.string().trim().min(1).max(10000).optional(),
    attachmentId: z
      .string()
      .uuid()
      .transform((v) => v.toLowerCase())
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.title !== undefined ||
      v.body !== undefined ||
      v.attachmentId !== undefined,
    { message: "At least one editable field is required" },
  );

const savedQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

type PostRow = {
  id: string;
  author_id: string;
  kind: "comment" | "review";
  target_type: "work" | "chapter";
  target_id: string;
  title: string;
  body: string;
  rating: number | null;
  parent_id: string | null;
  upvotes_count: number;
  downvotes_count: number;
  created_at: Date;
  updated_at: Date;
  current_vote: number;
  reply_count: bigint | number;
  author_username: string;
  author_display_name: string;
  author_pen_name: string | null;
  author_bio: string;
};

function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown, msg: string): T {
  const res = schema.safeParse(input);
  if (!res.success) throw new ApiFailure(400, "VALIDATION_400", msg);
  return res.data;
}

@Injectable()
export class CommunityService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private formatPost(r: PostRow) {
    return {
      id: r.id,
      kind: r.kind,
      target: { type: r.target_type, id: r.target_id },
      author: {
        id: r.author_id,
        username: r.author_username,
        displayName: r.author_display_name,
        penName: r.author_pen_name,
        bio: r.author_bio,
        avatarUrl: null,
        bannerUrl: null,
        canAuthor: false,
      },
      title: r.title,
      body: r.body,
      rating: r.rating,
      parentId: r.parent_id,
      attachmentUrl: null,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
      likes: r.upvotes_count,
      dislikes: r.downvotes_count,
      currentVote: r.current_vote,
      replyCount: Number(r.reply_count),
    };
  }

  private async fetchVisiblePost(tx: DbTx, postId: string, viewerId?: string) {
    const [row] = await tx.$queryRaw<PostRow[]>(
      Prisma.sql`SELECT p.id, p.author_id, p.kind, p.target_type, p.target_id, p.title, p.body, p.rating, p.parent_id,
          p.upvotes_count, p.downvotes_count, p.created_at, p.updated_at,
          ${viewerId ? Prisma.sql`COALESCE((SELECT pv.value FROM post_votes pv WHERE pv.post_id = p.id AND pv.user_id = ${viewerId}::uuid), 0)` : Prisma.sql`0`} AS current_vote,
          ${replyCountSql(viewerId)} AS reply_count,
          u.username AS author_username, u.display_name AS author_display_name, u.pen_name AS author_pen_name, u.bio AS author_bio
        FROM posts p
        JOIN users u ON u.id = p.author_id
        WHERE p.id = ${postId}::uuid AND ${postVisibilityWhere(viewerId)}
        LIMIT 1`,
    );
    return row ?? null;
  }

  private async assertTargetAccessible(
    tx: DbTx,
    targetType: (typeof targetTypes)[number],
    targetId: string,
  ) {
    if (!isUUID(targetId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid target identifier.");
    }
    const id = targetId.toLowerCase();
    if (targetType === "work") {
      const [w] = await tx.$queryRaw<{ id: string }[]>`
        SELECT w.id FROM works w WHERE w.id = ${id}::uuid AND ${publicEligibility("w")}`;
      if (!w) throw new ApiFailure(404, "WORK_404", "Story not found.");
    } else if (targetType === "chapter") {
      const [c] = await tx.$queryRaw<{ id: string }[]>`
        SELECT c.id FROM chapters c
        JOIN works w ON w.id = c.work_id
        JOIN chapter_revisions cr ON cr.id = c.published_revision_id
        WHERE c.id = ${id}::uuid
          AND c.published_at IS NOT NULL
          AND c.published_revision_id IS NOT NULL
          AND cr.content->>'kind' = CASE WHEN w.medium = 'novel' THEN 'text' ELSE 'pages' END
          AND ${publicEligibility("w")}`;
      if (!c) throw new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
    }
    return id;
  }

  async listPosts(rawQuery: unknown, p?: Principal) {
    const q = parseOrThrow(queryPostsSchema, rawQuery, "Invalid post query.");
    return this.db.client.$transaction(
      async (tx) => {
        if (p) await this.identity.assertSession(tx, p);
        const viewerId = p?.userId;
        const pattern = q.q?.trim()
          ? "%" + q.q.trim().replace(/[\\%_]/g, "\\$&") + "%"
          : null;

        let targetType = q.targetType;
        let targetId = q.targetId;
        if (!targetType && q.scope && q.scope.includes(":")) {
          const [t, ...rest] = q.scope.split(":");
          if ((targetTypes as readonly string[]).includes(t)) {
            targetType = t as (typeof targetTypes)[number];
            targetId = rest.join(":");
          }
        }

        const where = Prisma.sql`${postVisibilityWhere(viewerId)}
          ${q.kind ? Prisma.sql`AND p.kind = ${q.kind}` : Prisma.empty}
          ${targetType ? Prisma.sql`AND p.target_type = ${targetType}` : Prisma.empty}
          ${targetId ? Prisma.sql`AND p.target_id = ${targetId.toLowerCase()}` : Prisma.empty}
          ${!targetType && q.scope ? Prisma.sql`AND p.scope = ${q.scope}` : Prisma.empty}
          ${q.authorId ? Prisma.sql`AND p.author_id = ${q.authorId}::uuid` : Prisma.empty}
          ${q.parentId ? Prisma.sql`AND p.parent_id = ${q.parentId}::uuid` : Prisma.sql`AND p.parent_id IS NULL`}
          ${pattern ? Prisma.sql`AND (p.title ILIKE ${pattern} OR p.body ILIKE ${pattern})` : Prisma.empty}`;

        const orderSql =
          q.sort === "top"
            ? Prisma.sql`p.score DESC, p.created_at DESC, p.id`
            : q.sort === "old" || q.order === "asc"
              ? Prisma.sql`p.created_at ASC, p.id`
              : Prisma.sql`p.created_at DESC, p.id`;

        const rows = await tx.$queryRaw<PostRow[]>(
          Prisma.sql`SELECT p.id, p.author_id, p.kind, p.target_type, p.target_id, p.title, p.body, p.rating, p.parent_id,
              p.upvotes_count, p.downvotes_count, p.created_at, p.updated_at,
              ${viewerId ? Prisma.sql`COALESCE((SELECT pv.value FROM post_votes pv WHERE pv.post_id = p.id AND pv.user_id = ${viewerId}::uuid), 0)` : Prisma.sql`0`} AS current_vote,
              ${replyCountSql(viewerId)} AS reply_count,
              u.username AS author_username, u.display_name AS author_display_name, u.pen_name AS author_pen_name, u.bio AS author_bio
            FROM posts p
            JOIN users u ON u.id = p.author_id
            WHERE ${where}
            ORDER BY ${orderSql}
            LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        );
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`SELECT COUNT(*) AS total FROM posts p JOIN users u ON u.id = p.author_id WHERE ${where}`,
        );
        const total = Number(countRow.total);
        return new ApiResult(rows.map((r) => this.formatPost(r)), {
          page: q.page,
          limit: q.limit,
          total,
          hasNext: q.page * q.limit < total,
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async getPost(rawId: string, p?: Principal) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid post ID.");
    }
    const postId = rawId.toLowerCase();
    return this.db.client.$transaction(
      async (tx) => {
        if (p) await this.identity.assertSession(tx, p);
        const row = await this.fetchVisiblePost(tx, postId, p?.userId);
        if (!row) throw new ApiFailure(404, "POST_404", "Post not found.");
        return this.formatPost(row);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  private assertAttachmentSupported(
    attachmentId: string | null | undefined,
  ): null {
    if (attachmentId !== undefined && attachmentId !== null) {
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Post attachments are not supported; attachmentId must be null or omitted.",
      );
    }
    return null;
  }

  async createPost(p: Principal, body: unknown) {
    const input = parseOrThrow(createPostSchema, body, "Invalid post payload.");
    if (input.kind === "review") {
      if (input.rating == null) {
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Rating (1..10) is required for reviews.",
        );
      }
      if (input.target.type !== "work") {
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Reviews can only target stories (work).",
        );
      }
      if (input.parentId != null) {
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Reviews cannot be replies.",
        );
      }
    }
    if (input.kind === "comment" && input.rating != null) {
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Comments cannot have a rating.",
      );
    }
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const targetId = await this.assertTargetAccessible(
        tx,
        input.target.type,
        input.target.id,
      );
      this.assertAttachmentSupported(input.attachmentId);
      let parentAuthorId: string | null = null;
      if (input.parentId) {
        const parent = await this.fetchVisiblePost(
          tx,
          input.parentId,
          p.userId,
        );
        if (!parent) {
          throw new ApiFailure(404, "POST_404", "Parent post not found.");
        }
        if (
          parent.target_type !== input.target.type ||
          parent.target_id !== targetId
        ) {
          throw new ApiFailure(
            400,
            "VALIDATION_400",
            "Parent post belongs to a different target.",
          );
        }
        if (parent.parent_id !== null) {
          throw new ApiFailure(
            400,
            "VALIDATION_400",
            "Nested replies to replies are not supported.",
          );
        }
        parentAuthorId = parent.author_id;
      }

      const id = randomUUID();
      const now = this.clock.now();
      await tx.post.create({
        data: {
          id,
          authorId: p.userId,
          kind: input.kind,
          targetType: input.target.type,
          targetId,
          scope: `${input.target.type}:${targetId}`,
          title: input.title,
          body: input.body,
          rating: input.kind === "review" ? (input.rating ?? null) : null,
          parentId: input.parentId ?? null,
          attachmentId: null,
          createdAt: now,
          updatedAt: now,
        },
      });

      if (parentAuthorId && parentAuthorId !== p.userId) {
        let href: string | null = null;
        if (input.target.type === "work") {
          const [w] = await tx.$queryRaw<{ slug: string; medium: string }[]>`
            SELECT w.slug, w.medium FROM works w WHERE w.id = ${targetId}::uuid AND ${publicEligibility("w")}
          `;
          if (w) {
            const prefix = w.medium === "comic" ? "/series" : "/novels";
            href = `${prefix}/${w.slug}`;
          }
        } else if (input.target.type === "chapter") {
          const [c] = await tx.$queryRaw<{ number: bigint; slug: string; medium: string }[]>`
            SELECT c.number, w.slug, w.medium
            FROM chapters c
            JOIN works w ON w.id = c.work_id
            WHERE c.id = ${targetId}::uuid AND ${publicEligibility("w")}
          `;
          if (c) {
            const prefix = c.medium === "comic" ? "/series" : "/novels";
            href = `${prefix}/${c.slug}/${c.number.toString()}`;
          }
        }

        if (href) {
          await tx.notification.create({
            data: {
              id: randomUUID(),
              userId: parentAuthorId,
              type: "reply",
              text: `New reply: ${input.body.slice(0, 120)}`,
              href,
              createdAt: now,
            },
          });
        }
      }

      const created = await this.fetchVisiblePost(tx, id, p.userId);
      return this.formatPost(created!);
    });
  }

  private async lockVisibleOwnedPost(
    tx: DbTx,
    p: Principal,
    rawId: string,
  ): Promise<string> {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid post ID.");
    }
    const postId = rawId.toLowerCase();
    await lockReaderUsers(tx, [p.userId]);
    await this.identity.assertSession(tx, p);
    const [post] = await tx.$queryRaw<{ id: string; author_id: string }[]>(
      Prisma.sql`SELECT p.id, p.author_id FROM posts p
        JOIN users u ON u.id = p.author_id
        WHERE p.id = ${postId}::uuid AND ${postVisibilityWhere(p.userId)}
        FOR UPDATE OF p`,
    );
    if (!post) throw new ApiFailure(404, "POST_404", "Post not found.");
    if (post.author_id !== p.userId) {
      throw new ApiFailure(
        403,
        "FORBIDDEN_403",
        "Only the post author can modify this post.",
      );
    }
    return postId;
  }

  async updatePost(p: Principal, rawId: string, body: unknown) {
    const input = parseOrThrow(
      patchPostSchema,
      body,
      "Invalid post update payload.",
    );
    return this.db.transaction(async (tx) => {
      const postId = await this.lockVisibleOwnedPost(tx, p, rawId);
      if (input.attachmentId !== undefined) {
        this.assertAttachmentSupported(input.attachmentId);
      }
      const now = this.clock.now();
      await tx.post.update({
        where: { id: postId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.attachmentId !== undefined ? { attachmentId: null } : {}),
          updatedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p.userId,
          action: "post.update",
          resourceType: "post",
          resourceId: postId,
          metadata: {},
          createdAt: now,
        },
      });
      const updated = await this.fetchVisiblePost(tx, postId, p.userId);
      return this.formatPost(updated!);
    });
  }

  async deletePost(p: Principal, rawId: string) {
    return this.db.transaction(async (tx) => {
      const postId = await this.lockVisibleOwnedPost(tx, p, rawId);
      const now = this.clock.now();
      await tx.post.update({
        where: { id: postId },
        data: { deletedAt: now },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p.userId,
          action: "post.delete",
          resourceType: "post",
          resourceId: postId,
          metadata: {},
          createdAt: now,
        },
      });
      return null;
    });
  }

  private async recalcVotes(tx: DbTx, postId: string) {
    const [counts] = await tx.$queryRaw<
      { up: bigint; down: bigint }[]
    >`SELECT COUNT(*) FILTER (WHERE value = 1) AS up, COUNT(*) FILTER (WHERE value = -1) AS down FROM post_votes WHERE post_id = ${postId}::uuid`;
    const up = Number(counts.up);
    const down = Number(counts.down);
    await tx.post.update({
      where: { id: postId },
      data: {
        upvotesCount: up,
        downvotesCount: down,
        score: up - down,
      },
    });
    return { up, down, score: up - down };
  }

  async votePost(p: Principal, rawId: string, body: unknown) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid post ID.");
    }
    const input = parseOrThrow(voteSchema, body, "Invalid vote payload.");
    const postId = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const [post] = await tx.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT p.id FROM posts p
          JOIN users u ON u.id = p.author_id
          WHERE p.id = ${postId}::uuid AND ${postVisibilityWhere(p.userId)}
          FOR UPDATE OF p`,
      );
      if (!post) throw new ApiFailure(404, "POST_404", "Post not found.");
      await tx.postVote.upsert({
        where: { userId_postId: { userId: p.userId, postId } },
        create: {
          userId: p.userId,
          postId,
          value: input.value,
          createdAt: this.clock.now(),
        },
        update: { value: input.value },
      });
      const counts = await this.recalcVotes(tx, postId);
      return {
        id: postId,
        likes: counts.up,
        dislikes: counts.down,
        score: counts.score,
        currentVote: input.value,
      };
    });
  }

  async removeVote(p: Principal, rawId: string) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid post ID.");
    }
    const postId = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const [visible] = await tx.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT p.id FROM posts p
          JOIN users u ON u.id = p.author_id
          WHERE p.id = ${postId}::uuid AND ${postVisibilityWhere(p.userId)}
          FOR UPDATE OF p`,
      );
      const deleted = await tx.postVote.deleteMany({
        where: { userId: p.userId, postId },
      });
      if (!visible) {
        if (deleted.count === 0) {
          throw new ApiFailure(404, "POST_404", "Post not found.");
        }
        const [exists] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM posts WHERE id = ${postId}::uuid FOR UPDATE`;
        if (exists) await this.recalcVotes(tx, postId);
        // Never leak vote counts of a now-hidden or deleted post
        return {
          id: postId,
          likes: 0,
          dislikes: 0,
          score: 0,
          currentVote: 0,
        };
      }
      const counts = await this.recalcVotes(tx, postId);
      return {
        id: postId,
        likes: counts.up,
        dislikes: counts.down,
        score: counts.score,
        currentVote: 0,
      };
    });
  }

  async listSavedPosts(p: Principal, rawQuery: unknown) {
    const q = parseOrThrow(savedQuerySchema, rawQuery, "Invalid query.");
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        const where = Prisma.sql`sp.user_id = ${p.userId}::uuid AND ${postVisibilityWhere(p.userId)}`;
        const rows = await tx.$queryRaw<PostRow[]>(
          Prisma.sql`SELECT p.id, p.author_id, p.kind, p.target_type, p.target_id, p.title, p.body, p.rating, p.parent_id,
              p.upvotes_count, p.downvotes_count, p.created_at, p.updated_at,
              COALESCE((SELECT pv.value FROM post_votes pv WHERE pv.post_id = p.id AND pv.user_id = ${p.userId}::uuid), 0) AS current_vote,
              ${replyCountSql(p.userId)} AS reply_count,
              u.username AS author_username, u.display_name AS author_display_name, u.pen_name AS author_pen_name, u.bio AS author_bio
            FROM saved_posts sp
            JOIN posts p ON p.id = sp.post_id
            JOIN users u ON u.id = p.author_id
            WHERE ${where}
            ORDER BY sp.created_at DESC, p.id
            LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        );
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`SELECT COUNT(*) AS total FROM saved_posts sp JOIN posts p ON p.id = sp.post_id JOIN users u ON u.id = p.author_id WHERE ${where}`,
        );
        const total = Number(countRow.total);
        return new ApiResult(rows.map((r) => this.formatPost(r)), {
          page: q.page,
          limit: q.limit,
          total,
          hasNext: q.page * q.limit < total,
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async savePost(p: Principal, rawId: string) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid post ID.");
    }
    const postId = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const visible = await this.fetchVisiblePost(tx, postId, p.userId);
      if (!visible) throw new ApiFailure(404, "POST_404", "Post not found.");
      await tx.$executeRaw`
        INSERT INTO saved_posts (user_id, post_id, created_at)
        VALUES (${p.userId}::uuid, ${postId}::uuid, ${this.clock.now()})
        ON CONFLICT (user_id, post_id) DO NOTHING
      `;
      return null;
    });
  }

  async unsavePost(p: Principal, rawId: string) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid post ID.");
    }
    const postId = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      await tx.savedPost.deleteMany({ where: { userId: p.userId, postId } });
      return null;
    });
  }
}
