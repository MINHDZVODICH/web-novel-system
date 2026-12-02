"use client";
import { useEffect, useState } from "react";
import type { ShelfData } from "@/lib/catalog";
import { apiRequest } from "@/shared/api/client";
import { usePreferences } from "../preferences";
import { Shelf, SignupBanner } from "../shelves";

type HomeShelf = {
  key: string;
  sort: string;
  items: {
    slug: string;
    title: string;
    coverUrl: string | null;
    type: string;
    rating: number | null;
    viewCount: number;
    status: string;
    publishedChapterCount: number;
  }[];
};

const names: Record<string, string> = {
  trending: "Trending",
  popular: "Popular",
  "top-rated": "Top Rated",
  "recently-updated": "Recently Updated",
  "recently-added": "Recently Added",
};

export function NovelHome() {
  const { setMedium } = usePreferences();
  const [shelves, setShelves] = useState<ShelfData[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setMedium("novel");
  }, [setMedium]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ shelves: HomeShelf[] }>("/home", {
      query: { medium: "novel", contentMode: "safe" },
      signal: controller.signal,
    }).then(({ data }) => {
      setShelves(data.shelves.filter(({ items }) => items.length).map(({ key, sort, items }) => ({
        title: names[key] || key,
        href: `/search?medium=novel&sort=${encodeURIComponent(sort)}`,
        medium: "novel",
        items: items.map((work) => ({
          slug: work.slug,
          title: work.title,
          image: work.coverUrl ?? "",
          type: work.type,
          rating: work.rating ?? 0,
          views: String(work.viewCount),
          status: work.status,
          chapters: work.publishedChapterCount,
          latestChapter: null,
          medium: "novel",
        })),
      })));
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, []);

  return (
    <main id="main-content" className="main home-main">
      {failed && <p role="alert">Unable to load novels. Please try again.</p>}
      {!failed && shelves === null && <p role="status">Loading novels…</p>}
      {shelves?.length === 0 && <p>No novels are available yet.</p>}
      {shelves?.map((section, i) => (
        <div key={section.href} className="novel-home-section">
          <Shelf section={section} priority={i === 0} />
          {i === 0 && <SignupBanner />}
        </div>
      ))}
    </main>
  );
}
