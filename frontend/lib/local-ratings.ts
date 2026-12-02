"use client";
import { useEffect, useState } from "react";

// One current score per local reader, rather than a fabricated catalog score.
export function useLocalRatings() {
  const [ratings, setRatings] = useState<
    Record<string, { average: number; count: number }>
  >({});
  useEffect(() => {
    const read = () => {
      const totals: Record<string, number[]> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)!;
        if (!key.startsWith("chikari-member:")) continue;
        try {
          const value = JSON.parse(localStorage.getItem(key) || "{}");
          const scores: Record<string, number> = {};
          for (const [target, entry] of Object.entries(value.bookmarks || {})) {
            const rating = (entry as { rating?: number })?.rating;
            if (
              target.startsWith("novel:local-") &&
              typeof rating === "number" &&
              rating >= 1 &&
              rating <= 10
            )
              scores[target] = rating;
          }
          for (const post of value.posts || []) {
            const match =
              typeof post.scope === "string" &&
              post.scope.match(/^\/novels\/(local-[a-f0-9-]+)(?:\/reviews)?$/);
            if (
              match &&
              post.kind === "review" &&
              typeof post.rating === "number" &&
              post.rating >= 1 &&
              post.rating <= 10
            ) {
              const target = "novel:" + match[1];
              scores[target] ??= post.rating;
            }
          }
          for (const [target, score] of Object.entries(scores))
            (totals[target] ??= []).push(score);
        } catch {
          /* An unreadable account contributes no invented rating. */
        }
      }
      setRatings(
        Object.fromEntries(
          Object.entries(totals).map(([key, scores]) => [
            key,
            {
              average: scores.reduce((a, b) => a + b, 0) / scores.length,
              count: scores.length,
            },
          ]),
        ),
      );
    };
    try {
      read();
    } catch {
      /* Storage may be unavailable. */
    }
    const refresh = () => {
      try {
        read();
      } catch {
        /* Keep the last valid scores. */
      }
    };
    window.addEventListener("storage", refresh);
    window.addEventListener("chikari-members", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("chikari-members", refresh);
    };
  }, []);
  return ratings;
}
