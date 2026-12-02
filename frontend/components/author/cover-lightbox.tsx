"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export function CoverLightbox({
  open,
  onClose,
  src,
  title,
}: {
  open: boolean;
  onClose: () => void;
  src: string;
  title: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="studio-cover-lightbox"
      aria-label="Enlarged cover"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="studio-cover-lightbox-frame">
        <img
          src={src || undefined}
          alt={title ? `Cover of ${title}` : "Novel cover"}
        />
        <button
          type="button"
          autoFocus
          className="icon-button studio-cover-lightbox-close"
          aria-label="Close enlarged cover"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
    </dialog>
  );
}
