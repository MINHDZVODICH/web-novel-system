"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { isMemberRouteCurrent } from "@/lib/hci-tokens";
import { useLocalAccount } from "@/lib/local-account";
import { memberLinks, useMember } from "./member-provider";
import { BookmarksView } from "../bookmarks-view";
export function MemberGate({ children }: { children: ReactNode }) {
  const { user, ready } = useLocalAccount(); const { ready: loaded } = useMember(); const path = usePathname(); const router = useRouter();
  useEffect(() => { if (ready && !user) router.replace("/login?next=" + encodeURIComponent(path)); }, [ready, user, path, router]);
  return ready && user && loaded ? children : <main className="main" id="main-content"><p role="status">{ready && !user ? "Redirecting to log in…" : "Loading your account…"}</p></main>;
}
export function MemberSidebar() {
  const path = usePathname(), { user } = useLocalAccount(), nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const revealCurrent = () => { nav.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" }); };
    revealCurrent(); window.addEventListener("resize", revealCurrent);
    return () => window.removeEventListener("resize", revealCurrent);
  }, [path, user?.username]);
  return <aside className="member-sidebar"><nav ref={nav} aria-label="Member navigation"><div className="member-sidebar-group">{memberLinks.filter(([name]) => !["Badges"].includes(name)).map(([name, route, Icon]) => { const href = route === "/u/" ? `/u/${user?.username || "DemoReader"}` : route; return <Link key={route} href={href} aria-current={isMemberRouteCurrent(path, "", route, user?.username) ? "page" : undefined}><Icon size={16} aria-hidden="true"/>{name}</Link>; })}</div></nav></aside>;
}
export function MemberArea({ children }: { children: ReactNode }) {
  const path = usePathname(); const { user, ready } = useLocalAccount();
  if (path === "/profile/overview") return children;
  if (ready && !user && path === "/profile/bookmarks") return <BookmarksView/>;
  return <MemberGate><main className="member-layout main" id="main-content"><MemberSidebar/><div className="member-content">{children}</div></main></MemberGate>;
}
