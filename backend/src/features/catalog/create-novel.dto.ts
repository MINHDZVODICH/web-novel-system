import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { CreateNovelInput } from "../../shared/contracts/catalog";
import { workLanguageSchema } from "./work-language";
const ids = z.array(z.uuid().transform((v) => v.toLowerCase())).max(100);
const schema = z
  .object({
    title: z
      .string()
      .trim()
      .refine(
        (v) => v.length >= 3 && v.length <= 100,
        "Use 3–100 characters for the title.",
      ),
    synopsis: z
      .string()
      .trim()
      .refine(
        (v) => v.length >= 30 && v.length <= 500,
        "Use 30–500 characters for the synopsis.",
      ),
    medium: z.literal("novel"),
    type: z.enum(["novel"]).optional(),
    language: workLanguageSchema.optional(),
    coverId: z.uuid().transform((v) => v.toLowerCase()),
    genreIds: ids.min(1),
    warningIds: ids,
    declaredContentRating: z.enum(["safe", "mature"]),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.medium === "novel" && v.type && v.type !== "novel")
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "Choose a type that matches the story format.",
      });
  });
export function normalizeCreate(input: unknown): CreateNovelInput {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Please check the story details.",
      {
        fields: parsed.error.issues.map((i) => ({
          path: i.path.join(".") || "form",
          message: i.message,
        })),
      },
    );
  // Omit redundant novel type to preserve pre-extension receipt hashes.
  const { type, ...metadata } = parsed.data;
  return {
    ...metadata,
    type,
    genreIds: [...new Set(parsed.data.genreIds)].sort(),
    warningIds: [...new Set(parsed.data.warningIds)].sort(),
  };
}
