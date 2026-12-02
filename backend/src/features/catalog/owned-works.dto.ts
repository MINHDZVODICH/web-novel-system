import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
export type OwnedWorksQuery = {
  page: number;
  limit: number;
  q?: string;
  status?: string[];
  selectedIds?: string[];
  visibility?: string;
};
const list = (schema: z.ZodType) =>
  z.preprocess(
    (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
    z.array(schema).max(100),
  );
const schema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().max(100).optional(),
    status: list(z.enum(["draft", "releasing", "hiatus", "completed"])),
    selectedIds: list(z.uuid()),
    visibility: z.enum(["private", "public", "hidden"]).optional(),
  })
  .strict();
export function parseOwnedQuery(query: unknown): OwnedWorksQuery {
  const r = schema.safeParse(query);
  if (!r.success)
    throw new ApiFailure(400, "VALIDATION_400", "Invalid list filters.");
  return r.data as OwnedWorksQuery;
}
