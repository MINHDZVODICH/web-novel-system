"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { accountId, useLocalAccount } from "@/lib/local-account";
import { type ChapterContent } from "@/lib/chapter-versions";
import { ReaderView } from "../public/reader";
import { asBook, useAuthor } from "./author-store";
export function ChapterPreview({ id }: { id: string }) {
  const author = useAuthor(),
    { user } = useLocalAccount();
  const book = author.mine.find((b) => b.id === id);
  const [editorHref, setEditorHref] = useState(`/author/works/${id}`);
  const [content, setContent] = useState<ChapterContent | null>(null),
    [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const token = new URLSearchParams(location.search).get("token");
      const raw =
        sessionStorage.getItem("novelverse-chapter-preview:" + token) ||
        sessionStorage.getItem("chikari-chapter-preview:" + token);
      if (raw && book && user) {
        const value = JSON.parse(raw);
        if (
          value.bookId === id &&
          value.owner === accountId(user) &&
          typeof value.chapter?.body === "string" &&
          typeof value.chapter?.title === "string" &&
          Number.isInteger(value.chapter?.number)
        ) {
          setContent(value.chapter);
          if (
            typeof value.editorHref === "string" &&
            value.editorHref.startsWith(`/author/works/${id}/write`)
          )
            setEditorHref(value.editorHref);
        }
      }
    } catch {
      /* Show recovery link when the snapshot is unavailable. */
    }
    setReady(true);
  }, [book?.id, user?.id, id]);
  const back = `/author/works/${id}`;
  if (!ready)
    return (
      <main id="main-content" className="main">
        <p role="status">Loading preview…</p>
      </main>
    );
  if (!book || !content || book.locked)
    return (
      <main id="main-content" className="main">
        <h1>Preview unavailable</h1>
        <p>Return to the editor and open Preview again.</p>
        <Link href={back}>Back to novel</Link>
      </main>
    );
  return (
    <ReaderView
      book={asBook(book)}
      previewOnly
      backHref={editorHref}
      chapterChoices={[{ ...content, created: "", age: "" }]}
      chapter={{
        medium: "novel",
        slug: id,
        seriesTitle: book.title,
        title: content.title || "Untitled chapter",
        number: content.number,
        prev: null,
        next: null,
        latest: content.number,
        pages: [],
        pageCount: 0,
        preview: false,
        referenceLayout: true,
        paragraphs: content.body.split(/\n+/).filter(Boolean),
        comments: [],
      }}
    />
  );
}
