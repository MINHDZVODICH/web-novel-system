"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useLocalAccount } from "@/lib/local-account";
import { ApiError, apiRequest } from "@/shared/api/client";
import type { components } from "@/shared/api/generated";
import { findAuthor, readingLists, type Person } from "@/lib/public-data";
import { ConnectionView, ProfileView, UserWorks } from "../public/people";
import { PublicLists } from "../public/lists";
import { useLocalProfile } from "./member-provider";
import { localReadingList } from "./lists";
import { useMemberCatalog } from "./library";
import { asBook, isPublic, useAuthor } from "../author/author-store";
import { SeriesCard } from "../shelves";
export function ProfileRoute({ person, username }: { person: Person | null; username: string }) {
  const { user, ready } = useLocalAccount();
  if (!ready) return <main className="main" role="status">Loading profile…</main>;

  const fallback = <LegacyProfileRoute person={person} username={username} />;
  return <ServerProfile key={`${user?.id ?? "guest"}:${user?.role ?? ""}:${username}`} username={username}
    admin={user?.role === "admin"} fallback={fallback} />;
}

type ServerProfileData = components["schemas"]["PublicUser"] &
  Partial<Pick<components["schemas"]["AdminUser"], "status">>;

function ServerProfile({ username, admin, fallback }: { username: string; admin: boolean; fallback: ReactNode }) {
  const router = useRouter();
  const [profile, setProfile] = useState<ServerProfileData>();
  const [error, setError] = useState<"missing" | "unavailable">();

  useEffect(() => {
    const controller = new AbortController();
    const path = admin ? "/admin/users/by-username" : "/profiles";
    apiRequest<ServerProfileData>(
      `${path}/${encodeURIComponent(username)}`,
      { signal: controller.signal },
    ).then(({ data }) => {
      if (!controller.signal.aborted) setProfile(data);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted)
        setError(error instanceof ApiError && error.status === 404 ? "missing" : "unavailable");
    });
    return () => controller.abort();
  }, [admin, username]);

  const canonical = profile?.username;
  useEffect(() => {
    if (canonical && canonical.toLowerCase() !== username.toLowerCase())
      router.replace(`/u/${encodeURIComponent(canonical)}`);
  }, [canonical, router, username]);

  if (error === "missing") return fallback;
  if (error) return <main className="main" role="alert">Could not load the profile.</main>;
  if (!profile) return <main className="main" role="status">Loading profile…</main>;

  return <ProfileView
    person={{
      username: profile.username,
      avatar: profile.avatarUrl ?? "",
      color: "",
      font: "",
      reputation: 0,
      followers: null,
      following: null,
      secondsRead: null,
      badges: [],
    }}
    directoryProfile={profile}
  />;
}

function LegacyProfileRoute({ person, username }: { person: Person | null; username: string }) {
  const target = useLocalProfile(username);
  if (!target.ready) return <main className="main">Loading profile…</main>;
  if (target.profile) return <ProfileView person={target.profile.person} localProfile={target.profile}/>;
  if (person) return <ProfileView person={person}/>;
  const author = findAuthor(username);
  if (author) {
    const totalChapters = author.works.reduce((sum, w) => sum + (w.chapters || 0), 0);
    const avgRating = author.works.filter(w => w.rating > 0).reduce((sum, w, _, arr) => sum + w.rating / arr.length, 0);
    const authorPerson: Person = {
      username: author.name,
      avatar: "/assets/public/avatars-26458-c4069c03e16743e9.webp",
      color: "#650c7d",
      colors: ["#410059", "#9b00de", "#540070"],
      angle: 250,
      font: "'Dancing Script', cursive",
      reputation: Math.round((avgRating || 8.8) * 1000),
      followers: 116,
      following: 45,
      secondsRead: totalChapters * 180 || 60591,
      badges: [
        { label: "Author", group: "role", icon: "BookOpen" },
        { label: "Popular", group: "reputation", icon: "Star" }
      ]
    };
    return <ProfileView person={authorPerson}/>;
  }
  return <main className="main" id="main-content"><h1>Profile not found</h1><Link href="/leaderboard">Browse readers</Link></main>;
}
export function ProfileCollectionRoute({ username, collection, person }: { username: string; collection: string; person: Person | null }) {
  const target = useLocalProfile(username), local = target.profile, author = useAuthor(), catalog = useMemberCatalog();
  if (!target.ready) return <main className="main">Loading collection…</main>;
  if (local && !local.own && !local.data.visibility["Public profile"]) return <main className="main"><h1>Private profile</h1></main>;
  if (collection === "works" && !local?.own)
    return <UserWorks key={username} username={username} name={local?.person.username || person?.username || findAuthor(username)?.name || username} />;
  if (!local && !person && !findAuthor(username)) return <main className="main"><h1>Profile not found</h1></main>;
  if (collection === "works") {
    if (!local) return null;
    if (!author.ready) return <main className="main">Loading works…</main>;
    const books = author.data.books.filter(book => book.owner === local.id && (local.own || isPublic(book)));
    return <main className="main" id="main-content"><Link href={`/u/${encodeURIComponent(local.person.username)}`}>← {local.person.username}</Link><h1 className="page-title">Works by <Link href={`/u/${encodeURIComponent(local.person.username)}`}>{local.person.username}</Link></h1>{author.error ? <p role="alert">{author.error}</p> : books.length ? <div className="shelf-grid">{books.map(book => <SeriesCard key={book.id} series={asBook(book)} label={isPublic(book) ? undefined : book.status === "draft" ? "Draft" : book.locked ? "In review" : book.visibility === "hidden" ? "Hidden" : "Private"}/>)}</div> : <p className="member-empty">No novels yet.</p>}</main>;
  }
  const name = local?.person.username || person?.username || findAuthor(username)?.name || username;
  const base = `/u/${encodeURIComponent(name)}`;
  if (["followers", "following"].includes(collection)) return <ConnectionView username={name} localProfile={local || undefined} kind={collection as "followers" | "following"}/>;
  const publicLists = readingLists.filter(item => (item.owner?.username || item.creator).toLowerCase() === name.toLowerCase());
  const lists = local ? [...publicLists, ...local.data.lists.filter(item => local.own || item.public).map(item => localReadingList(item, local.person, catalog))] : publicLists;
  return <PublicLists items={lists} back={{ href: base, label: name }}/>;
}
