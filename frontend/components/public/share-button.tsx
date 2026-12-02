"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";

type Status = "idle" | "copied" | "failed";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

export function ShareButton({ path, name }: {
  path: string;
  name: string;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function resetLater() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus("idle"), 2500);
  }
  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({ title: name, url });
        return;
      } catch (error) {
        if ((error as Error)?.name === "AbortError") return;
      }
    }
    const copied = await copyText(url);
    setStatus(copied ? "copied" : "failed");
    resetLater();
  }
  return <><button type="button" className="button secondary" onClick={share}>
    {status === "copied" ? <Check size={16} aria-hidden="true"/> : <Share2 size={16} aria-hidden="true"/>}
    {status === "copied" ? "Link copied" : status === "failed" ? "Copy failed" : "Share profile"}
  </button><span className="sr-only" role="status" aria-live="polite">{status === "copied" ? "Profile link copied to the clipboard." : status === "failed" ? "The profile link could not be copied." : ""}</span></>;
}
