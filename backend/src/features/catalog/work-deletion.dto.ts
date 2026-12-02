import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const item = z
  .object({
    workId: z.uuid().transform((s) => s.toLowerCase()),
    confirmationTitle: z.string().max(100),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
const batch = z.object({ items: z.array(item).min(1).max(100) }).strict();
const single = item.omit({ workId: true });
export type DeletionItem = z.infer<typeof item>;
export function parseDeletion(body: unknown, id?: string): DeletionItem[] {
  const r = id ? single.safeParse(body) : batch.safeParse(body);
  if (!r.success)
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Select 1–100 stories with their current title and version.",
    );
  const items: DeletionItem[] = id
    ? [{ ...(r.data as z.infer<typeof single>), workId: id }]
    : (r.data as z.infer<typeof batch>).items;
  if (new Set(items.map((i) => i.workId)).size !== items.length)
    throw new ApiFailure(400, "VALIDATION_400", "Select each story once.");
  return items.sort((a, b) => a.workId.localeCompare(b.workId));
}
