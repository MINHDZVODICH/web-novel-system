import { z } from "zod";
import { randomUUID } from "node:crypto";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { normalizeWorkLanguage, type WorkLanguage } from "./work-language";
const array = (s: z.ZodType<string>) =>
  z.preprocess(
    (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
    z.array(s).max(100),
  );
const languageArray = z.preprocess(
  (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
  z
    .array(z.string().trim().min(1).max(32))
    .max(100)
    .transform((values, ctx) => {
      const normalized: WorkLanguage[] = [];
      for (const value of values) {
        const lang = normalizeWorkLanguage(value);
        if (!lang) {
          ctx.addIssue({ code: "custom", message: "Invalid language filter." });
          return z.NEVER;
        }
        if (!normalized.includes(lang)) normalized.push(lang);
      }
      return normalized;
    }),
);
export const sort = z.enum([
  "trending",
  "popularity",
  "top_rated",
  "updated",
  "added",
  "most_bookmarked",
  "random",
  "bingeable",
]);
const mode = z.enum(["safe", "all"]).default("safe");
const query = z
  .object({
    q: z.string().trim().max(100).default(""),
    authorUsername: z.string().trim().regex(/^[A-Za-z0-9_]{1,22}$/).transform((value) => value.toLowerCase()).optional(),
    authorSlug: z.string().trim().regex(/^[A-Za-z0-9_-]{1,160}$/).transform((value) => value.toLowerCase()).optional(),
    medium: z.enum(["novel"]).optional(),
    genreId: array(z.uuid().transform((v) => v.toLowerCase())),
    tagId: array(z.uuid().transform((v) => v.toLowerCase())),
    type: array(z.enum(["manga", "manhwa", "manhua", "oel"])),
    status: array(z.enum(["releasing", "hiatus", "completed"])),
    language: languageArray,
    year: z.coerce.number().int().min(1).max(9999).optional(),
    minChapters: z.coerce
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    sort: sort.default("trending"),
    contentMode: mode,
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(36),
    seed: z
      .uuid()
      .transform((v) => v.toLowerCase())
      .optional(),
  })
  .strict()
  .refine((v) => !(v.medium === "novel" && v.type.length));
export type DiscoveryQuery = z.infer<typeof query>;
export function parseDiscoveryQuery(raw: unknown): DiscoveryQuery {
  const r = query.safeParse(raw);
  if (!r.success)
    throw new ApiFailure(400, "VALIDATION_400", "Invalid discovery filters.");
  if (r.data.sort === "random" && !r.data.seed) r.data.seed = randomUUID();
  return r.data;
}
export function parseSuggestions(raw: unknown) {
  const r = z
    .object({ q: z.string().trim().max(100).default(""), contentMode: mode })
    .strict()
    .safeParse(raw);
  if (!r.success)
    throw new ApiFailure(400, "VALIDATION_400", "Invalid search query.");
  return r.data;
}
export function parsePublicMode(raw: unknown) {
  const r = z.object({ contentMode: mode }).strict().safeParse(raw);
  if (!r.success)
    throw new ApiFailure(400, "VALIDATION_400", "Invalid content mode.");
  return r.data.contentMode;
}
