import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { DatabaseService } from "../../core/database/database.service";
import {
  IDENTITY_READER,
  type IdentityReader,
  type Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { isUUID } from "../../shared/validation/uuid";

const booleanQuery = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((v) => (typeof v === "boolean" ? v : v === "true"));

const querySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    type: z.string().trim().min(1).max(50).optional(),
    read: booleanQuery.optional(),
  })
  .strict();

const patchSchema = z.object({ read: z.boolean() }).strict();

const batchSchema = z.union([
  z
    .object({
      notificationIds: z
        .array(z.string().uuid().transform((v) => v.toLowerCase()))
        .min(1)
        .max(500),
    })
    .strict(),
  z.object({ all: z.literal(true) }).strict(),
]);

function mapNotification(row: {
  id: string;
  type: string;
  text: string;
  href: string;
  readAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    type: row.type,
    text: row.text,
    href: row.href,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async list(p: Principal, rawQuery: unknown) {
    const parsed = querySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid notification query.");
    }
    const q = parsed.data;
    return this.db.client.$transaction(
      async (tx) => {
        await this.identity.assertSession(tx, p);
        const where: Prisma.NotificationWhereInput = {
          userId: p.userId,
          ...(q.type ? { type: q.type } : {}),
          ...(q.read !== undefined
            ? { readAt: q.read ? { not: null } : null }
            : {}),
        };
        const [rows, total, unreadCount] = await Promise.all([
          tx.notification.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: q.limit,
            skip: (q.page - 1) * q.limit,
          }),
          tx.notification.count({ where }),
          tx.notification.count({
            where: { userId: p.userId, readAt: null },
          }),
        ]);
        return new ApiResult(rows.map(mapNotification), {
          page: q.page,
          limit: q.limit,
          total,
          hasNext: q.page * q.limit < total,
          unreadCount,
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async mark(p: Principal, rawId: string, body: unknown) {
    if (!isUUID(rawId)) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid notification ID.");
    }
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid notification update.");
    }
    const id = rawId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const existing = await tx.notification.findFirst({
        where: { id, userId: p.userId },
      });
      if (!existing) {
        throw new ApiFailure(404, "NOTIFICATION_404", "Notification not found.");
      }
      const updated = await tx.notification.update({
        where: { id },
        data: { readAt: parsed.data.read ? this.clock.now() : null },
      });
      return mapNotification(updated);
    });
  }

  async markBatch(p: Principal, body: unknown) {
    const parsed = batchSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Provide notificationIds (1..500 UUIDs) or all: true.",
      );
    }
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      const where: Prisma.NotificationWhereInput = {
        userId: p.userId,
        readAt: null,
        ...("notificationIds" in parsed.data
          ? { id: { in: parsed.data.notificationIds } }
          : {}),
      };
      const result = await tx.notification.updateMany({
        where,
        data: { readAt: this.clock.now() },
      });
      return { updatedCount: result.count };
    });
  }
}
