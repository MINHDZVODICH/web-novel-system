"use client";

import Link from "next/link";
import { Eye, EyeOff, Trash2, Upload } from "lucide-react";
import { publishedChapters, type Manuscript } from "./author-store";
import { GenrePicker, WarningPicker } from "./studio";
import { WORK_LANGUAGES } from "@/features/author/models";

export function ManageDetailsTab({
  book,
  edit,
  patch,
  genres,
  setGenres,
  setDirty,
  error,
  setError,
  busy,
  run,
  saveDetails,
  setCoverOpen,
  uploading,
  filename,
  onChooseCover,
  onOpenStatusModal,
  onOpenDeleteModal,
  toggleVisibility,
}: {
  book: Manuscript;
  edit: Manuscript;
  patch: (value: Partial<Manuscript>) => void;
  genres: string[];
  setGenres: (g: string[]) => void;
  setDirty: (d: boolean) => void;
  error: string;
  setError: (err: string) => void;
  busy: boolean;
  run: (task: () => unknown | Promise<unknown>) => Promise<void>;
  saveDetails: () => void;
  setCoverOpen: (open: boolean) => void;
  uploading: boolean;
  filename: string;
  onChooseCover: (file: File) => Promise<void>;
  onOpenStatusModal: () => void;
  onOpenDeleteModal: () => void;
  toggleVisibility: () => void;
}) {
  return (
    <>
      <form
        className="studio-form studio-narrow studio-novel-details"
        onSubmit={(e) => {
          e.preventDefault();
          void run(saveDetails);
        }}
      >
        <label>
          Novel title
          <input
            maxLength={100}
            value={edit.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label>
          Synopsis
          <textarea
            rows={6}
            maxLength={500}
            value={edit.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
          <small>{edit.description.length}/500 characters</small>
        </label>
        <div className="studio-cover-control">
          <span>Cover</span>
          <div>
            {edit.cover && (
              <button
                type="button"
                className="studio-cover-thumb-button"
                aria-label="Enlarge cover"
                onClick={() => setCoverOpen(true)}
              >
                <img src={edit.cover} alt="" />
              </button>
            )}
            <label className="button secondary studio-file-button">
              <Upload size={16} />
              {uploading ? "Reading image…" : "Change cover"}
              <input
                aria-label="Change cover"
                type="file"
                accept="image/png,image/jpeg"
                disabled={busy || uploading}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void onChooseCover(file);
                }}
              />
            </label>
          </div>
          {filename && <span className="studio-file-name">{filename}</span>}
          <small>JPG/PNG · up to 5 MB</small>
        </div>
        <label>
          Language
          <select
            value={edit.language}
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
          value={edit.warningTags || []}
          onChange={(warningTags) => patch({ warningTags })}
        />
        {edit.warning && edit.warningTags === undefined && (
          <p className="muted">
            This novel has a legacy warning. Choose standardized tags before
            saving to replace it.
          </p>
        )}
        <GenrePicker
          value={genres}
          onChange={(v) => {
            setGenres(v);
            setDirty(true);
            setError("");
          }}
        />
        {error && (
          <p role="alert" className="studio-error">
            {error}
          </p>
        )}
        <div className="studio-actions">
          <Link className="button secondary" href={`/author/works/${book.id}/novel-preview`}>
            Preview
          </Link>
          <button className="button primary" disabled={busy || uploading}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
      <section
        className="studio-management studio-narrow studio-novel-details"
        aria-label="Novel actions"
      >
        <h2>Actions</h2>
        <div>
          <section>
            <h3>Publishing status</h3>
            <p>
              {publishedChapters(book).length
                ? "Keep readers informed about your story."
                : "Draft until the first chapter is published."}
            </p>
          </section>
          <button
            className="button secondary"
            disabled={busy || !publishedChapters(book).length}
            onClick={onOpenStatusModal}
          >
            Change status
          </button>
        </div>
        <div>
          <section>
            <h3>Visibility</h3>
            <p>
              {book.status === "draft"
                ? "Private while Draft. Visibility unlocks when the first chapter is published."
                : book.visibility === "hidden"
                  ? "Hidden from other readers. Showing it makes published chapters available; drafts stay private."
                  : "Public when chapters are published. Hide it to remove access for other readers without deleting your work."}
            </p>
          </section>
          <button
            className="button secondary"
            disabled={busy || book.status === "draft"}
            onClick={toggleVisibility}
          >
            {book.visibility === "public" ? (
              <EyeOff size={15} />
            ) : (
              <Eye size={15} />
            )}{" "}
            {book.status === "draft"
              ? "Private"
              : book.visibility === "public"
                ? "Hide novel"
                : "Show novel"}
          </button>
        </div>
        <div>
          <section>
            <h3>Delete novel</h3>
            <p>
              Permanently delete this novel, its chapters and related browser
              data.
            </p>
          </section>
          <button
            className="button studio-danger"
            disabled={busy}
            onClick={onOpenDeleteModal}
          >
            <Trash2 size={15} />
            Delete novel
          </button>
        </div>
      </section>
    </>
  );
}
