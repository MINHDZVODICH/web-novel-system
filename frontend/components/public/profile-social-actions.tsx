"use client";

import { useEffect, useState } from "react";
import { Ban, UserPlus } from "lucide-react";
import { ReportAction } from "../member/actions";
import { apiRequest } from "@/shared/api/client";

export async function findSocialUser(
  kind: "follows" | "blocks",
  matches: (user: { id: string; username: string }) => boolean,
  signal?: AbortSignal,
) {
  for (let page = 1; ; page += 1) {
    const { data, meta } = await apiRequest<{ id: string; username: string }[]>(`/me/${kind}`, {
      query: { page, limit: 100 },
      signal,
    });
    const match = data.find(matches);
    if (match || !meta.hasNext) return match;
  }
}

export function ProfileSocialActions({ id, username, locked }: { id: string; username: string; locked: boolean }) {
  const [state, setState] = useState<{ following: boolean; blocked: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const matches = (user: { id: string }) => user.id === id;
    void Promise.all([
      findSocialUser("follows", matches, controller.signal),
      findSocialUser("blocks", matches, controller.signal),
    ]).then(([follow, block]) => {
      if (!controller.signal.aborted) setState({ following: Boolean(follow), blocked: Boolean(block) });
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load relationship status.");
    });
    return () => controller.abort();
  }, [id]);

  async function toggle(kind: "follows" | "blocks") {
    if (busy || !state) return;
    const existing = kind === "follows" ? state.following : state.blocked;
    if (kind === "blocks" && !existing && !confirm(`Block ${username}?`)) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/me/${kind}/${encodeURIComponent(id)}`, existing
        ? { method: "DELETE" }
        : { method: "PUT", body: {} });
      setState(kind === "follows"
        ? { ...state, following: !existing }
        : { following: false, blocked: !existing });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not update relationship.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className="button secondary" aria-pressed={state?.following ?? false}
      disabled={busy || !state || state.blocked || locked} onClick={() => void toggle("follows")}>
      <UserPlus size={16} />{state?.following ? "Following" : "Follow"}
    </button>
    <button className="button secondary" aria-pressed={state?.blocked ?? false}
      disabled={busy || !state} onClick={() => void toggle("blocks")}>
      <Ban size={16} />{state?.blocked ? "Unblock" : "Block"}
    </button>
    {!locked && !state?.blocked && <ReportAction target={`user:${id}`} submit={(reason) =>
      apiRequest("/reports", { method: "POST", body: { target: { type: "user", id }, reason } })} />}
    {error && <p role="alert">{error}</p>}
  </>;
}
