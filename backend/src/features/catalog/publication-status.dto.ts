import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const schema = z
  .object({
    status: z.enum(["releasing", "hiatus", "completed"]),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
export function parseStatus(body: unknown) {
  const r = schema.safeParse(body);
  if (!r.success)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Choose a valid publication status and version.",
    );
  return r.data;
}
