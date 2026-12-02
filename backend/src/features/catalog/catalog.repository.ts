import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { OwnedWorksQuery } from "./owned-works.dto";
import { DatabaseService } from "../../core/database/database.service";
export const ownedInclude = {
  owner: true,
  taxonomies: { include: { taxonomy: true } },
} as const;
export const publicPredicate = {
  deletedAt: null,
  locked: false,
  visibility: "public",
  status: { in: ["releasing", "hiatus", "completed"] },
  publishedChapterCount: { gt: 0 },
} satisfies Prisma.WorkWhereInput;
@Injectable()
export class CatalogRepository {
  constructor(@Inject(DatabaseService) readonly db: DatabaseService) {}
  async listOwned(ownerId: string, q: OwnedWorksQuery) {
    const selected = q.selectedIds || [],
      statuses = q.status || [];
    const pattern = "%" + (q.q || "").replace(/[\\%_]/g, "\\$&") + "%";
    const filter = Prisma.sql`owner_id=${ownerId}::uuid AND deleted_at IS NULL AND medium='novel' AND title ILIKE ${pattern} ${statuses.length ? Prisma.sql`AND status IN (${Prisma.join(statuses)})` : Prisma.empty} ${q.visibility ? Prisma.sql`AND visibility=${q.visibility}` : Prisma.empty}`;
    const rows = await this.db.client.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM works WHERE ${filter} ORDER BY CASE WHEN id IN (${selected.length ? Prisma.join(selected.map((id) => Prisma.sql`${id}::uuid`)) : Prisma.sql`NULL`}) THEN 0 WHEN published_chapter_count=0 THEN 1 ELSE 2 END, CASE WHEN published_chapter_count=0 THEN created_at END DESC NULLS LAST, lower(title) ASC,id ASC LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
    );
    const counted = await this.db.client.$queryRaw<{ total: bigint }[]>(
      Prisma.sql`SELECT count(*) AS total FROM works WHERE ${filter}`,
    );
    const total = Number(counted[0].total);
    const data = await this.db.client.work.findMany({
      where: { ownerId, deletedAt: null, id: { in: rows.map((r) => r.id) } },
      include: ownedInclude,
    });
    return {
      rows: rows.flatMap((r) => {
        const row = data.find((w) => w.id === r.id);
        return row ? [row] : [];
      }),
      total,
    };
  }
}
