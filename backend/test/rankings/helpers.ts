import type { PrismaClient } from "@prisma/client";
export { readingFixture as rankingsFixture } from "../reading/helpers";
export const utcDay = (d: Date) => d.toISOString().slice(0, 10);
export async function daily(db: PrismaClient, id: string, day: string) {
  const [r] = await db.$queryRaw<
    { views: bigint }[]
  >`SELECT views FROM public_work_view_daily_buckets WHERE work_id=${id}::uuid AND day=${day}::date`;
  return r?.views ?? 0n;
}
