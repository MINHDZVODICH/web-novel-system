import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const uuid = z.uuid(),
  version = z.number().int().min(1),
  number = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const content = z
  .object({
    kind: z.literal("text"),
    body: z
      .string()
      .refine(
        (s) => s.length <= 50000,
        "Chapter content must be at most 50000 characters.",
      ),
  })
  .strict();
export const draftSchema = z
  .object({
    title: z
      .string()
      .trim()
      .refine(
        (s) => s.length <= 100,
        "Chapter title must be at most 100 characters.",
      ),
    content,
    sourceMode: z.literal("text"),
    policyVersion: version,
  })
  .strict();
const publication = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("now"), acceptedGuidelines: z.literal(true) })
    .strict(),
  z
    .object({
      kind: z.literal("later"),
      acceptedGuidelines: z.literal(true),
      publishAt: z.iso.datetime({ offset: true }),
    })
    .strict(),
]);
export const createSchema = draftSchema.extend({
  number: number.optional(),
  expectedWorkVersion: version,
  publication: publication.optional(),
});
export const saveSchema = draftSchema.extend({ expectedVersion: version });
export const publicationSchema = z
  .object({
    expectedVersion: version,
    draft: draftSchema.optional(),
    acceptedGuidelines: z.literal(true),
  })
  .strict();
export const scheduleSchema = publicationSchema.extend({
  publishAt: z.iso.datetime({ offset: true }),
});
export const querySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    state: z.enum(["draft", "published", "scheduled"]).optional(),
    q: z
      .string()
      .trim()
      .refine(
        (s) => s.length <= 100,
        "Chapter title must be at most 100 characters.",
      )
      .default(""),
    direction: z.enum(["asc", "desc"]).default("asc"),
  })
  .strict();
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Please check the chapter details.",
      {
        fields: r.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
    );
  const check = (value: unknown, path: string) => {
    if (typeof value === "string" && /[\u0000\uD800-\uDFFF]/u.test(value))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Please use valid Unicode text without null characters.",
        {
          fields: [
            {
              path,
              message: "Use valid Unicode text without null characters.",
            },
          ],
        },
      );
    if (value && typeof value === "object")
      for (const [key, child] of Object.entries(value))
        check(child, path ? path + "." + key : key);
  };
  check(r.data, "");
  return r.data;
}
export function normalizeDraft<T extends z.infer<typeof draftSchema>>(d: T): T {
  return {
    ...d,
    content: { kind: "text", body: d.content.body.replace(/\r\n/g, "\n") },
  };
}

const selected = z
  .object({
    chapterId: z.uuid().transform((s) => s.toLowerCase()),
    expectedVersion: version,
  })
  .strict();
export const bulkNowSchema = z
  .object({
    kind: z.literal("now"),
    items: z
      .array(selected)
      .min(1)
      .max(200)
      .refine(
        (a) => new Set(a.map((x) => x.chapterId)).size === a.length,
        "Select each chapter once.",
      ),
    expectedWorkVersion: version,
    acceptedGuidelines: z.literal(true),
  })
  .strict();

export const cancelScheduleSchema = z
  .object({ expectedVersion: version })
  .strict();
export const bulkLaterSchema = z
  .object({
    kind: z.literal("later"),
    items: z
      .array(selected)
      .min(1)
      .max(200)
      .refine(
        (a) => new Set(a.map((x) => x.chapterId)).size === a.length,
        "Select each chapter once.",
      ),
    expectedWorkVersion: version,
    acceptedGuidelines: z.literal(true),
    publishAt: z.iso.datetime({ offset: true }),
  })
  .strict();
