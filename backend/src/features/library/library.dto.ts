import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { isUUID } from "../../shared/validation/uuid";
export type LibraryState = {
  workId: string;
  bookmarked: boolean;
  status: string | null;
  rating: number | null;
  version: number;
};
export type LibraryCommand = {
  kind: "bookmark" | "unbookmark" | "rate";
  expectedVersion: number;
  rating?: number | null;
  status?: string;
};
const version = z.number().int().min(0).max(2147483646);
export function parseLibrary(
  kind: LibraryCommand["kind"],
  body: unknown,
): LibraryCommand {
  const schema =
    kind === "rate"
      ? z
          .object({
            expectedVersion: version,
            rating: z.number().min(1).max(10).multipleOf(0.1).nullable(),
          })
          .strict()
      : kind === "bookmark"
        ? z.object({
            expectedVersion: version,
            status: z.enum(["planning", "reading", "rereading", "paused", "completed", "dropped"]).optional(),
          }).strict()
        : z.object({ expectedVersion: version }).strict();
  const result = schema.safeParse(body);
  if (!result.success)
    throw new ApiFailure(400, "VALIDATION_400", "Invalid library command.");
  return { kind, ...result.data };
}
export function libraryWorkId(id: string) {
  if (!isUUID(id))
    throw new ApiFailure(400, "VALIDATION_400", "Invalid story identifier.");
  return id.toLowerCase();
}
