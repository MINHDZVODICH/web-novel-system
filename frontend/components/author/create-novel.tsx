"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowLeft, Upload } from "lucide-react";
import { useLocalAccount } from "@/lib/local-account";
import {
  useAuthor,
  type Manuscript,
} from "./author-store";
import {
  WarningPicker,
  GenrePicker,
  useAuthorTask,
} from "./studio";
import { createNovel, getTaxonomies } from "@/features/author/api";
import { prepareCover, readLocalCover } from "@/features/media/cover";
import { WORK_LANGUAGES, type ContentRating, type WorkLanguage } from "@/features/author/models";

type Errors = Partial<
  Record<
    "title" | "description" | "genres" | "cover" | "planned" | "language",
    string
  >
>;

export function CreateNovel({ draftId }: { draftId?: string }) {
  const author = useAuthor(),
    { user } = useLocalAccount(),
    router = useRouter();
  const initial = author.mine.find(
    (b) => b.id === draftId && b.creationComplete === false,
  );
  const { busy, run } = useAuthorTask();
  const submitted = useRef(false),
    form = useRef<HTMLFormElement>(null),
    coverFile = useRef<File | null>(null);
  const [error, setError] = useState(""),
    [errors, setErrors] = useState<Errors>({});
  const [uploading, setUploading] = useState(false),
    [filename, setFilename] = useState("");
  const [book, setBook] = useState<Manuscript>(
    () =>
      initial || {
        id: "",
        owner: "",
        author: "",
        title: "",
        description: "",
        cover: "",
        genres: [],
        planned: 20,
        language: "English",
        visibility: "private",
        status: "draft",
        warning: "",
        warningTags: [],
        chapters: [],
        created: "",
        updated: "",
        version: 1,
        medium: "novel",
        declaredContentRating: "safe",
      },
  );

  function patch(change: Partial<Manuscript>) {
    author.clearError();
    setBook((b) => ({ ...b, ...change }));
    setError("");
    setErrors((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(change)) delete next[key as keyof Errors];
      return next;
    });
  }

  async function create() {
    if (submitted.current) return;
    const nextErrors: Errors = {};
    if (book.title.trim().length < 3 || book.title.length > 100)
      nextErrors.title = "Use a title of 3–100 characters.";
    if (book.description.trim().length < 30 || book.description.length > 500)
      nextErrors.description = "Write a synopsis of 30–500 characters.";
    if (!book.genres.length) nextErrors.genres = "Choose at least one genre.";
    if (!book.cover && !book.coverId && !coverFile.current)
      nextErrors.cover = "Choose a cover image.";
    if (
      !Number.isInteger(book.planned) ||
      book.planned < 1 ||
      book.planned > 200
    )
      nextErrors.planned = "Choose 1–200 planned chapters.";
    if (!book.language) nextErrors.language = "Choose a language.";
    setErrors(nextErrors);
    setError("");
    if (Object.keys(nextErrors).length) {
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }

    try {
      let coverId = book.coverId;
      if (!coverId && coverFile.current) {
        setUploading(true);
        const uploaded = await prepareCover(coverFile.current);
        coverId = uploaded.assetId;
        patch({ coverId });
      }

      if (!coverId) {
        setErrors((prev) => ({ ...prev, cover: "Choose a cover image." }));
        return;
      }

      let allTaxonomies = author.taxonomies;
      if (!allTaxonomies.length) {
        allTaxonomies = await getTaxonomies();
      }
      if (!allTaxonomies.length) {
        throw new Error("Taxonomies could not be loaded from server. Please retry.");
      }

      const genreIds = allTaxonomies
        .filter(
          (t) =>
            t.kind === "genre" &&
            book.genres.some(
              (g) => g.toLowerCase() === t.slug.toLowerCase() || g.toLowerCase() === t.name.toLowerCase(),
            ),
        )
        .map((t) => t.id);

      const warningIds = allTaxonomies
        .filter(
          (t) =>
            t.kind === "warning" &&
            (book.warningTags || []).some(
              (w) => w.toLowerCase() === t.slug.toLowerCase() || w.toLowerCase() === t.name.toLowerCase(),
            ),
        )
        .map((t) => t.id);

      if (!genreIds.length) {
        setErrors((prev) => ({ ...prev, genres: "Choose at least one valid genre." }));
        return;
      }

      const key = crypto.randomUUID();
      const declaredContentRating: ContentRating =
        book.declaredContentRating || "safe";

      const result = await createNovel(
        {
          title: book.title.trim(),
          synopsis: book.description.trim(),
          medium: "novel",
          language: book.language as WorkLanguage,
          coverId,
          genreIds,
          warningIds,
          declaredContentRating,
        },
        key,
      );

      submitted.current = true;
      await author.refresh();
      const warningParam = result.warnings?.length ? "&warning=duplicate-title" : "";
      router.push(`/author?notice=created&work=${result.work.id}${warningParam}`);
    } catch (e) {
      setError((e as Error).message || "Could not create novel. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  if (draftId && !initial)
    return (
      <section className="studio-empty">
        <h1>Draft unavailable</h1>
        <Link href="/author">My novels</Link>
      </section>
    );

  return (
    <>
      <Link className="studio-back" href="/author">
        <ArrowLeft size={15} />
        My novels
      </Link>
      <div className="studio-heading">
        <h1>Create novel</h1>
      </div>
      <form
        ref={form}
        className="studio-form studio-narrow studio-create-novel studio-novel-details"
        noValidate
        aria-busy={busy || uploading}
        onSubmit={(e) => {
          e.preventDefault();
          void run(create);
        }}
      >
        <fieldset className="studio-editor-fields" disabled={busy}>
          <label>
            Novel title
            <input
              aria-label="Novel title"
              maxLength={100}
              value={book.title}
              onChange={(e) => patch({ title: e.target.value })}
              aria-invalid={!!errors.title}
              aria-describedby="novel-title-help"
            />
            <small
              id="novel-title-help"
              className={errors.title ? "studio-field-error" : undefined}
            >
              {errors.title ||
                `${book.title.length}/100 characters · minimum 3`}
            </small>
          </label>
          <label>
            Synopsis
            <textarea
              aria-label="Synopsis"
              rows={6}
              maxLength={500}
              value={book.description}
              onChange={(e) => patch({ description: e.target.value })}
              aria-invalid={!!errors.description}
              aria-describedby="novel-synopsis-help"
            />
            <small
              id="novel-synopsis-help"
              className={errors.description ? "studio-field-error" : undefined}
            >
              {errors.description ||
                `${book.description.length}/500 characters · minimum 30`}
            </small>
          </label>
          <div className="studio-cover-control">
            <span>Cover</span>
            <div>
              {book.cover && <img src={book.cover} alt="Selected cover" />}
              <label className="button secondary studio-file-button">
                <Upload size={16} />
                {uploading
                  ? "Reading image…"
                  : book.cover
                    ? "Change cover"
                    : "Upload cover"}
                <input
                  aria-label="Upload cover"
                  type="file"
                  accept="image/png,image/jpeg"
                  disabled={busy || uploading}
                  aria-invalid={!!errors.cover}
                  aria-describedby="novel-cover-help"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploading(true);
                    try {
                      coverFile.current = file;
                      const local = await readLocalCover(file);
                      patch({ cover: local.previewDataUrl, coverId: undefined });
                      setFilename(file.name);
                    } catch (err) {
                      setErrors((previous) => ({
                        ...previous,
                        cover: (err as Error).message,
                      }));
                    } finally {
                      setUploading(false);
                      e.target.value = "";
                    }
                  }}
                />
              </label>
              {book.cover && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    coverFile.current = null;
                    patch({ cover: "", coverId: undefined });
                    setFilename("");
                  }}
                >
                  Remove cover
                </button>
              )}
            </div>
            {filename && <span className="studio-file-name">{filename}</span>}
            <small
              id="novel-cover-help"
              className={errors.cover ? "studio-field-error" : undefined}
            >
              {errors.cover || "JPG/PNG · up to 5 MB"}
            </small>
          </div>
          <label>
            Language
            <select
              value={book.language}
              onChange={(e) => patch({ language: e.target.value })}
            >
              {WORK_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </label>
          <WarningPicker
            value={book.warningTags || []}
            onChange={(warningTags) => patch({ warningTags })}
          />
          <div
            className="studio-create-genres"
            tabIndex={-1}
            aria-invalid={!!errors.genres}
            aria-describedby={errors.genres ? "novel-genre-error" : undefined}
          >
            <GenrePicker
              value={book.genres}
              onChange={(genres) => patch({ genres })}
            />
            {errors.genres && (
              <p
                id="novel-genre-error"
                className="studio-field-error"
                role="alert"
              >
                {errors.genres}
              </p>
            )}
          </div>
        </fieldset>
        {book.title &&
          author.mine.some(
            (b) =>
              b.id !== initial?.id &&
              b.title.trim().toLowerCase() === book.title.trim().toLowerCase(),
          ) && (
            <p className="studio-warning">
              You already have a novel with this title. Creating it will add a
              separate novel.
            </p>
          )}
        {initial && (
          <p className="muted">
            Your existing chapters will be preserved when you finish this older
            setup.
          </p>
        )}
        {error && (
          <p role="alert" className="studio-error">
            {error}
          </p>
        )}
        <div className="studio-form-footer">
          <Link className="button secondary" href="/author">
            Back to My novels
          </Link>
          <button
            className="button primary"
            disabled={
              busy ||
              uploading ||
              submitted.current ||
              author.taxonomiesLoading ||
              Boolean(author.taxonomiesError)
            }
          >
            {busy ? "Creating…" : "Create novel"}
          </button>
        </div>
      </form>
    </>
  );
}
