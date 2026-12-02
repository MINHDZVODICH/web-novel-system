import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DatabaseService } from "../../core/database/database.service";
import {
  IDENTITY_READER,
  type IdentityReader,
  type Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { publicEligibility } from "../../shared/policies/public-work";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { postVisibilityWhere } from "./post-visibility";

const reportSchema = z
  .object({
    target: z
      .object({
        type: z.enum(["post", "list", "user", "work"]),
        id: z.string().uuid().transform((v) => v.toLowerCase()),
      })
      .strict(),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async createReport(p: Principal, body: unknown) {
    const parsed = reportSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid report payload.");
    }
    const { target, reason } = parsed.data;
    if (target.type === "user" && target.id === p.userId)
      throw new ApiFailure(400, "VALIDATION_400", "You cannot report yourself.");
    return this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      if (target.type === "post") {
        const [post] = await tx.$queryRaw<{ id: string }[]>(
          Prisma.sql`SELECT p.id FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = ${target.id}::uuid AND ${postVisibilityWhere(p.userId)} LIMIT 1`,
        );
        if (!post) throw new ApiFailure(404, "NOT_FOUND_404", "Target not found.");
      } else if (target.type === "list") {
        const [l] = await tx.$queryRaw<{ is_public: boolean; owner_id: string }[]>`
          SELECT l.is_public, l.owner_id FROM lists l
          JOIN users lu ON lu.id = l.owner_id
          WHERE l.id = ${target.id}::uuid AND l.deleted_at IS NULL AND lu.status = 'active' AND lu.identity_state = 'ready'`;
        if (!l || (!l.is_public && l.owner_id !== p.userId)) {
          throw new ApiFailure(404, "NOT_FOUND_404", "Target not found.");
        }
      } else if (target.type === "work") {
        const [w] = await tx.$queryRaw<{ id: string }[]>`
          SELECT w.id FROM works w WHERE w.id = ${target.id}::uuid AND ${publicEligibility("w")}`;
        if (!w) throw new ApiFailure(404, "NOT_FOUND_404", "Target not found.");
      } else if (target.type === "user") {
        const [u] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM users WHERE id = ${target.id}::uuid AND status = 'active' AND identity_state = 'ready'`;
        if (!u) throw new ApiFailure(404, "NOT_FOUND_404", "Target not found.");
      }

      const id = randomUUID();
      const now = this.clock.now();
      const report = await tx.contentReport.create({
        data: {
          id,
          reporterId: p.userId,
          targetType: target.type,
          targetId: target.id,
          reason,
          status: "new",
          createdAt: now,
          updatedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p.userId,
          action: "report.create",
          resourceType: target.type,
          resourceId: target.id,
          metadata: { reportId: id },
          createdAt: now,
        },
      });
      return { id: report.id, status: report.status };
    });
  }
}
