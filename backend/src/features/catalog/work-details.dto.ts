import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { workLanguageSchema } from "./work-language";
const ids = (min: number) =>
  z
    .array(z.uuid().transform((v) => v.toLowerCase()))
    .min(min)
    .max(100)
    .transform((v) => [...new Set(v)].sort());
const schema = z
  .object({
    expectedVersion: z.number().int().positive(),
    title: z.string().trim().min(3).max(100).optional(),
    synopsis: z.string().trim().min(30).max(500).optional(),
    language: workLanguageSchema.optional(),
    coverId: z
      .uuid()
      .transform((v) => v.toLowerCase())
      .optional(),
    genreIds: ids(1).optional(),
    warningIds: ids(0).optional(),
    declaredContentRating: z.enum(["safe", "mature"]).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 1);
export type WorkDetailsPatch = z.infer<typeof schema>;
export function parseWorkDetailsPatch(body: unknown): WorkDetailsPatch {
  const r = schema.safeParse(body);
  if (!r.success)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Please check the story details.",
      {
        fields: r.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
    );
  return r.data;
}
