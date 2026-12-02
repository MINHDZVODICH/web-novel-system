import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { DatabaseService, type DbTx } from "../../core/database/database.service";
import {
  IDENTITY_READER,
  type IdentityReader,
  type Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import {
  PUBLIC_METRICS_WRITE,
  type PublicMetricsWrite,
} from "../../shared/contracts/public-metrics";
import {
  PUBLIC_READER_ACCESS,
  type PublicReaderAccess,
} from "../../shared/contracts/reader-access";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { publicEligibility } from "../../shared/policies/public-work";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { LibraryRepository } from "./library.repository";
import { LibraryWorkLoader } from "./library-work.loader";

const bookmarkStatuses = [
  "planning",
  "reading",
  "rereading",
  "paused",
  "completed",
  "dropped",
] as const;

type BookmarkStatus = (typeof bookmarkStatuses)[number];

const statusSchema = z.enum(bookmarkStatuses);
const ratingSchema = z.number().min(1).max(10).multipleOf(0.1).nullable();

const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().max(100).optional(),
    status: statusSchema.optional(),
    medium: z.enum(["novel", "comic"]).optional(),
    sort: z.enum(["updated", "recent_read", "title", "rating"]).default("updated"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

const exportQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(100),
  })
  .strict();

const batchSchema = z
  .object({
    operations: z
      .array(
        z.discriminatedUnion("action", [
          z
            .object({
              workId: z.string().uuid().transform((v) => v.toLowerCase()),
              action: z.literal("upsert"),
              status: statusSchema,
              rating: ratingSchema,
            })
            .strict(),
          z
            .object({
              workId: z.string().uuid().transform((v) => v.toLowerCase()),
              action: z.literal("remove"),
            })
            .strict(),
        ]),
      )
      .min(1)
      .max(500),
  })
  .strict()
  .refine(
    (v) => new Set(v.operations.map((o) => o.workId)).size === v.operations.length,
    { message: "Duplicate workId in operations" },
  );

const importSchema = z
  .object({
    formatVersion: z.literal(1),
    conflictPolicy: z.enum(["skip", "replace"]),
    entries: z
      .array(
        z
          .object({
            medium: z.enum(["novel", "comic"]),
            slug: z.string().trim().min(1).max(160),
            status: statusSchema,
            rating: ratingSchema,
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();

function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown, msg: string): T {
  const res = schema.safeParse(input);
  if (!res.success) throw new ApiFailure(400, "VALIDATION_400", msg);
  return res.data;
}

@Injectable()
export class MeBookmarksService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(PUBLIC_READER_ACCESS) private readonly works: PublicReaderAccess,
    @Inject(PUBLIC_METRICS_WRITE) private readonly metrics: PublicMetricsWrite,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(LibraryWorkLoader) private readonly loader: LibraryWorkLoader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async computeStats(tx: DbTx, userId: string) {
    const rows = await tx.$queryRaw<
      { status: BookmarkStatus; cnt: bigint; rated_cnt: bigint; sum_tenths: bigint | null }[]
    >`SELECT u.status, COUNT(*) AS cnt, COUNT(u.rating_tenths) AS rated_cnt, SUM(u.rating_tenths) AS sum_tenths
      FROM user_work_states u
      JOIN works w ON w.id = u.work_id
      WHERE u.user_id = ${userId}::uuid AND u.bookmarked = true AND ${publicEligibility("w")}
      GROUP BY u.status`;

    const byStatus: Record<BookmarkStatus, number> = {
      planning: 0,
      reading: 0,
      rereading: 0,
      paused: 0,
      completed: 0,
      dropped: 0,
    };
    let total = 0;
    let rated = 0;
    let sumTenths = 0;
    for (const r of rows) {
      const c = Number(r.cnt);
      const rc = Number(r.rated_cnt);
      if (r.status in byStatus) byStatus[r.status] = c;
      total += c;
      rated += rc;
      sumTenths += Number(r.sum_tenths ?? 0);
    }
    const averageRating =
      rated > 0 ? Math.round((sumTenths / (rated * 10)) * 100) / 100 : null;
    return { total, rated, averageRating, byStatus };
  }

  async stats(p: Principal) {
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        return this.computeStats(tx, p.userId);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async list(p: Principal, rawQuery: unknown) {
    const q = parseOrThrow(listQuerySchema, rawQuery, "Invalid bookmark query.");
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        const pattern = q.q?.trim()
          ? "%" + q.q.trim().replace(/[\\%_]/g, "\\$&") + "%"
          : null;
        const where = Prisma.sql`u.user_id = ${p.userId}::uuid AND u.bookmarked = true AND ${publicEligibility("w")} ${q.status ? Prisma.sql`AND u.status = ${q.status}` : Prisma.empty} ${q.medium ? Prisma.sql`AND w.medium = ${q.medium}` : Prisma.empty} ${pattern ? Prisma.sql`AND w.title ILIKE ${pattern}` : Prisma.empty}`;
        const dir = q.order === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
        const orderBy: Record<typeof q.sort, Prisma.Sql> = {
          updated: Prisma.sql`u.updated_at ${dir}, u.work_id`,
          recent_read: Prisma.sql`COALESCE(rh.updated_at, u.updated_at) ${dir}, u.work_id`,
          title: Prisma.sql`lower(w.title) ${dir}, u.work_id`,
          rating: Prisma.sql`u.rating_tenths ${dir} NULLS LAST, u.updated_at DESC, u.work_id`,
        };
        const rows = await tx.$queryRaw<
          { work_id: string; status: BookmarkStatus; rating_tenths: number | null; updated_at: Date }[]
        >(
          Prisma.sql`SELECT u.work_id, u.status, u.rating_tenths, u.updated_at
            FROM user_work_states u
            JOIN works w ON w.id = u.work_id
            LEFT JOIN reading_history rh ON rh.user_id = u.user_id AND rh.work_id = u.work_id AND rh.deleted_at IS NULL
            WHERE ${where}
            ORDER BY ${orderBy[q.sort]}
            LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        );
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`SELECT COUNT(*) AS total FROM user_work_states u JOIN works w ON w.id = u.work_id WHERE ${where}`,
        );
        const total = Number(countRow.total);
        const stats = await this.computeStats(tx, p.userId);
        const works = await this.loader.loadPublicWorks(
          tx,
          rows.map((r) => r.work_id),
        );
        const items = rows.flatMap((r) => {
          const work = works.get(r.work_id);
          return work
            ? [
                {
                  work,
                  status: r.status,
                  rating: r.rating_tenths != null ? r.rating_tenths / 10 : null,
                  updatedAt: r.updated_at.toISOString(),
                },
              ]
            : [];
        });
        return new ApiResult(items, {
          page: q.page,
          limit: q.limit,
          total,
          hasNext: q.page * q.limit < total,
          stats,
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  private async applyStateChange(
    tx: DbTx,
    userId: string,
    workId: string,
    action: "upsert" | "remove",
    status: BookmarkStatus | null,
    rating: number | null,
    now: Date,
  ): Promise<boolean> {
    await this.repo.lock(tx, userId, workId);
    const old = await this.repo.get(tx, userId, workId);
    const nextBookmarked = action === "upsert";
    const nextStatus = action === "upsert" ? status : null;
    const nextRatingTenths =
      action === "upsert" && rating !== null ? Math.round(rating * 10) : null;

    if (
      nextBookmarked === (old?.bookmarked ?? false) &&
      nextStatus === (old?.status ?? null) &&
      nextRatingTenths === (old?.rating_tenths ?? null)
    ) {
      return false;
    }
    const nextVersion = (old?.version ?? 0) + 1;
    await this.repo.save(
      tx,
      userId,
      workId,
      {
        bookmarked: nextBookmarked,
        status: nextStatus,
        rating_tenths: nextRatingTenths,
        version: nextVersion,
      },
      now,
    );
    if (nextBookmarked !== (old?.bookmarked ?? false)) {
      await this.metrics.bookmarkDelta(tx, workId, nextBookmarked ? 1 : -1);
    }
    if (nextRatingTenths !== (old?.rating_tenths ?? null)) {
      await this.metrics.markRatingDirty(tx, workId, now);
    }
    return true;
  }

  async batch(p: Principal, body: unknown) {
    const input = parseOrThrow(batchSchema, body, "Invalid bookmark batch.");
    const sorted = [...input.operations].sort((a, b) =>
      a.workId.localeCompare(b.workId),
    );
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const now = this.clock.now();
      let updatedCount = 0;
      for (const op of sorted) {
        const publicWork = await this.works.lockPublic(tx, op.workId);
        if (op.action === "upsert" && !publicWork) {
          throw new ApiFailure(404, "WORK_404", "Story not found.");
        }
        if (!publicWork) {
          const existing = await this.repo.get(tx, p.userId, op.workId);
          if (!existing) continue;
        }
        const changed = await this.applyStateChange(
          tx,
          p.userId,
          op.workId,
          op.action,
          op.action === "upsert" ? op.status : null,
          op.action === "upsert" ? op.rating : null,
          now,
        );
        if (changed) updatedCount++;
      }
      return { updatedCount };
    });
  }

  async importBookmarks(p: Principal, body: unknown) {
    const input = parseOrThrow(importSchema, body, "Invalid bookmark import.");
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const now = this.clock.now();

      const resolved: {
        workId: string;
        status: BookmarkStatus;
        rating: number | null;
      }[] = [];
      let skipped = 0;
      const seenKeys = new Set<string>();

      for (const entry of input.entries) {
        const key = `${entry.medium}:${entry.slug}`;
        if (seenKeys.has(key)) {
          skipped++;
          continue;
        }
        seenKeys.add(key);
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          SELECT w.id FROM works w
          WHERE w.medium = ${entry.medium} AND w.slug = ${entry.slug} AND ${publicEligibility("w")}
          LIMIT 1
        `;
        if (!row) {
          skipped++;
          continue;
        }
        resolved.push({
          workId: row.id,
          status: entry.status,
          rating: entry.rating,
        });
      }

      resolved.sort((a, b) => a.workId.localeCompare(b.workId));
      let imported = 0;
      for (const item of resolved) {
        await this.works.lockPublic(tx, item.workId);
        await this.repo.lock(tx, p.userId, item.workId);
        const existing = await this.repo.get(tx, p.userId, item.workId);
        if (existing?.bookmarked && input.conflictPolicy === "skip") {
          skipped++;
          continue;
        }
        await this.applyStateChange(
          tx,
          p.userId,
          item.workId,
          "upsert",
          item.status,
          item.rating,
          now,
        );
        imported++;
      }
      return { imported, skipped };
    });
  }

  async exportBookmarks(p: Principal, rawQuery: unknown) {
    const q = parseOrThrow(exportQuerySchema, rawQuery, "Invalid export query.");
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        const rows = await tx.$queryRaw<
          {
            medium: "novel" | "comic";
            slug: string;
            status: BookmarkStatus;
            rating_tenths: number | null;
          }[]
        >`SELECT w.medium, w.slug, u.status, u.rating_tenths
          FROM user_work_states u
          JOIN works w ON w.id = u.work_id
          WHERE u.user_id = ${p.userId}::uuid AND u.bookmarked = true AND ${publicEligibility("w")}
          ORDER BY u.updated_at DESC, w.id
          LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>`
          SELECT COUNT(*) AS total
          FROM user_work_states u
          JOIN works w ON w.id = u.work_id
          WHERE u.user_id = ${p.userId}::uuid AND u.bookmarked = true AND ${publicEligibility("w")}`;
        const total = Number(countRow.total);
        return new ApiResult(
          {
            formatVersion: 1 as const,
            exportedAt: this.clock.now().toISOString(),
            entries: rows.map((r) => ({
              medium: r.medium,
              slug: r.slug,
              status: r.status,
              rating: r.rating_tenths != null ? r.rating_tenths / 10 : null,
            })),
          },
          {
            page: q.page,
            limit: q.limit,
            total,
            hasNext: q.page * q.limit < total,
          },
        );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
