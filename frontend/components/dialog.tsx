"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
export function Dialog({ open, onClose, title, children, className = "", modal = true }: {
    open: boolean;
    onClose: () => void;
    title: string;
    children: ReactNode;
    className?: string;
    modal?: boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const element = ref.current;
        if (open && element) {
            if (element.open) element.close();
            if (modal) element.showModal();
            else element.show();
        }
        if (!open && element?.open)
            element.close();
    }, [open, modal]);
    return <dialog ref={ref} className={`dialog ${className}`} aria-label={title} onCancel={onClose} onClick={e => { if (e.target === ref.current)
        onClose(); }}>
    <div className="dialog-inner">
      <button className="icon-button dialog-close" onClick={onClose} aria-label="Close"><X size={20}/></button>
      {children}
    </div>
  </dialog>;
}
