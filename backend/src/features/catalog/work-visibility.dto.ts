import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const schema = z
  .object({
    visibility: z.enum(["hidden", "public"]),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
export function parseVisibility(body: unknown) {
  const r = schema.safeParse(body);
  if (!r.success)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Choose Public or Hidden and the current version.",
    );
  return r.data;
}
