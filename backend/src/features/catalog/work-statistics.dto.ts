type Counts = {
  workId: string;
  title: string;
  totalChapters: number;
  publishedChapters: number;
  draftChapters: number;
  scheduledChapters: number;
};
export type WorkStatistics = Counts &
  (
    | {
        medium: "novel";
        manuscriptCharacters: number;
        manuscriptPages: null;
        manuscriptBytes: null;
      }
    | {
        medium: "comic";
        manuscriptCharacters: null;
        manuscriptPages: number;
        manuscriptBytes: string;
      }
  );
export type StatisticsAggregate = {
  workId: string;
  title: string;
  medium: "novel" | "comic";
  totalChapters: bigint;
  publishedChapters: bigint;
  draftChapters: bigint;
  scheduledChapters: bigint;
  manuscriptCharacters: bigint | null;
  manuscriptPages: bigint | null;
  manuscriptBytes: bigint | null;
  invalidAssets: bigint;
};
function safe(value: bigint | null): number {
  if (
    typeof value !== "bigint" ||
    value < 0n ||
    value > BigInt(Number.MAX_SAFE_INTEGER)
  )
    throw new Error("Invalid statistics aggregate");
  return Number(value);
}
export function mapWorkStatistics(r: StatisticsAggregate): WorkStatistics {
  if (r.invalidAssets !== 0n)
    throw new Error("Invalid statistics media metadata");
  const common = {
    workId: r.workId,
    title: r.title,
    totalChapters: safe(r.totalChapters),
    publishedChapters: safe(r.publishedChapters),
    draftChapters: safe(r.draftChapters),
    scheduledChapters: safe(r.scheduledChapters),
  };
  if (r.medium === "novel") {
    if (r.manuscriptPages !== null || r.manuscriptBytes !== null)
      throw new Error("Invalid novel statistics");
    return {
      ...common,
      medium: "novel",
      manuscriptCharacters: safe(r.manuscriptCharacters),
      manuscriptPages: null,
      manuscriptBytes: null,
    };
  }
  if (
    r.medium !== "comic" ||
    r.manuscriptCharacters !== null ||
    typeof r.manuscriptBytes !== "bigint" ||
    r.manuscriptBytes < 0n
  )
    throw new Error("Invalid comic statistics");
  return {
    ...common,
    medium: "comic",
    manuscriptCharacters: null,
    manuscriptPages: safe(r.manuscriptPages),
    manuscriptBytes: r.manuscriptBytes.toString(),
  };
}
