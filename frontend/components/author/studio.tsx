"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useRef, type ReactNode } from "react";
import {
  BookOpen,
  PenLine,
  ZoomIn,
} from "lucide-react";
import { CoverLightbox } from "./cover-lightbox";
import { MemberSidebar, MemberGate } from "../member/member-shell";
import {
  warningText,
  useAuthor,
  type Manuscript,
} from "./author-store";

export { AuthorLibrary } from "./author-library";
export { RelativeTime } from "./relative-time";

export function AuthorLayout({ children }: { children: ReactNode }) {
  const author = useAuthor();
  const path = usePathname();
  if (
    /^\/author\/works\/[^/]+\/(?:novel-preview|preview)$/.test(path) &&
    author.ready &&
    author.enabled
  )
    return <MemberGate>{children}</MemberGate>;
  return (
    <MemberGate>
      <main id="main-content" className="main member-layout studio-layout">
        <MemberSidebar />
        <div className="studio-content">
          {!author.ready ? (
            <p role="status">Loading your novels…</p>
          ) : !author.enabled ? (
            <AuthorWelcome />
          ) : (
            children
          )}
          {author.error && (
            <p role="alert" className="studio-error">
              Could not save changes. {author.error}
            </p>
          )}
        </div>
      </main>
    </MemberGate>
  );
}

function AuthorWelcome() {
  const author = useAuthor();
  const [enabling, setEnabling] = useState(false);
  const [error, setError] = useState("");

  const handleEnable = async () => {
    setEnabling(true);
    setError("");
    try {
      const ok = await author.enable();
      if (!ok) {
        setError(author.error || "Could not enable My novels.");
      }
    } catch (e) {
      setError((e as Error).message || "Could not enable My novels.");
    } finally {
      setEnabling(false);
    }
  };

  return (
    <section className="studio-welcome">
      <PenLine size={34} />
      <h1>A place for your next story.</h1>
      <p>
        Keep your drafts together, publish chapters and share your novel with
        readers.
      </p>
      <ul>
        <li>Create a novel with its own cover, synopsis and genres.</li>
        <li>Draft at your pace, then preview exactly what readers will see.</li>
        <li>Manage publication, visibility and your chapter library.</li>
      </ul>
      <button
        className="button primary"
        disabled={enabling}
        onClick={() => void handleEnable()}
      >
        {enabling ? "Enabling…" : "Enable My novels"}
      </button>
      {error && (
        <p role="alert" className="studio-error">
          {error}
        </p>
      )}
      <p className="muted studio-local-note">
        Your stories are stored and published securely on the server. Your reader
        account and library stay available.
      </p>
    </section>
  );
}

export function Status({ book }: { book: Manuscript }) {
  return (
    <span className={`studio-status state-${book.status}`}>
      <span className="studio-status-indicator" aria-hidden="true" />
      {book.locked
        ? "Locked for review"
        : book.status === "releasing"
          ? "Ongoing"
          : book.status === "hiatus"
            ? "On hiatus"
            : book.status === "completed"
              ? "Completed"
              : "Draft"}
    </span>
  );
}

export function NovelPreview({
  book,
}: {
  book: Pick<Manuscript, "title" | "cover" | "description" | "genres"> & {
    warningTags?: string[];
  };
}) {
  const author = useAuthor();
  const [enlarged, setEnlarged] = useState(false);
  return (
    <aside className="studio-preview" aria-label="Novel preview">
      <h2>Novel preview</h2>
      {book.cover ? (
        <button
          type="button"
          className="studio-preview-cover studio-preview-cover-button"
          aria-label="Enlarge cover"
          onClick={() => setEnlarged(true)}
        >
          <img src={book.cover} alt="Cover preview" />
          <ZoomIn className="studio-cover-zoom" size={24} aria-hidden="true" />
        </button>
      ) : (
        <div className="studio-preview-cover">
          <BookOpen size={42} />
        </div>
      )}
      <CoverLightbox
        open={enlarged && !!book.cover}
        onClose={() => setEnlarged(false)}
        src={book.cover}
        title={book.title}
      />
      <h3>{book.title || "Your novel title"}</h3>
      <div className="studio-tags">
        {book.genres.map((g) => (
          <span key={g}>
            {author.taxonomies.find((t) => t.kind === "genre" && t.slug === g)
              ?.name || g}
          </span>
        ))}
      </div>
      <p>
        {book.description ||
          "Your synopsis will appear here. Give readers a reason to turn the first page."}
      </p>
      {!!book.warningTags?.length && (
        <p className="studio-preview-warning">
          {warningText(book.warningTags, author.taxonomies)}
        </p>
      )}
    </aside>
  );
}

export function WarningPicker({
  value,
  onChange,
}: {
  value: readonly string[];
  onChange: (value: string[]) => void;
}) {
  const author = useAuthor();
  const warnings = author.taxonomies
    .filter((t) => t.kind === "warning")
    .map((t) => ({ id: t.slug, label: t.name }));

  return (
    <fieldset className="studio-genres">
      <legend>Content warnings</legend>
      <button
        type="button"
        className="text-button"
        onClick={() => onChange([])}
      >
        Clear warnings
      </button>
      {author.taxonomiesLoading ? (
        <p className="muted">Loading content warnings from server…</p>
      ) : author.taxonomiesError ? (
        <p className="studio-field-error" role="alert">{author.taxonomiesError}</p>
      ) : !warnings.length ? (
        <p className="muted">No content warnings available.</p>
      ) : (
        <div>
          {warnings.map((w) => (
            <label key={w.id}>
              <input
                type="checkbox"
                checked={value.includes(w.id)}
                onChange={() =>
                  onChange(
                    value.includes(w.id)
                      ? value.filter((v) => v !== w.id)
                      : [...value, w.id],
                  )
                }
              />
              {w.label}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function GenrePicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const author = useAuthor();
  const genres = author.taxonomies
    .filter((t) => t.kind === "genre")
    .map((t) => ({ slug: t.slug, name: t.name }));

  return (
    <fieldset className="studio-genres">
      <legend>Genres</legend>
      <button
        type="button"
        className="text-button"
        onClick={() => onChange([])}
      >
        Clear all genres
      </button>
      {author.taxonomiesLoading ? (
        <p className="muted">Loading genres from server…</p>
      ) : author.taxonomiesError ? (
        <p className="studio-field-error" role="alert">{author.taxonomiesError}</p>
      ) : !genres.length ? (
        <p className="studio-field-error" role="alert">No genres available from server.</p>
      ) : (
        <div>
          {genres.map((g) => (
            <label key={g.slug}>
              <input
                type="checkbox"
                checked={value.includes(g.slug)}
                onChange={() =>
                  onChange(
                    value.includes(g.slug)
                      ? value.filter((v) => v !== g.slug)
                      : [...value, g.slug],
                  )
                }
              />
              {g.name}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function Steps({ labels, step }: { labels: string[]; step: number }) {
  return (
    <ol className="studio-steps" aria-label="Progress">
      {labels.map((label, i) => (
        <li
          key={label}
          aria-current={step === i ? "step" : undefined}
          className={i < step ? "done" : ""}
        >
          <span>{i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

export function Conditions({ items }: { items: [string, boolean][] }) {
  return (
    <details className="studio-conditions" open>
      <summary>Requirements</summary>
      <ul>
        {items.map(([label, met], i) => (
          <li key={label} data-met={met}>
            <span>C{i + 1}</span>
            <span>{label}</span>
            <strong>{met ? "Ready" : "Needed"}</strong>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function useAuthorTask() {
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  async function run(task: () => unknown | Promise<unknown>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      await task();
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}

export function LockedNovel({ id }: { id: string }) {
  return (
    <section className="studio-empty">
      <h1>Novel locked for review</h1>
      <p>
        This novel is temporarily locked for content review. Contact an
        administrator.
      </p>
      <Link href="/author">My novels</Link>
    </section>
  );
}
