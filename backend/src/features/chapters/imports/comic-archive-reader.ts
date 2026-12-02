import type {
  ChapterMediaPolicy,
  PageSlotInput,
} from "../../../shared/contracts/chapters";
import { InvalidCover } from "../../../core/media/verify-image";
import { numberedEntries, type NumberedEntry } from "./archive-names";
import { readZip, ZipValidationError } from "./zip-reader";
export async function readComicArchive(
  source: AsyncIterable<Uint8Array>,
  policy: ChapterMediaPolicy,
  prepare: (input: {
    index: number;
    total: number;
    fileName: string;
    bytes: Uint8Array;
  }) => Promise<{ assetId: string; sizeBytes: number }>,
  checkpoint?: () => Promise<void>,
) {
  let names: NumberedEntry[] = [],
    outputBytes = 0;
  const pages = new Map<number, PageSlotInput>();
  await readZip(
    source,
    {
      maxCompressedBytes: policy.maxChapterBytes,
      maxExpandedBytes: policy.maxChapterBytes,
      maxEntryBytes: policy.maxImageBytes,
      maxEntries: 4096,
    },
    async (e) => {
      if (e.ignored) return;
      const item = names.find((x) => x.name === e.name)!;
      try {
        const ready = await prepare({
          index: item.number,
          total: names.length,
          fileName: item.fileName,
          bytes: e.bytes,
        });
        outputBytes += ready.sizeBytes;
        if (outputBytes > policy.maxChapterBytes)
          throw new ZipValidationError([
            {
              path: e.name,
              reason: "Verified images exceed the total chapter size limit.",
            },
          ]);
        pages.set(item.number, {
          clientPageId: ready.assetId,
          assetId: ready.assetId,
          fileName: item.fileName,
        });
      } catch (error) {
        if (error instanceof InvalidCover)
          throw new ZipValidationError([
            {
              path: e.name,
              reason:
                "This image is invalid, animated, or exceeds the size or pixel limits.",
            },
          ]);
        throw error;
      }
    },
    {
      validateEntries: (entries) => {
        names = numberedEntries(entries, "comic", policy.maxPages);
      },
      checkpoint,
    },
  );
  return {
    kind: "pages" as const,
    pages: [...pages.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, page]) => page),
  };
}
