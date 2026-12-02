export function assertTestDatabase(
  url: string | undefined,
): asserts url is string {
  if (!url) throw new Error("An isolated test database is required");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("An isolated test database is required");
  }
  if (
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !parsed.pathname.endsWith("_test")
  )
    throw new Error("An isolated *_test database is required");
}
