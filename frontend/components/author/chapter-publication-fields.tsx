"use client";

import Link from "next/link";
import type { Chapter, Manuscript } from "./author-store";

export function ChapterPublicationFields({
  book,
  current,
  chapter,
  patch,
  busy,
  blocked,
  queued,
  later,
  setLater,
  accepted,
  setAccepted,
  error,
  setError,
}: {
  book: Manuscript;
  current?: Chapter;
  chapter: Chapter;
  patch: (value: Partial<Chapter>) => void;
  busy: boolean;
  blocked: boolean;
  queued: boolean;
  later: boolean;
  setLater: (later: boolean) => void;
  accepted: boolean;
  setAccepted: (accepted: boolean) => void;
  error: string;
  setError: (err: string) => void;
}) {
  const isScheduledOrQueued = queued || current?.state === "scheduled";

  return (
    <>
      <fieldset
        disabled={busy || blocked || queued}
        className="studio-editor-fields"
      >
        <label className="studio-checkbox">
          <input
            type="checkbox"
            checked={later}
            onChange={(e) => {
              setLater(e.target.checked);
              setError("");
            }}
          />
          <span>Publication time (optional)</span>
        </label>
        {later && (
          <>
            <label>
              Publication time
              <input
                type="datetime-local"
                value={chapter.scheduledAt}
                onChange={(e) => patch({ scheduledAt: e.target.value })}
              />
            </label>
            <p className="studio-local-note muted">
              Choose a future time. This browser publishes while the app is open,
              or catches up when reopened with your account. Publishing on time
              while the browser is closed requires a server scheduler.
            </p>
          </>
        )}
        <label className="studio-checkbox">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
          />
          <span>
            I have read the{" "}
            <Link href="/rules" target="_blank" className="inline-link">
              content guidelines
            </Link>{" "}
            and have the right to publish this chapter.{" "}
            <strong>(Required to publish)</strong>
          </span>
        </label>
      </fieldset>

      {error && (
        <p role="alert" className="studio-error">
          {error}
        </p>
      )}

      <div className="studio-form-footer">
        <Link className="button secondary" href={`/author/works/${book.id}`}>
          Back to novel
        </Link>
        <button
          className="button primary"
          disabled={busy || blocked || (!isScheduledOrQueued && !accepted)}
        >
          {busy
            ? "Saving…"
            : isScheduledOrQueued
              ? "Cancel scheduled publication"
              : later
                ? "Publish later"
                : "Publish chapter"}
        </button>
      </div>
    </>
  );
}
