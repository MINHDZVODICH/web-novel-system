"use client";
import { useAuthor } from "../author/author-store";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { MEMBER_SIDEBAR_SECTIONS } from "@/lib/hci-tokens";
import { normalizeMediaUrl } from "@/features/catalog/public-catalog-adapter";
import { accountId, findLocalAccount, readAccount, readCredentials, useLocalAccount } from "@/lib/local-account";
import { demoProfile, library, people, type Comment, type Person } from "@/lib/public-data";
import { apiRequest } from "@/shared/api/client";
import type { components } from "@/shared/api/generated";

export const statuses = ["Planning", "Reading", "Rereading", "Paused", "Completed", "Dropped"] as const;
export type BookmarkStatus = typeof statuses[number];
export type MemberList = { id: number; title: string; description: string; public: boolean; keys: string[]; created: string };
export type MemberPost = { id: number; scope: string; kind: "comment" | "post" | "review" | "chat"; body: string; title: string; rating: number | null; parentId?: number; created: string; edited?: boolean; attachment?: string; tags?: string[] };
export type MemberNotification = { id: number; type: string; text: string; read: boolean; href: string; created: string };
export type MemberState = {
  bookmarks: Record<string, { status: BookmarkStatus; rating: number | null; updated: string }>;
  lists: MemberList[]; posts: MemberPost[]; votes: Record<string, number>; saved: string[];
  followed: string[]; boards: string[]; blocked: string[];
  bio: string; avatar: string; banner: string; readingSeconds: Record<string, number>;
  visibility: Record<string, boolean>; notificationPrefs: Record<string, boolean>; autoReading: string;
  customization: { color: string; font: string; shape: string; card: string; colorStyle: string; ring: boolean; buttonFill: string; buttonOutline: string };
  notifications: MemberNotification[];
  conversations: { id: number; title: string; usernames: string[] }[];
  clubs: { id: number; title: string; book: string; batch: number; hours: number; vote: boolean; releases: boolean }[];
  requests: string[]; reports: { target: string; reason: string; created: string }[];
  connection: boolean; access: boolean; otherDevices: boolean;
};
export const notificationNames = ["Comment Replies", "Wall Posts", "Comment Mentions", "Likes", "Dislikes", "New Followers", "Direct Messages", "Posts From People You Follow", "Reviews From People You Follow", "Posts In Categories You Follow", "List Saves", "Allow direct messages", "Allow group chat invites", "New Chapters"];
export const visibilityNames = ["Public profile", "Show comments", "Show posts", "Show statistics", "Show manga types", "Show genres", "Show reading log", "Enable wall"];
export const memberLinks = MEMBER_SIDEBAR_SECTIONS.flatMap<readonly [string, string, LucideIcon]>(section => section.links);
/** One demo notification per filterable type, newest first. */
export function sampleNotifications(now = Date.now()): MemberNotification[] {
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const minute = 60_000, hour = 60 * minute, day = 24 * hour;
  return [
    { id: 900001, type: "New chapters", text: "Lord of the Mysteries chapter 1433 is now available.", read: false, href: "/novels/lord-of-the-mysteries", created: ago(4 * minute) },
    { id: 900002, type: "Comment replies", text: "Joyboy00766 replied to your comment on The Boxer chapter 1.", read: false, href: "/series/the-boxer/1", created: ago(26 * minute) },
    { id: 900003, type: "Mentions", text: "Thecheese mentioned you in a comment on The Boxer chapter 1.", read: false, href: "/series/the-boxer/1", created: ago(2 * hour) },
    { id: 900004, type: "Likes", text: "Lelouch liked your comment on The Horizon.", read: true, href: "/series/the-horizon", created: ago(7 * hour) },
    { id: 900005, type: "New followers", text: "Nexy started following you.", read: false, href: "/u/Nexy", created: ago(1 * day) },
    { id: 900006, type: "List saves", text: "HONEYPIE saved your list \"Favorites\".", read: true, href: "/profile/lists", created: ago(2 * day) },
    { id: 900007, type: "Dislikes", text: "SPECTATOR disliked your comment on FOG LAND.", read: true, href: "/series/fog-land", created: ago(5 * day) },
  ];
}
export function initialMember(): MemberState {
  return { bookmarks: {}, lists: [], posts: [], votes: {}, saved: [], followed: [], boards: [], blocked: [], readingSeconds: {}, bio: "", avatar: "", banner: "", visibility: Object.fromEntries(visibilityNames.map(n => [n, true])), notificationPrefs: Object.fromEntries(notificationNames.map(n => [n, true])), autoReading: "When bookmarked", customization: { color: "#d5deeb", font: "", shape: "Circle", card: "Default", colorStyle: "Solid color", ring: false, buttonFill: "", buttonOutline: "" }, notifications: sampleNotifications(), conversations: [], clubs: [], requests: [], reports: [], connection: false, access: false, otherDevices: true };
}
const sampleNotificationIds = new Set(sampleNotifications().map(n => n.id));
const sampleCleanupKey = "chikari-sample-notifications-cleaned:v1";
const catalogKeys = new Set(library.map(b => b.medium === "novel" ? "novel:" + b.slug : b.slug));
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown) => Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s.length <= 500).slice(0, 5000) : [];
export function safeMedia(src: unknown): src is string { return typeof src === "string" && (src.startsWith("/assets/") || /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(src)) && src.length <= 7_000_000; }
function restore(raw: unknown, keys: Set<string>): MemberState {
  const base = initialMember();
  if (!record(raw)) throw Error("Invalid member data");
  for (const key of ["saved", "followed", "boards", "blocked", "requests"] as const) base[key] = strings(raw[key]);
  if (record(raw.bookmarks)) for (const [key, v] of Object.entries(raw.bookmarks)) if (keys.has(key) && record(v) && statuses.includes(v.status as BookmarkStatus)) base.bookmarks[key] = { status: v.status as BookmarkStatus, rating: typeof v.rating === "number" && v.rating >= 1 && v.rating <= 10 ? v.rating : null, updated: typeof v.updated === "string" ? v.updated : "" };
  if (Array.isArray(raw.lists)) base.lists = raw.lists.filter((v): v is MemberList => record(v) && Number.isSafeInteger(v.id) && typeof v.title === "string" && v.title.length <= 150 && typeof v.description === "string" && v.description.length <= 2500 && typeof v.public === "boolean" && Array.isArray(v.keys) && typeof v.created === "string").slice(0, 500).map(v => ({ ...v, keys: strings(v.keys).filter(k => keys.has(k)) }));
  if (Array.isArray(raw.posts)) base.posts = raw.posts.filter((v): v is MemberPost => record(v) && Number.isSafeInteger(v.id) && typeof v.scope === "string" && ["comment", "post", "review", "chat"].includes(String(v.kind)) && typeof v.body === "string" && v.body.length <= 10000 && typeof v.title === "string" && typeof v.created === "string" && (v.rating === null || typeof v.rating === "number" && v.rating >= 1 && v.rating <= 10) && (v.parentId == null || Number.isSafeInteger(v.parentId))).slice(0, 5000).map(v => ({ ...v, attachment: safeMedia(v.attachment) ? v.attachment : undefined, tags: strings(v.tags).slice(0, 3) }));
  if (record(raw.votes)) base.votes = Object.fromEntries(Object.entries(raw.votes).filter((entry): entry is [string, number] => typeof entry[1] === "number" && [-1, 1].includes(entry[1])));
  for (const field of ["visibility", "notificationPrefs"] as const) if (record(raw[field])) base[field] = { ...base[field], ...Object.fromEntries(Object.entries(raw[field]).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean")) };
  if (record(raw.readingSeconds)) base.readingSeconds=Object.fromEntries(Object.entries(raw.readingSeconds).filter((entry):entry is [string,number]=>/^\d{4}-\d{2}-\d{2}$/.test(entry[0]) && typeof entry[1]==="number" && Number.isFinite(entry[1]) && entry[1]>=0 && entry[1]<=86400));
  if (typeof raw.bio === "string") base.bio = raw.bio.slice(0, 2500);
  for (const field of ["avatar", "banner"] as const) if (safeMedia(raw[field])) base[field] = raw[field];
  if (["Never", "When bookmarked", "Always"].includes(String(raw.autoReading))) base.autoReading = String(raw.autoReading);
  if (record(raw.customization)) base.customization = { color: /^#[\da-f]{6}$/i.test(String(raw.customization.color)) ? String(raw.customization.color) : base.customization.color, font: ["", "Lora", "JetBrains Mono", "Space Grotesk", "Baloo 2", "Zilla Slab", "Bebas Neue", "Cinzel", "Orbitron", "Dancing Script", "Pacifico", "Permanent Marker", "Caveat", "Bangers", "UnifrakturCook", "Press Start 2P"].includes(String(raw.customization.font)) ? String(raw.customization.font) : "", shape: ["Circle", "Rounded", "Square", "Squircle", "Hexagon", "Diamond", "Flower"].includes(String(raw.customization.shape)) ? String(raw.customization.shape) : "Circle", card: ["Default", "Solid card", "Gradient card"].includes(String(raw.customization.card)) ? String(raw.customization.card) : "Default", colorStyle: ["Solid color", "Gradient", "Animated gradient"].includes(String(raw.customization.colorStyle)) ? String(raw.customization.colorStyle) : "Solid color", ring: raw.customization.ring === true, buttonFill: /^#[\da-f]{6}$/i.test(String(raw.customization.buttonFill)) ? String(raw.customization.buttonFill) : "", buttonOutline: /^#[\da-f]{6}$/i.test(String(raw.customization.buttonOutline)) ? String(raw.customization.buttonOutline) : "" };
  if (Array.isArray(raw.notifications)) base.notifications = raw.notifications.filter((v): v is MemberNotification => record(v) && Number.isSafeInteger(v.id) && typeof v.text === "string" && typeof v.type === "string" && typeof v.read === "boolean" && typeof v.href === "string" && /^\/(?!\/)/.test(v.href) && !v.href.includes("\\") && typeof v.created === "string").slice(0, 500);
  if (Array.isArray(raw.conversations)) base.conversations = raw.conversations.filter((v): v is MemberState["conversations"][number] => record(v) && Number.isSafeInteger(v.id) && typeof v.title === "string" && Array.isArray(v.usernames)).map(v => ({ ...v, usernames: strings(v.usernames) }));
  if (Array.isArray(raw.clubs)) base.clubs = raw.clubs.filter((v): v is MemberState["clubs"][number] => record(v) && Number.isSafeInteger(v.id) && typeof v.title === "string" && typeof v.book === "string" && keys.has(v.book) && Number.isInteger(v.batch) && Number(v.batch) > 0 && Number(v.batch) <= 1000 && Number.isFinite(v.hours) && Number(v.hours) >= 1 && Number(v.hours) <= 8760 && typeof v.vote === "boolean" && typeof v.releases === "boolean");
  if (Array.isArray(raw.reports)) base.reports = raw.reports.filter((v): v is MemberState["reports"][number] => record(v) && typeof v.target === "string" && typeof v.reason === "string" && typeof v.created === "string");
  for (const field of ["connection", "access", "otherDevices"] as const) if (typeof raw[field] === "boolean") base[field] = raw[field];
  return base;
}
type MemberContext = { data: MemberState; ready: boolean; error: string; person: Person; update: (change: (d: MemberState) => MemberState) => boolean; bookmark: (key: string, status: BookmarkStatus | null) => void; addPost: (post: Omit<MemberPost, "id" | "created">) => number | null };
const Context = createContext<MemberContext | null>(null);
export const memberStorageKey = "chikari-member:demo-reader";
export function MemberProvider({ children }: { children: ReactNode }) {
  const { user } = useLocalAccount();
  const author = useAuthor();
  const authorIds = author.data.books.map(b=>"novel:"+b.id).join(",");
  const keys = new Set([...catalogKeys, ...authorIds.split(",").filter(Boolean)]);
  const activeStorageKey = user ? "chikari-member:" + accountId(user) : memberStorageKey;
  const [loadedKey, setLoadedKey] = useState("");
  const [data, setData] = useState<MemberState>(initialMember), [ready, setReady] = useState(false), [error, setError] = useState("");
  const current = useRef(data), writable = useRef(false);
  const [ownerName,setOwnerName]=useState(demoProfile.username);
  useEffect(()=>{const read=()=>{try{setOwnerName(readCredentials().username);}catch{/* Keep seed identity. */}};read();window.addEventListener("chikari-account",read);return()=>window.removeEventListener("chikari-account",read);},[]);
  useEffect(() => {
    const read = () => {
      try {
        const raw = localStorage.getItem(activeStorageKey);
        let next = raw ? restore(JSON.parse(raw), keys) : initialMember();
        if (!localStorage.getItem(sampleCleanupKey)) {
          if (raw) {
            const kept = next.notifications.filter(n => !sampleNotificationIds.has(n.id));
            if (kept.length !== next.notifications.length) {
              next = { ...next, notifications: kept };
              try { localStorage.setItem(activeStorageKey, JSON.stringify(next)); } catch { /* Keep the cleaned data in memory. */ }
            }
          }
          try { localStorage.setItem(sampleCleanupKey, "1"); } catch { /* Retry on the next load. */ }
        }
        current.current = next; setData(next); writable.current = true; setError("");
      } catch { writable.current = false; setError("Member data could not be read. Existing data was preserved. Allow browser storage, or restore a valid backup."); } finally { setLoadedKey(activeStorageKey); setReady(true); }
    };
    read(); const onStorage = (e: StorageEvent) => { if (e.key === activeStorageKey || e.key === null) read(); }; window.addEventListener("storage", onStorage); window.addEventListener("chikari-members", read); return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("chikari-members",read); };
  }, [activeStorageKey, authorIds]);
  useEffect(() => {
    if (!user?.id || !ready || loadedKey !== activeStorageKey) return;
    const controller = new AbortController();
    const defaults = initialMember().customization;
    const sameStyle = (a: MemberState["customization"], b: MemberState["customization"]) =>
      (Object.keys(defaults) as (keyof MemberState["customization"])[]).every(k => a[k] === b[k]);
    void apiRequest<components["schemas"]["UserSettings"]>("/me/settings", { signal: controller.signal })
      .then(({ data: settings }) => {
        if (controller.signal.aborted) return;
        const profile = settings.appearance?.profile;
        if (!profile || (settings.version === 1 && sameStyle(profile, defaults))) return;
        if (sameStyle(current.current.customization, profile)) return;
        const next = { ...current.current, customization: profile };
        current.current = next;
        setData(next);
        if (writable.current) {
          try { localStorage.setItem(activeStorageKey, JSON.stringify(next)); } catch { /* Ignore storage quota errors. */ }
        }
      })
      .catch(() => { /* Keep local customization when settings API is unavailable. */ });
    return () => controller.abort();
  }, [user?.id, ready, loadedKey, activeStorageKey]);
  function update(change: (d: MemberState) => MemberState) {
    if (!user || !ready || loadedKey !== activeStorageKey || !writable.current || accountId(readAccount() || {id:"guest", username:"",email:""}) !== accountId(user)) return false;
    try { const next = change(structuredClone(current.current)); localStorage.setItem(activeStorageKey, JSON.stringify(next)); current.current = next; setData(next); setError(""); window.dispatchEvent(new Event("chikari-members")); return true; } catch { setError("Could not save your changes. Browser storage may be full or unavailable. Your previous data was preserved."); return false; }
  }
  const person: Person = { ...demoProfile, username: user?.username || ownerName, avatar: user ? normalizeMediaUrl(user.avatarUrl) : data.avatar, color: data.customization.color, font: data.customization.font, shape: data.customization.shape, ring: data.customization.ring, nameStyle: data.customization.colorStyle, secondsRead: Object.values(data.readingSeconds).reduce((a,b)=>a+b,0), following: data.followed.length };
  function bookmark(key: string, status: BookmarkStatus | null) { if (keys.has(key)) update(d => { if (status) d.bookmarks[key] = { status, rating: d.bookmarks[key]?.rating ?? null, updated: new Date().toISOString() }; else delete d.bookmarks[key]; return d; }); }
  function addPost(post: Omit<MemberPost, "id" | "created">) {
    if (!post.body.trim() && !post.attachment || post.body.length > (post.kind === "review" ? 2500 : 10000) || post.title.length > 200 || post.kind === "review" && (!post.rating || post.rating < 1 || post.rating > 10)) return null;
    const id = Date.now(); return update(d => { d.posts.unshift({ ...post, body: post.body.trim(), id, created: new Date().toISOString() }); return d; }) ? id : null;
  }
  return <Context.Provider value={{ data, ready: ready && loadedKey === activeStorageKey, error, person, update, bookmark, addPost }}>{children}{user && error && <div className="member-storage-error" role="alert">{error}</div>}</Context.Provider>;
}
export function useMember() { const value = useContext(Context); if (!value) throw Error("MemberProvider is required"); return value; }
export type LocalProfile = { id: string; person: Person; data: MemberState; own: boolean };
export function useLocalProfile(username: string) {
  const member = useMember(), { user } = useLocalAccount(), author = useAuthor();
  const [result, setResult] = useState<{ username: string; profile: LocalProfile | null } | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const target = findLocalAccount(username);
        if (!target) { setResult({ username, profile: null }); return; }
        const raw = localStorage.getItem("chikari-member:" + accountId(target));
        const keys = new Set([...catalogKeys, ...author.data.books.map(b => "novel:" + b.id)]);
        const data = raw ? restore(JSON.parse(raw), keys) : initialMember();
        const person = { ...demoProfile, username: target.username, avatar: data.avatar, color: data.customization.color, font: data.customization.font, shape: data.customization.shape, ring: data.customization.ring, nameStyle: data.customization.colorStyle, secondsRead: Object.values(data.readingSeconds).reduce((a,b)=>a+b,0), following: data.followed.length };
        setResult({ username, profile: { id: accountId(target), person, data, own: !!user && accountId(user) === accountId(target) } });
      } catch { setResult({ username, profile: null }); }
    };
    read(); window.addEventListener("storage", read); window.addEventListener("chikari-account", read);
    return () => { window.removeEventListener("storage", read); window.removeEventListener("chikari-account", read); };
  }, [username, user?.id, user?.role, member.data, author.data]);
  return { ready: result?.username === username, profile: result?.username === username ? result.profile : null };
}
export function asComment(post: MemberPost, person: Person): Comment { return { ...post, author: person, doc: null, score: 0, replyCount: 0, commentCount: 0, board: post.scope.startsWith("board:") ? post.scope.slice(6) : "", boardName: "", seriesTitle: "", image: post.attachment || "", replies: [], age: "Just now" }; }
export const demoFollowers = people.filter(p => p.username !== demoProfile.username).slice(0, 2);
export async function readImage(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/gif", "image/webp"].includes(file.type) || file.size > 2_000_000) throw Error("Choose a PNG, JPEG, WebP or GIF under 2 MB.");
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(Error("Could not read the image.")); reader.onload = async () => { const src = String(reader.result); try { const img = new Image(); img.src = src; await img.decode(); if (img.naturalWidth * img.naturalHeight > 40_000_000) throw Error(); resolve(src); } catch { reject(Error("The selected file is not a supported image.")); } }; reader.readAsDataURL(file); });
}
