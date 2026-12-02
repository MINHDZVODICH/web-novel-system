import type { Principal } from "../../shared/contracts/auth";
import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
export type ReadingActor =
  | { kind: "member"; userId: string; principal: Principal; key: string }
  | { kind: "guest"; guestId: string; key: string };
export const contentMode = z.enum(["safe", "all"]).default("safe");
export function parseReading<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success)
    throw new ApiFailure(400, "VALIDATION_400", "Invalid reading request.");
  return r.data;
}
export const ticketInput = z.object({ contentMode }).strict();

export const eventInput = z
  .object({
    ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    eventId: z.uuid().transform((v) => v.toLowerCase()),
    kind: z.enum(["view", "complete"]),
    endVisible: z.boolean().optional(),
  })
  .strict();
