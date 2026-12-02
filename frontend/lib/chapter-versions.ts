export type ChapterContent = { number: number; title: string; body: string };
export type PublishedVersion = ChapterContent & { publishedAt: string };
export type ScheduledVersion = ChapterContent & {
  publishAt: string;
  queuedAt: string;
};

export function chapterContent(chapter: ChapterContent): ChapterContent {
  return {
    number: chapter.number,
    title: chapter.title.trim(),
    body: chapter.body,
  };
}

export function sameContent(a: ChapterContent, b: ChapterContent) {
  return a.number === b.number && a.title === b.title && a.body === b.body;
}

export function savedChapterState(
  chapter: ChapterContent & { publishedVersion?: PublishedVersion },
) {
  return chapter.publishedVersion &&
    sameContent(chapter, chapter.publishedVersion)
    ? ("published" as const)
    : ("draft" as const);
}

export function validVersion(
  value: unknown,
  timestamp: "publishedAt" | "publishAt",
) {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    Number.isInteger(v.number) &&
    Number(v.number) >= 1 &&
    Number(v.number) <= 200 &&
    typeof v.title === "string" &&
    typeof v.body === "string" &&
    typeof v[timestamp] === "string" &&
    Number.isFinite(Date.parse(v[timestamp] as string))
  );
}
