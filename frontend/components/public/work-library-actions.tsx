"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bookmark, Check, ChevronDown, Star } from "lucide-react";
import { useLocalAccount } from "@/lib/local-account";
import { ApiError, apiRequest } from "@/shared/api/client";
import { Dialog } from "../dialog";
import { statuses } from "../member/member-provider";

export type WorkInteraction = {
  bookmarked: boolean;
  status: string | null;
  rating: number | null;
  version: number;
};

export function useWorkInteraction(workId?: string) {
  const { user } = useLocalAccount();
  const identity = user && workId ? `${user.id}:${workId}` : null;
  const [entry, setEntry] = useState<{ identity: string; data: WorkInteraction } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const state = entry?.identity === identity ? entry?.data : undefined;

  useEffect(() => {
    if (!identity || !workId) return;
    const controller = new AbortController();
    setError("");
    apiRequest<WorkInteraction>(`/me/work-interactions/${workId}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setEntry({ identity, data }); })
      .catch(() => { if (!controller.signal.aborted) setError("Unable to load reading preferences."); });
    return () => controller.abort();
  }, [identity, workId, retry]);

  async function change(rating?: number | null, status?: string) {
    if (!identity || !workId || !state || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await apiRequest<WorkInteraction>(`/me/${rating === undefined ? "bookmarks" : "ratings"}/${workId}`, {
        method: rating === undefined && !status && state.bookmarked ? "DELETE" : "PUT",
        skipAuthRefresh: true,
        body: { expectedVersion: state.version, rating, status },
      });
      setEntry({ identity, data });
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setEntry(null);
        setRetry((value) => value + 1);
      } else {
        setError("Unable to save reading preferences. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }
  return { user, state, busy, error, change };
}

export function WorkLibraryActions({ workId, onMutated }: { workId: string; onMutated?: () => void }) {
  const { user, state, busy, error, change } = useWorkInteraction(workId);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [rating, setRating] = useState("");
  async function saveRating(value: number | null) {
    if (await change(value)) {
      setRatingOpen(false);
      onMutated?.();
    }
  }
  async function saveBookmark(status?: string) {
    if (await change(undefined, status)) {
      setBookmarkOpen(false);
      onMutated?.();
    }
  }
  return <>
    <button className="button secondary" type="button" aria-label="Bookmark" aria-haspopup="dialog" aria-expanded={bookmarkOpen}
      onClick={() => setBookmarkOpen(true)}>
      <span className="detail-action-label"><Bookmark size={16} fill={state?.bookmarked ? "currentColor" : "none"} />
        {statuses.find((status) => status.toLowerCase() === state?.status) ?? "Bookmark"}</span>
      <ChevronDown size={16} />
    </button>
    <Dialog open={bookmarkOpen} onClose={() => setBookmarkOpen(false)} title="Bookmark status">
      <h2>Bookmark status</h2>
      {user ? <div className="member-choice-list">
        {statuses.map((status) => <button key={status} type="button" disabled={!state || busy}
          onClick={() => void saveBookmark(status.toLowerCase())}>
          {status}{state?.status === status.toLowerCase() && <Check size={16} />}
        </button>)}
        {state?.bookmarked && <button type="button" disabled={busy} onClick={() => void saveBookmark()}>Remove bookmark</button>}
        {error && <p role="alert">{error}</p>}
      </div> : <p><Link href="/login">Log in</Link> to manage reading status.</p>}
    </Dialog>
    <button type="button" className="button secondary detail-rate" aria-label="Rate this story"
      onClick={() => { setRating(String(state?.rating ?? "")); setRatingOpen(true); }}>
      <Star size={16} /> {state?.rating ?? "Rate"}
    </button>
    <Dialog open={ratingOpen} onClose={() => setRatingOpen(false)} title="Rate this work">
      <h2>Rate this work</h2>
      {user ? <form className="member-form" onSubmit={(event) => { event.preventDefault(); void saveRating(Number(rating)); }}>
        <label>Rating / 10<input aria-label="Rating" type="number" min={1} max={10} step={0.1} required
          value={rating} onChange={(event) => setRating(event.target.value)} /></label>
        <button type="submit" className="button primary" disabled={!state || busy}>Save rating</button>
        {state?.rating != null && <button type="button" className="button secondary" disabled={busy} onClick={() => void saveRating(null)}>Clear rating</button>}
        {error && <p role="alert">{error}</p>}
      </form> : <Link href="/login">Log in to rate</Link>}
    </Dialog>
    {error && !ratingOpen && !bookmarkOpen && <p role="alert">{error}</p>}
  </>;
}
