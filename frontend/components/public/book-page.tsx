import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import type { Medium } from "@/lib/public-data";
import { BookDetails } from "./book-detail";
import { Shelf } from "../shelves";
import {
  fetchPublicWork,
  fetchPublicChapters,
  publicWorkToBook,
  publicWorkToBookDetail,
  publicWorkToSeries,
  searchPublicWorks,
  type PublicWork,
} from "@/features/catalog/public-catalog-adapter";

export async function BookPage({
  medium,
  slug,
  tab = "comments",
  fallback,
}: {
  medium: Medium;
  slug: string;
  tab?: string;
  fallback?: ReactNode;
}) {
  let work: PublicWork | null = null;
  let loadError = "";
  try {
    work = await fetchPublicWork(medium, slug);
  } catch (err: any) {
    loadError = err?.message || "Catalog service is currently unavailable.";
  }

  if (!work && fallback) return fallback;

  if (loadError) {
    return (
      <main id="main-content" className="main detail-page">
        <div className="empty-panel" role="alert">
          <h2>Unable to load story</h2>
          <p>{loadError}</p>
        </div>
      </main>
    );
  }

  if (!work) {
    notFound();
  }

  const chapters = await fetchPublicChapters(work.id).catch(() => []);

  const book = publicWorkToBook(work);
  const detail = publicWorkToBookDetail(work, chapters);

  const discoverMore = await searchPublicWorks({
    medium,
    limit: 6,
    sort: "trending",
  }).catch(() => ({ items: [] }));

  const discoverItems = discoverMore.items
    .filter((w) => w.id !== work!.id)
    .slice(0, 6)
    .map(publicWorkToSeries);

  return (
    <main id="main-content" className="main detail-page">
      <BookDetails book={book} detail={detail} initialTab={tab} />
      {discoverItems.length > 0 && (
        <Shelf
          section={{
            title: "Discover more",
            href: `/search?medium=${medium}`,
            medium,
            items: discoverItems,
          }}
        />
      )}
    </main>
  );
}
