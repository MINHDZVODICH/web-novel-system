"use client";

import { useEffect, useState } from "react";
import { usePreferences } from "@/components/preferences";
import { fetchPublicWork, publicWorkToBook } from "./public-catalog-adapter";
import type { Book } from "@/lib/public-data";

export function useAvailableNovels(slugs: string[]) {
  const { discovery } = usePreferences();
  const mode = discovery.ratings.some(rating => rating !== "safe") ? "all" : "safe";
  const requested = JSON.stringify([...new Set(slugs)]);
  const [result, setResult] = useState<{ mode: string; requested: string; books: Book[] | null }>();

  useEffect(() => {
    const candidates: string[] = JSON.parse(requested);
    let current = true;
    async function load() {
      const books: Book[] = [];
      try {
        for (let i = 0; i < candidates.length && current; i += 8) {
          const batch = await Promise.all(candidates.slice(i, i + 8).map(slug =>
            fetchPublicWork("novel", slug, mode)));
          books.push(...batch.flatMap(work => work ? [publicWorkToBook(work)] : []));
        }
        if (current) setResult({ mode, requested, books });
      } catch {
        if (current) setResult({ mode, requested, books: null });
      }
    }
    if (candidates.length) void load();
    return () => { current = false; };
  }, [mode, requested]);

  if (!slugs.length) return [];
  return result?.requested === requested && result.mode === mode ? result.books : undefined;
}
