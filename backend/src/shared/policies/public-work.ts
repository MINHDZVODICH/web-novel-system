import { Prisma } from "@prisma/client";
/** Alias is an internal constant, never a request parameter. */
export function publicEligibility(
  alias: "w",
  mode: "safe" | "all" = "all",
): Prisma.Sql {
  const w = Prisma.raw(alias);
  // Enforce novel-only
  return Prisma.sql`${w}.deleted_at IS NULL AND NOT ${w}.locked AND ${w}.visibility='public' AND ${w}.medium='novel' AND ${w}.status IN ('releasing','hiatus','completed') AND ${w}.published_chapter_count>0 AND EXISTS(SELECT 1 FROM chapters pc JOIN chapter_revisions pr ON pr.id=pc.published_revision_id WHERE pc.work_id=${w}.id AND pc.published_at IS NOT NULL AND pr.content->>'kind'='text') ${mode === "safe" ? Prisma.sql`AND ${w}.effective_content_rating='safe'` : Prisma.empty}`;
}
