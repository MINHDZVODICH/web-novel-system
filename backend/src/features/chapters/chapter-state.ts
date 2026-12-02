import type { DraftInput } from "../../shared/contracts/chapters";
export function contentIdentity(d: Pick<DraftInput, "title" | "content">) {
  return JSON.stringify([
    d.title,
    d.content.kind,
    d.content.kind === "text"
      ? d.content.body
      : d.content.pages.map((p) => p.assetId ?? `pending:${p.clientPageId}`),
  ]);
}
export function chapterState(
  d: Pick<DraftInput, "title" | "content">,
  p: Pick<DraftInput, "title" | "content"> | null,
  scheduled: boolean,
): "draft" | "published" | "scheduled" {
  return scheduled
    ? "scheduled"
    : p && contentIdentity(d) === contentIdentity(p)
      ? "published"
      : "draft";
}
