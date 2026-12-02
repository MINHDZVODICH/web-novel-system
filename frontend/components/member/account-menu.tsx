"use client";
import Link from "next/link";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Suspense, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ACCOUNT_MENU_SECTIONS, isMemberRouteCurrent } from "@/lib/hci-tokens";
import { useLocalAccount } from "@/lib/local-account";
import { personNameStyle } from "@/lib/profile-style";
import { Avatar } from "../public/common";
import { useMember } from "./member-provider";

export interface AccountMenuProps {
  onClose: () => void;
  onOpenPassword?: () => void;
  onStatus?: (msg: string | null) => void;
}

function AccountMenuContent({ onClose, onOpenPassword, onStatus }: AccountMenuProps) {
  const { user, signOut } = useLocalAccount();
  const member = useMember();
  const [error, setError] = useState<string | null>(null);
  const path = usePathname(),
    search = useSearchParams().toString();

  const handleLogout = async () => {
    try {
      await signOut();
      onStatus?.(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Session revocation failed on server.";
      setError(msg);
      onStatus?.(msg);
    } finally {
      onClose();
    }
  };

  return (
    <>
      <Link className="account-menu-identity" href={`/u/${user?.username}`} onClick={onClose}>
        <Avatar person={member.person} size={23} />
        <strong
          style={personNameStyle(member.person)}
          data-animated={member.person.nameStyle === "Animated gradient" || undefined}
        >
          @{user?.username}
        </strong>
      </Link>
      <nav
        className="member-account-menu"
        aria-label="Account menu"
        onKeyDown={(e) => {
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("a,button"));
          const index = items.indexOf(document.activeElement as HTMLElement);
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
              ? items.length - 1
              : (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }}
      >
        <div className="account-menu-group">
          {user?.role === "admin" && (
            <Link href="/admin/users" onClick={onClose}>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Admin dashboard</span>
            </Link>
          )}
          {ACCOUNT_MENU_SECTIONS.flatMap<readonly [string, string, LucideIcon]>((group) => group.links)
            .filter(([label]) => !["Badges"].includes(label))
            .map(([label, route, Icon]) => {
              const href = route === "/u/" ? `/u/${user?.username}` : route;
              return (
                <Link
                  href={href}
                  key={label}
                  onClick={onClose}
                  aria-current={isMemberRouteCurrent(path, search, route, user?.username) ? "page" : undefined}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
        </div>
        <div className="account-menu-group">
          <button
            type="button"
            className="account-change-password"
            onClick={() => {
              onClose();
              onOpenPassword?.();
            }}
          >
            <KeyRound size={16} aria-hidden="true" />
            <span>Change password</span>
          </button>
          <button className="account-logout" onClick={handleLogout}>
            <LogOut size={16} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
        {error && (
          <p role="status" className="form-feedback account-menu-error">
            {error}
          </p>
        )}
      </nav>
    </>
  );
}

export function AccountMenu(props: AccountMenuProps) {
  return (
    <Suspense fallback={null}>
      <AccountMenuContent {...props} />
    </Suspense>
  );
}
