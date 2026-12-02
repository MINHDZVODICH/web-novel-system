import { apiRequest } from "@/shared/api/client";
import { universalFetcher, type PublicChapterRead } from "../catalog/public-catalog-adapter";

export async function fetchReadingChapterByNumber(
  workId: string,
  chapterNumber: number | string,
  contentMode: "safe" | "all" = "safe",
): Promise<PublicChapterRead> {
  const res = await apiRequest<PublicChapterRead>(
    `/reading/works/${encodeURIComponent(workId)}/chapters/${encodeURIComponent(chapterNumber)}`,
    {
      query: { contentMode },
      fetcher: universalFetcher,
    },
  );
  return res.data;
}
