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
import {
  ADMIN_WORK_ACCESS,
  type AdminWorkAccess,
} from "../../shared/contracts/author-access";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { isUUID } from "../../shared/validation/uuid";

const reviewStatuses = ["new", "in_progress", "dismissed", "resolved"] as const;
type ReviewStatus = (typeof reviewStatuses)[number];

const sanitize = (s: string) => s.replace(/<[^>]*>/g, "").trim();

const contactInputSchema = z
  .object({
    name: z.string().max(100).transform(sanitize).optional(),
    email: z
      .union([
        z.literal(""),
        z
          .string()
          .trim()
          .toLowerCase()
          .email()
          .max(254),
      ])
      .optional(),
    subject: z.string().max(200).transform(sanitize).optional(),
    message: z
      .string()
      .transform(sanitize)
      .refine((v) => v.length >= 1 && v.length <= 5000, {
        message: "message must be 1..5000 characters",
      }),
  })
  .strict();

const adminQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().max(100).optional(),
    status: z.enum(reviewStatuses).optional(),
  })
  .strict();

const contactReviewSchema = z
  .object({
    status: z.enum(reviewStatuses),
    note: z.string().max(4000),
    expectedVersion: z.number().int().min(1).max(2147483646),
  })
  .strict();

const feedbackReviewSchema = z
  .object({
    status: z.enum(reviewStatuses),
    note: z.string().max(4000),
    expectedVersion: z.number().int().min(0).max(2147483646),
  })
  .strict();

function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown, msg: string): T {
  const res = schema.safeParse(input);
  if (!res.success) throw new ApiFailure(400, "VALIDATION_400", msg);
  return res.data;
}

function formatContact(r: {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: string;
  note: string;
  version: number;
  createdAt: Date;
}) {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    subject: r.subject,
    message: r.message,
    status: r.status as ReviewStatus,
    note: r.note,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
  };
}

function emptyStats(): Record<ReviewStatus, number> {
  return { new: 0, in_progress: 0, dismissed: 0, resolved: 0 };
}

@Injectable()
export class SupportService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(ADMIN_WORK_ACCESS) private readonly admin: AdminWorkAccess,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async submitContact(body: unknown, p?: Principal) {
    const input = parseOrThrow(
      contactInputSchema,
      body,
      "Invalid contact message.",
    );
    return this.db.transaction(async (tx) => {
      if (p) {
        await lockReaderUsers(tx, [p.userId]);
        await this.identity.assertSession(tx, p);
      }
      const now = this.clock.now();
      const windowStart = new Date(now.getTime() - 15 * 60 * 1000);
      const email = input.email ?? "";
      if (email) {
        const recent = await tx.contactMessage.count({
          where: { email, createdAt: { gte: windowStart } },
        });
        if (recent >= 3) {
          throw new ApiFailure(
            429,
            "RATE_LIMIT_429",
            "Too many contact messages submitted within 15 minutes.",
            { retryAfterSeconds: 900 },
          );
        }
      } else if (p) {
        const recent = await tx.contactMessage.count({
          where: { userId: p.userId, createdAt: { gte: windowStart } },
        });
        if (recent >= 3) {
          throw new ApiFailure(
            429,
            "RATE_LIMIT_429",
            "Too many contact messages submitted within 15 minutes.",
            { retryAfterSeconds: 900 },
          );
        }
      }

      const id = randomUUID();
      const created = await tx.contactMessage.create({
        data: {
          id,
          userId: p?.userId ?? null,
          name: input.name ?? "",
          email,
          subject: input.subject ?? "",
          message: input.message,
          status: "new",
          note: "",
          version: 1,
          createdAt: now,
          updatedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p?.userId ?? null,
          action: "contact.submitted",
          resourceType: "contact_message",
          resourceId: id,
          metadata: { email },
          createdAt: now,
        },
      });
      return { id: created.id, createdAt: created.createdAt.toISOString() };
    });
  }

  async listAdminContacts(p: Principal, rawQuery: unknown) {
    const q = parseOrThrow(adminQuerySchema, rawQuery, "Invalid query.");
    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      const search = q.q?.trim();
      const where: Prisma.ContactMessageWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { email: { contains: search, mode: "insensitive" } },
                { subject: { contains: search, mode: "insensitive" } },
                { message: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [rows, total, grouped] = await Promise.all([
        tx.contactMessage.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: q.limit,
          skip: (q.page - 1) * q.limit,
        }),
        tx.contactMessage.count({ where }),
        tx.contactMessage.groupBy({
          by: ["status"],
          _count: { _all: true },
        }),
      ]);
      const stats = emptyStats();
      for (const g of grouped) {
        if (g.status in stats) stats[g.status as ReviewStatus] = g._count._all;
      }
      return new ApiResult(rows.map(formatContact), {
        page: q.page,
        limit: q.limit,
        total,
        hasNext: q.page * q.limit < total,
        stats,
      });
    });
  }

  async updateContactMessage(p: Principal, rawId: string, body: unknown) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid message ID.");
    }
    const input = parseOrThrow(
      contactReviewSchema,
      body,
      "Invalid contact review.",
    );
    const id = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      const [locked] = await tx.$queryRaw<{ id: string; version: number }[]>`
        SELECT id, version FROM contact_messages WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked) {
        throw new ApiFailure(404, "CONTACT_404", "Contact message not found.");
      }
      if (locked.version !== input.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "Contact message was modified by another administrator.",
        );
      }
      const now = this.clock.now();
      const updated = await tx.contactMessage.update({
        where: { id },
        data: {
          status: input.status,
          note: input.note,
          version: locked.version + 1,
          respondedByAdminId: p.userId,
          updatedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p.userId,
          action: "contact.reviewed",
          resourceType: "contact_message",
          resourceId: id,
          metadata: { status: input.status, version: updated.version },
          createdAt: now,
        },
      });
      return formatContact(updated);
    });
  }

  private async fetchFeedbackRow(tx: DbTx, postId: string) {
    const [row] = await tx.$queryRaw<any[]>`
      SELECT p.id, p.author_id, p.kind, p.target_type, p.target_id, p.title, p.body, p.rating, p.parent_id,
        p.upvotes_count, p.downvotes_count, p.created_at, p.updated_at,
        (SELECT COUNT(*) FROM posts r WHERE r.parent_id = p.id AND r.deleted_at IS NULL AND r.status = 'active') AS reply_count,
        u.username AS author_username, u.display_name AS author_display_name, u.pen_name AS author_pen_name, u.bio AS author_bio,
        COALESCE(fr.status, 'new') AS review_status, COALESCE(fr.note, '') AS review_note, COALESCE(fr.version, 0) AS review_version
      FROM posts p
      JOIN users u ON u.id = p.author_id
      LEFT JOIN feedback_reviews fr ON fr.post_id = p.id
      WHERE p.id = ${postId}::uuid AND p.deleted_at IS NULL AND p.status = 'active' AND p.target_type = 'board' AND p.parent_id IS NULL
      LIMIT 1`;
    return row ?? null;
  }

  private formatFeedback(r: any) {
    return {
      post: {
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
        currentVote: 0,
        replyCount: Number(r.reply_count),
      },
      status: r.review_status as ReviewStatus,
      note: r.review_note as string,
      version: Number(r.review_version),
    };
  }

  async listAdminFeedback(p: Principal, rawQuery: unknown) {
    const q = parseOrThrow(adminQuerySchema, rawQuery, "Invalid query.");
    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      const pattern = q.q?.trim()
        ? "%" + q.q.trim().replace(/[\\%_]/g, "\\$&") + "%"
        : null;
      const baseWhere = Prisma.sql`p.deleted_at IS NULL AND p.status = 'active' AND p.target_type = 'board' AND p.parent_id IS NULL`;
      const filteredWhere = Prisma.sql`${baseWhere}
        ${q.status ? Prisma.sql`AND COALESCE(fr.status, 'new') = ${q.status}` : Prisma.empty}
        ${pattern ? Prisma.sql`AND (p.title ILIKE ${pattern} OR p.body ILIKE ${pattern} OR u.username ILIKE ${pattern})` : Prisma.empty}`;

      const rows = await tx.$queryRaw<any[]>(
        Prisma.sql`SELECT p.id, p.author_id, p.kind, p.target_type, p.target_id, p.title, p.body, p.rating, p.parent_id,
            p.upvotes_count, p.downvotes_count, p.created_at, p.updated_at,
            (SELECT COUNT(*) FROM posts r WHERE r.parent_id = p.id AND r.deleted_at IS NULL AND r.status = 'active') AS reply_count,
            u.username AS author_username, u.display_name AS author_display_name, u.pen_name AS author_pen_name, u.bio AS author_bio,
            COALESCE(fr.status, 'new') AS review_status, COALESCE(fr.note, '') AS review_note, COALESCE(fr.version, 0) AS review_version
          FROM posts p
          JOIN users u ON u.id = p.author_id
          LEFT JOIN feedback_reviews fr ON fr.post_id = p.id
          WHERE ${filteredWhere}
          ORDER BY p.created_at DESC, p.id
          LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
      );
      const [countRow] = await tx.$queryRaw<{ total: bigint }[]>(
        Prisma.sql`SELECT COUNT(*) AS total FROM posts p JOIN users u ON u.id = p.author_id LEFT JOIN feedback_reviews fr ON fr.post_id = p.id WHERE ${filteredWhere}`,
      );
      const grouped = await tx.$queryRaw<{ status: string; cnt: bigint }[]>(
        Prisma.sql`SELECT COALESCE(fr.status, 'new') AS status, COUNT(*) AS cnt FROM posts p LEFT JOIN feedback_reviews fr ON fr.post_id = p.id WHERE ${baseWhere} GROUP BY COALESCE(fr.status, 'new')`,
      );
      const stats = emptyStats();
      for (const g of grouped) {
        if (g.status in stats) stats[g.status as ReviewStatus] = Number(g.cnt);
      }
      const total = Number(countRow.total);
      return new ApiResult(
        rows.map((r) => this.formatFeedback(r)),
        {
          page: q.page,
          limit: q.limit,
          total,
          hasNext: q.page * q.limit < total,
          stats,
        },
      );
    });
  }

  async updateFeedback(p: Principal, rawPostId: string, body: unknown) {
    if (!isUUID(rawPostId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid post ID.");
    }
    const input = parseOrThrow(
      feedbackReviewSchema,
      body,
      "Invalid feedback review.",
    );
    const postId = rawPostId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      const [post] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM posts
        WHERE id = ${postId}::uuid AND deleted_at IS NULL AND status = 'active' AND target_type = 'board' AND parent_id IS NULL
        FOR UPDATE`;
      if (!post) {
        throw new ApiFailure(404, "FEEDBACK_404", "Feedback post not found.");
      }
      const [review] = await tx.$queryRaw<{ version: number }[]>`
        SELECT version FROM feedback_reviews WHERE post_id = ${postId}::uuid FOR UPDATE`;
      const currentVersion = review?.version ?? 0;
      if (currentVersion !== input.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "Feedback review was modified by another administrator.",
        );
      }
      const now = this.clock.now();
      const nextVersion = currentVersion + 1;
      await tx.feedbackReview.upsert({
        where: { postId },
        create: {
          postId,
          status: input.status,
          note: input.note,
          version: nextVersion,
          updatedBy: p.userId,
          createdAt: now,
          updatedAt: now,
        },
        update: {
          status: input.status,
          note: input.note,
          version: nextVersion,
          updatedBy: p.userId,
          updatedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p.userId,
          action: "feedback.reviewed",
          resourceType: "post",
          resourceId: postId,
          metadata: { status: input.status, version: nextVersion },
          createdAt: now,
        },
      });
      const updated = await this.fetchFeedbackRow(tx, postId);
      return this.formatFeedback(updated);
    });
  }
}
