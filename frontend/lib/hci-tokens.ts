import { Award, Bookmark, Heart, History, Home, List, ListChecks, Palette, PenLine, Shuffle, SlidersHorizontal, Trophy, User } from "lucide-react";

export const NAV_CHUNKS = [
  { title: "Discover", links: [["Home", "/", Home]] },
  { title: "Rankings & Lists", links: [["Leaderboard", "/leaderboard", Trophy], ["User Lists", "/lists", List]] },
  { title: "Tools", links: [["Reading history", "/continue-reading", History], ["Advanced search", "/search", SlidersHorizontal], ["Random", "/search?sort=random", Shuffle]] },
] as const;

export const ACCOUNT_MENU_SECTIONS = [
  { title: "Creator", links: [["My novels", "/author", PenLine]] },
  { title: "Profile", links: [["Profile", "/u/", User], ["Customization", "/profile/customization", Palette], ["Badges", "/profile/badges", Award]] },
  { title: "Reading", links: [["Bookmarks", "/profile/bookmarks", Bookmark], ["History", "/profile/history", History], ["My lists", "/profile/lists", ListChecks], ["Saved lists", "/profile/saved-lists", Heart]] },
] as const;

export const MEMBER_SIDEBAR_SECTIONS = ACCOUNT_MENU_SECTIONS;

export function isMemberRouteCurrent(pathname: string, _searchParams: string, href: string, username = "DemoReader"): boolean {
  const [path] = href.split("?");
  const target = path === "/u/" ? `/u/${username || "DemoReader"}` : path;
  return pathname === target || pathname.startsWith(target + "/");
}

export function isRouteCurrent(pathname: string, searchParams: string, href: string): boolean {
  const [path, query = ""] = href.split("?");
  if (path === "/" ? pathname !== path : pathname !== path && !pathname.startsWith(path + "/")) return false;
  const current = new URLSearchParams(searchParams);
  if (!query) return path !== "/search" || !current.has("sort");
  return [...new URLSearchParams(query)].every(([key, value]) => current.get(key) === value);
}

export const READER_SHORTCUTS = [
  { key: "ArrowLeft", hint: "←", label: "Previous chapter" },
  { key: "ArrowRight", hint: "→", label: "Next chapter" },
  { key: "s", hint: "S", label: "Reader settings" },
] as const;
