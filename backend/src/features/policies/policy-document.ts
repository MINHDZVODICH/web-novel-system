import type { PolicyDocument } from "../../shared/contracts/catalog";
export class InvalidPolicyDocument extends Error {}
export function parsePolicyDocument(
  value: unknown,
  expectedSlug: PolicyDocument["slug"],
): PolicyDocument {
  const fail = () => {
    throw new InvalidPolicyDocument("Invalid policy document");
  };
  if (!value || typeof value !== "object") return fail();
  const doc = value as Record<string, unknown>;
  const date =
    doc.updatedAt instanceof Date
      ? doc.updatedAt.toISOString.bind(doc.updatedAt)
      : () => doc.updatedAt;
  let updatedAt: unknown;
  try {
    updatedAt = date();
  } catch {
    return fail();
  }
  if (
    doc.slug !== expectedSlug ||
    !Number.isSafeInteger(doc.version) ||
    Number(doc.version) < 1 ||
    typeof updatedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/.test(updatedAt) ||
    !Number.isFinite(Date.parse(updatedAt))
  )
    return fail();
  if (
    !Array.isArray(doc.blocks) ||
    doc.blocks.length < 1 ||
    doc.blocks.length > 200
  )
    return fail();
  let total = 0;
  const blocks = doc.blocks.map((b: unknown, index: number) => {
    if (!b || typeof b !== "object" || Array.isArray(b)) return fail();
    const block = b as Record<string, unknown>;
    if (
      Object.keys(block).some((k) => k !== "tag" && k !== "text") ||
      typeof block.tag !== "string" ||
      !["h1", "h2", "h3", "p", "li"].includes(block.tag) ||
      (index === 0 && block.tag !== "h1") ||
      typeof block.text !== "string" ||
      !block.text.trim() ||
      block.text.length > 10000
    )
      return fail();
    total += block.text.length;
    if (total > 100000) return fail();
    return {
      tag: block.tag,
      text: block.text,
    } as PolicyDocument["blocks"][number];
  });
  return {
    slug: expectedSlug,
    version: doc.version as number,
    blocks,
    updatedAt,
  };
}
