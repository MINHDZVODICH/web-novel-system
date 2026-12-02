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
import { ListsLoader, type ListRow } from "./lists.loader";

const pageQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(24),
  })
  .strict();

const publicListsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    q: z.string().max(100).optional(),
    ownerId: z.string().uuid().transform((v) => v.toLowerCase()).optional(),
    sort: z.enum(["popular", "hot", "latest", "updated", "saves"]).default("popular"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

const createListSchema = z
  .object({
    title: z.string().trim().min(1).max(150),
    description: z.string().max(2500),
    isPublic: z.boolean(),
  })
  .strict();

const patchListSchema = z
  .object({
    title: z.string().trim().min(1).max(150).optional(),
    description: z.string().max(2500).optional(),
    isPublic: z.boolean().optional(),
    expectedVersion: z.number().int().min(1).max(2147483646),
  })
  .strict();

const versionSchema = z
  .object({ expectedVersion: z.number().int().min(1).max(2147483646) })
  .strict();

const replaceItemsSchema = z
  .object({
    workIds: z
      .array(z.string().uuid().transform((v) => v.toLowerCase()))
      .min(0)
      .max(500),
    expectedVersion: z.number().int().min(1).max(2147483646),
  })
  .strict()
  .refine((v) => new Set(v.workIds).size === v.workIds.length, {
    message: "workIds must be unique",
  });

function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown, msg: string): T {
  const res = schema.safeParse(input);
  if (!res.success) throw new ApiFailure(400, "VALIDATION_400", msg);
  return res.data;
}

function slugify(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return base || "reading-list";
}

export const MAX_LIST_SLUG_ATTEMPTS = 5;

export function isListSlugConflict(err: unknown): boolean {
  if (
    !(err instanceof Prisma.PrismaClientKnownRequestError) ||
    err.code !== "P2002"
  ) {
    return false;
  }
  const meta = err.meta as
    | { target?: string[] | string; modelName?: string }
    | undefined;

  if (meta?.modelName && meta.modelName !== "ReadingList") {
    return false;
  }

  const target = meta?.target;
  if (Array.isArray(target)) {
    return target.some(
      (t) =>
        typeof t === "string" &&
        (t === "slug" || t === "lists_slug_key" || t.endsWith("_slug_key")),
    );
  }
  if (typeof target === "string") {
    return (
      target === "slug" ||
      target === "lists_slug_key" ||
      target.endsWith("_slug_key")
    );
  }
  if (typeof err.message === "string") {
    return (
      err.message.includes("lists_slug_key") ||
      (err.message.includes("`slug`") && err.message.includes("ReadingList"))
    );
  }
  return false;
}

const LIST_SELECT = Prisma.sql`
  l.id, l.owner_id, l.slug, l.title, l.description, l.is_public,
  l.save_count, l.version, l.created_at, l.updated_at,
  (SELECT COUNT(*) FROM list_items li JOIN works w ON w.id = li.work_id WHERE li.list_id = l.id AND ${publicEligibility("w")}) AS item_count,
  u.username AS owner_username, u.display_name AS owner_display_name, u.pen_name AS owner_pen_name, u.bio AS owner_bio
`;

@Injectable()
export class ListsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(ListsLoader) private readonly loader: ListsLoader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async fetchListRow(
    tx: DbTx,
    whereSql: Prisma.Sql,
  ): Promise<ListRow | null> {
    const [row] = await tx.$queryRaw<ListRow[]>(
      Prisma.sql`SELECT ${LIST_SELECT}
        FROM lists l
        JOIN users u ON u.id = l.owner_id
        WHERE ${whereSql}
        LIMIT 1`,
    );
    return row ?? null;
  }

  async listPublic(rawQuery: unknown) {
    const q = parseOrThrow(publicListsQuerySchema, rawQuery, "Invalid list query.");
    return this.db.client.$transaction(
      async (tx) => {
        const pattern = q.q?.trim()
          ? "%" + q.q.trim().replace(/[\\%_]/g, "\\$&") + "%"
          : null;
        const where = Prisma.sql`l.deleted_at IS NULL AND l.is_public = true AND u.status = 'active' AND u.identity_state = 'ready'
          ${q.ownerId ? Prisma.sql`AND l.owner_id = ${q.ownerId}::uuid` : Prisma.empty}
          ${pattern ? Prisma.sql`AND (l.title ILIKE ${pattern} OR l.description ILIKE ${pattern})` : Prisma.empty}`;
        const dir = q.order === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
        const orderBy =
          q.sort === "latest"
            ? Prisma.sql`l.created_at ${dir}, l.id`
            : q.sort === "updated"
              ? Prisma.sql`l.updated_at ${dir}, l.id`
              : Prisma.sql`l.save_count ${dir}, l.updated_at DESC, l.id`;
        const rows = await tx.$queryRaw<ListRow[]>(
          Prisma.sql`SELECT ${LIST_SELECT}
            FROM lists l
            JOIN users u ON u.id = l.owner_id
            WHERE ${where}
            ORDER BY ${orderBy}
            LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        );
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`SELECT COUNT(*) AS total FROM lists l JOIN users u ON u.id = l.owner_id WHERE ${where}`,
        );
        const total = Number(countRow.total);
        const statsMap = await this.loader.loadOwnerStats(
          tx,
          rows.map((r) => r.owner_id),
        );
        return new ApiResult(
          rows.map((r) => this.loader.formatList(r, statsMap)),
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

  async getBySlug(slug: string) {
    return this.db.client.$transaction(
      async (tx) => {
        const row = await this.fetchListRow(
          tx,
          Prisma.sql`l.slug = ${slug} AND l.deleted_at IS NULL AND l.is_public = true AND u.status = 'active' AND u.identity_state = 'ready'`,
        );
        if (!row) throw new ApiFailure(404, "LIST_404", "List not found.");
        const statsMap = await this.loader.loadOwnerStats(tx, [row.owner_id]);
        return this.loader.formatList(row, statsMap);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async listMine(p: Principal, rawQuery: unknown) {
    const q = parseOrThrow(pageQuerySchema, rawQuery, "Invalid list query.");
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        const where = Prisma.sql`l.owner_id = ${p.userId}::uuid AND l.deleted_at IS NULL`;
        const rows = await tx.$queryRaw<ListRow[]>(
          Prisma.sql`SELECT ${LIST_SELECT}
            FROM lists l
            JOIN users u ON u.id = l.owner_id
            WHERE ${where}
            ORDER BY l.updated_at DESC, l.id
            LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        );
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`SELECT COUNT(*) AS total FROM lists l WHERE ${where}`,
        );
        const total = Number(countRow.total);
        const statsMap = await this.loader.loadOwnerStats(tx, [p.userId]);
        return new ApiResult(
          rows.map((r) => this.loader.formatList(r, statsMap)),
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

  async create(p: Principal, body: unknown) {
    const input = parseOrThrow(createListSchema, body, "Invalid list payload.");
    for (let attempt = 0; attempt < MAX_LIST_SLUG_ATTEMPTS; attempt++) {
      try {
        return await this.db.transaction(async (tx) => {
          await lockReaderUsers(tx, [p.userId]);
          await this.identity.assertSession(tx, p);
          const id = randomUUID();
          const baseSlug = slugify(input.title);
          const collision = await tx.readingList.findUnique({
            where: { slug: baseSlug },
            select: { id: true },
          });
          const slug =
            collision || attempt > 0
              ? `${baseSlug}-${randomUUID().replace(/-/g, "").slice(0, 8)}`
              : baseSlug;
          const now = this.clock.now();
          await tx.readingList.create({
            data: {
              id,
              ownerId: p.userId,
              slug,
              title: input.title,
              description: input.description,
              isPublic: input.isPublic,
              createdAt: now,
              updatedAt: now,
            },
          });
          const row = await this.fetchListRow(tx, Prisma.sql`l.id = ${id}::uuid`);
          const statsMap = await this.loader.loadOwnerStats(tx, [p.userId]);
          return this.loader.formatList(row!, statsMap);
        });
      } catch (err: unknown) {
        if (isListSlugConflict(err)) {
          if (attempt < MAX_LIST_SLUG_ATTEMPTS - 1) {
            continue;
          }
          throw new ApiFailure(
            409,
            "CONFLICT_409",
            "Unable to allocate a unique list slug due to concurrent naming conflict.",
          );
        }
        throw err;
      }
    }
    throw new ApiFailure(
      409,
      "CONFLICT_409",
      "Unable to allocate a unique list slug due to concurrent naming conflict.",
    );
  }

  async getById(rawId: string, p?: Principal) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid list ID.");
    }
    const listId = rawId.toLowerCase();
    return this.db.client.$transaction(
      async (tx) => {
        if (p) await this.identity.assertSession(tx, p);
        const row = await this.fetchListRow(
          tx,
          Prisma.sql`l.id = ${listId}::uuid AND l.deleted_at IS NULL AND u.status = 'active' AND u.identity_state = 'ready'`,
        );
        if (!row) throw new ApiFailure(404, "LIST_404", "List not found.");
        if (!row.is_public) {
          if (!p) {
            throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
          }
          if (row.owner_id !== p.userId) {
            throw new ApiFailure(
              403,
              "FORBIDDEN_403",
              "You do not have permission to view this private list.",
            );
          }
        }
        const statsMap = await this.loader.loadOwnerStats(tx, [row.owner_id]);
        return this.loader.formatList(row, statsMap);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async getItems(rawId: string, rawQuery: unknown, p?: Principal) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid list ID.");
    }
    const q = parseOrThrow(pageQuerySchema, rawQuery, "Invalid list items query.");
    const listId = rawId.toLowerCase();
    return this.db.client.$transaction(
      async (tx) => {
        if (p) await this.identity.assertSession(tx, p);
        const [list] = await tx.$queryRaw<
          { id: string; owner_id: string; is_public: boolean }[]
        >`SELECT l.id, l.owner_id, l.is_public
          FROM lists l
          JOIN users u ON u.id = l.owner_id
          WHERE l.id = ${listId}::uuid AND l.deleted_at IS NULL AND u.status = 'active' AND u.identity_state = 'ready'`;
        if (!list) throw new ApiFailure(404, "LIST_404", "List not found.");
        if (!list.is_public) {
          if (!p) {
            throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
          }
          if (list.owner_id !== p.userId) {
            throw new ApiFailure(
              403,
              "FORBIDDEN_403",
              "You do not have permission to view this private list.",
            );
          }
        }
        const rows = await tx.$queryRaw<{ work_id: string; position: number }[]>`
          SELECT li.work_id, li.position
          FROM list_items li
          JOIN works w ON w.id = li.work_id
          WHERE li.list_id = ${listId}::uuid AND ${publicEligibility("w")}
          ORDER BY li.position ASC, li.work_id ASC
          LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>`
          SELECT COUNT(*) AS total
          FROM list_items li
          JOIN works w ON w.id = li.work_id
          WHERE li.list_id = ${listId}::uuid AND ${publicEligibility("w")}`;
        const total = Number(countRow.total);
        const works = await this.loader.loadPublicWorks(
          tx,
          rows.map((r) => r.work_id),
        );
        const items = rows.flatMap((r) => {
          const work = works.get(r.work_id);
          return work ? [{ position: r.position, work }] : [];
        });
        return new ApiResult(items, {
          page: q.page,
          limit: q.limit,
          total,
          hasNext: q.page * q.limit < total,
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  private async lockOwnedList(tx: DbTx, userId: string, rawId: string) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid list ID.");
    }
    const listId = rawId.toLowerCase();
    const [locked] = await tx.$queryRaw<
      { id: string; owner_id: string; version: number; is_public: boolean }[]
    >`SELECT id, owner_id, version, is_public FROM lists WHERE id = ${listId}::uuid AND deleted_at IS NULL FOR UPDATE`;
    if (!locked) throw new ApiFailure(404, "LIST_404", "List not found.");
    if (locked.owner_id !== userId) {
      throw new ApiFailure(
        403,
        "FORBIDDEN_403",
        "Only the list owner can modify this list.",
      );
    }
    return locked;
  }

  async updateMeta(p: Principal, rawId: string, body: unknown) {
    const input = parseOrThrow(patchListSchema, body, "Invalid list update.");
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const locked = await this.lockOwnedList(tx, p.userId, rawId);
      if (locked.version !== input.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "List has changed. Reload and try again.",
        );
      }
      await tx.readingList.update({
        where: { id: locked.id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
          version: locked.version + 1,
          updatedAt: this.clock.now(),
        },
      });
      const row = await this.fetchListRow(
        tx,
        Prisma.sql`l.id = ${locked.id}::uuid`,
      );
      const statsMap = await this.loader.loadOwnerStats(tx, [p.userId]);
      return this.loader.formatList(row!, statsMap);
    });
  }

  async replaceItems(p: Principal, rawId: string, body: unknown) {
    const input = parseOrThrow(
      replaceItemsSchema,
      body,
      "Invalid list items payload.",
    );
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const locked = await this.lockOwnedList(tx, p.userId, rawId);
      if (locked.version !== input.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "List has changed. Reload and try again.",
        );
      }
      if (input.workIds.length) {
        const valid = await tx.$queryRaw<{ id: string }[]>(
          Prisma.sql`SELECT w.id FROM works w WHERE w.id IN (${Prisma.join(input.workIds.map((id) => Prisma.sql`${id}::uuid`))}) AND ${publicEligibility("w")}`,
        );
        if (valid.length !== input.workIds.length) {
          throw new ApiFailure(404, "WORK_404", "One or more stories not found.");
        }
      }
      await tx.readingListItem.deleteMany({ where: { listId: locked.id } });
      if (input.workIds.length) {
        const now = this.clock.now();
        await tx.readingListItem.createMany({
          data: input.workIds.map((workId, position) => ({
            listId: locked.id,
            workId,
            position,
            createdAt: now,
          })),
        });
      }
      await tx.readingList.update({
        where: { id: locked.id },
        data: { version: locked.version + 1, updatedAt: this.clock.now() },
      });
      const row = await this.fetchListRow(
        tx,
        Prisma.sql`l.id = ${locked.id}::uuid`,
      );
      const statsMap = await this.loader.loadOwnerStats(tx, [p.userId]);
      return this.loader.formatList(row!, statsMap);
    });
  }

  async remove(p: Principal, rawId: string, body: unknown) {
    const input = parseOrThrow(versionSchema, body, "Invalid delete payload.");
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const locked = await this.lockOwnedList(tx, p.userId, rawId);
      if (locked.version !== input.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "List has changed. Reload and try again.",
        );
      }
      await tx.readingList.update({
        where: { id: locked.id },
        data: { deletedAt: this.clock.now(), version: locked.version + 1 },
      });
      return null;
    });
  }

  async listSaved(p: Principal, rawQuery: unknown) {
    const q = parseOrThrow(pageQuerySchema, rawQuery, "Invalid saved lists query.");
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        const where = Prisma.sql`sl.user_id = ${p.userId}::uuid AND l.deleted_at IS NULL AND l.is_public = true AND u.status = 'active' AND u.identity_state = 'ready'`;
        const rows = await tx.$queryRaw<ListRow[]>(
          Prisma.sql`SELECT ${LIST_SELECT}
            FROM saved_lists sl
            JOIN lists l ON l.id = sl.list_id
            JOIN users u ON u.id = l.owner_id
            WHERE ${where}
            ORDER BY sl.created_at DESC, l.id
            LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
        );
        const [countRow] = await tx.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`SELECT COUNT(*) AS total FROM saved_lists sl JOIN lists l ON l.id = sl.list_id JOIN users u ON u.id = l.owner_id WHERE ${where}`,
        );
        const total = Number(countRow.total);
        const statsMap = await this.loader.loadOwnerStats(
          tx,
          rows.map((r) => r.owner_id),
        );
        return new ApiResult(
          rows.map((r) => this.loader.formatList(r, statsMap)),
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

  async saveList(p: Principal, rawId: string) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid list ID.");
    }
    const listId = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const [list] = await tx.$queryRaw<
        { id: string; owner_id: string; is_public: boolean }[]
      >`SELECT id, owner_id, is_public FROM lists WHERE id = ${listId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      if (!list) throw new ApiFailure(404, "LIST_404", "List not found.");
      if (list.owner_id === p.userId) {
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Cannot save your own reading list.",
        );
      }
      if (!list.is_public) {
        throw new ApiFailure(
          403,
          "FORBIDDEN_403",
          "Cannot save a private reading list.",
        );
      }
      const inserted = await tx.$executeRaw`
        INSERT INTO saved_lists (user_id, list_id, created_at)
        VALUES (${p.userId}::uuid, ${listId}::uuid, ${this.clock.now()})
        ON CONFLICT (user_id, list_id) DO NOTHING
      `;
      if (inserted > 0) {
        await tx.$executeRaw`UPDATE lists SET save_count = save_count + 1 WHERE id = ${listId}::uuid`;
      }
      return null;
    });
  }

  async unsaveList(p: Principal, rawId: string) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid list ID.");
    }
    const listId = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const deleted = await tx.$executeRaw`
        DELETE FROM saved_lists WHERE user_id = ${p.userId}::uuid AND list_id = ${listId}::uuid
      `;
      if (deleted > 0) {
        await tx.$executeRaw`UPDATE lists SET save_count = GREATEST(save_count - 1, 0) WHERE id = ${listId}::uuid`;
      }
      return null;
    });
  }
}
