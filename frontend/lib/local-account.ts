"use client";

import { useSyncExternalStore } from "react";
import { sessionClient, type AuthUser } from "@/shared/auth/session-client";

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) {
    return `Password must be at least ${PASSWORD_MIN} characters long.`;
  }
  if (password.length > PASSWORD_MAX) {
    return `Password cannot exceed ${PASSWORD_MAX} characters.`;
  }
  if (/\s/.test(password)) {
    return "Password cannot contain spaces.";
  }
  if (/[^\x21-\x7E]/.test(password)) {
    return "Password can only contain ASCII characters (no spaces or accented characters).";
  }
  if (!/[A-Za-z]/.test(password)) {
    return "Password must contain at least one letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must contain at least one digit.";
  }
  return null;
}

export type LocalAccount = {
  id: string; // Canonical UUID from server
  username: string;
  email: string;
  role?: "member" | "admin";
  displayName?: string;
  penName?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  canAuthor?: boolean;
  canCreateWork?: boolean;
  canEditWork?: boolean;
  authorRestriction?: {
    kind: "none" | "temporary" | "permanent";
    endsAt: string | null;
  };
};

// Returns canonical UUID from server; never demo IDs or username fallbacks
export const accountId = (user: LocalAccount | null | undefined): string => {
  return user?.id || "";
};

function toLocalAccount(user: AuthUser | null): LocalAccount | null {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role as LocalAccount["role"],
    displayName: user.displayName,
    penName: user.penName,
    avatarUrl: user.avatarUrl,
    bannerUrl: user.bannerUrl,
    canAuthor: user.canAuthor,
    canCreateWork: user.canCreateWork,
    canEditWork: user.canEditWork,
    authorRestriction: user.authorRestriction,
  };
}

export function readAccount(): LocalAccount | null {
  const snapshot = sessionClient.getSnapshot();
  if (snapshot.user) {
    return toLocalAccount(snapshot.user);
  }
  if (snapshot.status !== "loading") {
    return null;
  }
  const fast = sessionClient.getFastCachedUser();
  if (fast && fast.id) {
    return {
      id: fast.id,
      username: fast.username,
      email: fast.email,
      role: fast.role,
      displayName: fast.displayName,
      penName: fast.penName,
      avatarUrl: fast.avatarUrl,
      bannerUrl: fast.bannerUrl,
      canAuthor: fast.canAuthor,
      canCreateWork: fast.canCreateWork,
      canEditWork: fast.canEditWork,
      authorRestriction: fast.authorRestriction,
    };
  }
  return null;
}

export function useLocalAccount() {
  const snapshot = useSyncExternalStore(
    sessionClient.subscribe,
    sessionClient.getSnapshot,
    sessionClient.getServerSnapshot,
  );

  const user = toLocalAccount(snapshot.user);
  const ready = snapshot.status !== "loading";

  return {
    user,
    ready,
    signOut: () => sessionClient.logout(),
  };
}

export function accountStorageKey(key: string): string {
  const user = readAccount();
  return user ? "member:" + accountId(user) + ":" + key : key;
}

export function localUsername(id: string, fallback: string): string {
  const user = readAccount();
  if (user && (user.id === id || user.username === id)) return user.username;
  return fallback;
}

export function findLocalAccount(username: string): LocalAccount | null {
  const current = readAccount();
  if (current && current.username.toLowerCase() === username.toLowerCase()) {
    return current;
  }
  return null;
}

export function readCredentials(): { username: string; email: string; id: string; role?: "admin" } {
  const current = readAccount();
  if (current) {
    return {
      id: current.id,
      username: current.username,
      email: current.email,
      ...(current.role === "admin" ? { role: "admin" as const } : {}),
    };
  }
  return {
    id: "",
    username: "",
    email: "",
  };
}

export function listLocalAccounts(): LocalAccount[] {
  const current = readAccount();
  return current ? [current] : [];
}

export async function signOutLocal(): Promise<void> {
  await sessionClient.logout();
}
