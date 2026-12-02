"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useSession } from "@/shared/auth/session-provider";

export function AdminGate({ children }: { children: ReactNode }) {
  const { status, user, refresh } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (status === "guest") router.replace("/login?next=" + encodeURIComponent(pathname));
  }, [status, pathname, router]);

  if (status === "unavailable") {
    return (
      <main className="main" id="main-content" lang="en">
        <h1>Service unavailable</h1>
        <p className="muted" role="alert">Unable to verify your session right now. Please try again.</p>
        <button type="button" className="button secondary" onClick={() => void refresh().catch(() => {})}>
          Retry
        </button>
      </main>
    );
  }
  if (status === "loading" || !user) return <main className="main" id="main-content" lang="en"><p role="status">Checking your account…</p></main>;
  if (user.role !== "admin") return <main className="main" id="main-content" lang="en"><h1>Access denied</h1><p className="muted">This page is for administrators only.</p><Link className="button secondary" href="/">Back to home</Link></main>;
  return children;
}
