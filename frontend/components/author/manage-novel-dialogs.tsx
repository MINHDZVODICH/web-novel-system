"use client";

import { Dialog } from "../dialog";
import type { Manuscript } from "./author-store";

export function ManageNovelDialogs({
  modal,
  setModal,
  busy,
  book,
  status,
  setStatus,
  confirming,
  setConfirming,
  skipWarning,
  setSkipWarning,
  saveStatus,
  chooseStatus,
  onDelete,
  authorError,
  run,
  clearAuthorError,
}: {
  modal: "" | "status" | "delete";
  setModal: (m: "" | "status" | "delete") => void;
  busy: boolean;
  book: Manuscript;
  status: Manuscript["status"];
  setStatus: (s: Manuscript["status"]) => void;
  confirming: boolean;
  setConfirming: (c: boolean) => void;
  skipWarning: boolean;
  setSkipWarning: (s: boolean) => void;
  saveStatus: () => void;
  chooseStatus: () => void;
  onDelete: () => void;
  authorError?: string;
  run: (task: () => unknown | Promise<unknown>) => Promise<void>;
  clearAuthorError: () => void;
}) {
  return (
    <Dialog
      open={!!modal}
      onClose={() => {
        if (!busy) setModal("");
      }}
      title={modal === "delete" ? "Delete novel" : "Change status"}
      className="studio-dialog"
    >
      {modal === "delete" ? (
        <>
          <h2>Delete “{book.title || "Untitled draft"}”?</h2>
          <p>
            This permanently deletes the novel, all chapters and related
            browser data. This cannot be undone.
          </p>
          <div className="studio-actions">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setModal("")}
            >
              Cancel
            </button>
            <button
              className="button studio-danger"
              disabled={busy}
              onClick={() => void run(onDelete)}
            >
              {busy ? "Deleting…" : "Delete novel"}
            </button>
          </div>
        </>
      ) : (
        modal === "status" && (
          <>
            <h2>
              {confirming
                ? `Change to ${status === "completed" ? "Completed" : "Hiatus"}?`
                : "Publishing status"}
            </h2>
            {confirming ? (
              <>
                <p>
                  {status === "completed"
                    ? "Readers will see this novel as completed. You can still edit published chapters, but must reopen it as Ongoing before adding chapters."
                    : "This novel will leave new recommendations. Readers can still find and read its published chapters."}
                </p>
                <label className="studio-checkbox">
                  <input
                    type="checkbox"
                    checked={skipWarning}
                    onChange={(e) => setSkipWarning(e.target.checked)}
                  />
                  <span>Don’t show this warning again</span>
                </label>
              </>
            ) : (
              <fieldset className="studio-status-options">
                <legend className="sr-only">New status</legend>
                {(
                  [
                    [
                      "releasing",
                      "Ongoing",
                      "The story is still being written.",
                    ],
                    [
                      "completed",
                      "Completed",
                      "The story has reached its ending.",
                    ],
                    ["hiatus", "Hiatus", "Writing is paused for now."],
                  ] as const
                ).map(([value, label, description]) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="publishing-status"
                      checked={status === value}
                      onChange={() => {
                        setStatus(value);
                        setSkipWarning(false);
                        clearAuthorError();
                      }}
                    />
                    <span>
                      <strong>
                        {label}
                        {book.status === value ? " · Current" : ""}
                      </strong>
                      <small>{description}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <div className="studio-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() =>
                  confirming ? setConfirming(false) : setModal("")
                }
              >
                {confirming ? "Back" : "Cancel"}
              </button>
              <button
                className="button primary"
                disabled={busy}
                onClick={() =>
                  void run(confirming ? saveStatus : chooseStatus)
                }
              >
                {busy ? "Saving…" : "Confirm"}
              </button>
            </div>
          </>
        )
      )}
      {!!modal && authorError && (
        <p role="alert" className="studio-error">
          {authorError}
        </p>
      )}
    </Dialog>
  );
}
