"use client";

import {
  apiRequest,
  ApiError,
  configureAuthInterceptors,
  type ApiEnvelope,
  type ApiOptions,
} from "../api/client";
import type { components } from "../api/generated";

export type AuthUser = components["schemas"]["AuthUser"];
export type AuthSession = {
  token?: string;
  accessToken?: string;
  user: AuthUser;
  sessionId?: string;
  expiresIn?: number;
};
export type LoginInput = components["schemas"]["LoginInput"];
export type RegisterInput = components["schemas"]["RegisterInput"];

export type SessionState = {
  status: "loading" | "guest" | "member" | "unavailable";
  user: AuthUser | null;
  sessionId: string | null;
  epoch: number;
  generation: number;
  reason: "expired" | "logout" | null;
};

const initial: SessionState = {
  status: "loading",
  user: null,
  sessionId: null,
  epoch: 0,
  generation: 0,
  reason: null,
};

const FAST_USER_KEY = "chikari-session-user-v1";

type FastCachedUser = Pick<
  AuthUser,
  | "id"
  | "username"
  | "email"
  | "role"
  | "displayName"
  | "penName"
  | "avatarUrl"
  | "bannerUrl"
  | "canAuthor"
  | "canCreateWork"
  | "canEditWork"
  | "authorRestriction"
>;

function cacheUserSummary(user: AuthUser) {
  try {
    const summary: FastCachedUser = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      displayName: user.displayName,
      penName: user.penName,
      avatarUrl: user.avatarUrl,
      bannerUrl: user.bannerUrl,
      canAuthor: user.canAuthor,
      canCreateWork: user.canCreateWork,
      canEditWork: user.canEditWork,
      authorRestriction: user.authorRestriction,
    };
    localStorage.setItem(FAST_USER_KEY, JSON.stringify(summary));
  } catch {
    // Ignore storage issues
  }
}

function clearUserCaches() {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("member:")) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem(FAST_USER_KEY);
  } catch {
    // Ignore storage issues
  }
}

export class SessionClient {
  private state: SessionState = initial;
  private token: string | null = null;
  private expiresAt = 0;
  private listeners = new Set<() => void>();
  private started: Promise<void> | null = null;
  private refreshing: Promise<string | null> | null = null;
  private channel: BroadcastChannel | null = null;

  constructor() {
    configureAuthInterceptors(
      () => this.getToken(),
      (failedToken) => this.refresh(failedToken),
    );
  }

  private async withLock<T>(run: () => Promise<T>): Promise<T> {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return navigator.locks.request("chikari-session-lock", run);
    }
    return run();
  }

  getSnapshot = (): SessionState => this.state;
  getServerSnapshot = (): SessionState => initial;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getToken(): string | null {
    if (!this.token) return null;
    if (this.expiresAt > 0 && this.expiresAt <= Date.now() + 5000) {
      return null;
    }
    return this.token;
  }

  getFastCachedUser(): FastCachedUser | null {
    return null; // Disable cached authentication to prevent serving unverified roles
  }

  // Keep the caching logic for UI display purposes,
  // but do not use it for authenticated actions.
  private getCachedDisplayUser(): FastCachedUser | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem(FAST_USER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<FastCachedUser>;
      return parsed && typeof parsed.id === "string" && typeof parsed.username === "string"
        ? (parsed as FastCachedUser)
        : null;
    } catch {
      return null;
    }
  }

  private publish(
    status: SessionState["status"],
    session?: AuthSession,
    reason: SessionState["reason"] = null,
  ) {
    const user = session?.user || null;
    const sessionId = session?.sessionId || null;
    const changed =
      user?.id !== this.state.user?.id || sessionId !== this.state.sessionId;

    const token = session?.token || session?.accessToken || null;
    this.token = token;
    this.expiresAt = session ? Date.now() + (session.expiresIn || 900) * 1000 : 0;

    this.state = {
      status,
      user,
      sessionId,
      reason,
      epoch: this.state.epoch + (changed ? 1 : 0),
      generation: this.state.generation + 1,
    };

    if (user && status === "member") {
      cacheUserSummary(user);
    } else if (status === "guest") {
      clearUserCaches();
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("chikari-account"));
    }

    for (const notify of this.listeners) {
      notify();
    }
  }

  private wireChannel() {
    if (
      this.channel ||
      typeof window === "undefined" ||
      typeof BroadcastChannel === "undefined"
    ) {
      return;
    }

    this.channel = new BroadcastChannel("chikari-server-session-v1");
    this.channel.onmessage = (event) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (this.logoutIntent) return;

      if (data.type === "login" && data.session) {
        if (this.state.user?.id && this.state.user.id !== data.session.user?.id) {
          clearUserCaches();
        }
        this.publish("member", data.session);
      } else if (data.type === "logout") {
        this.token = null;
        this.expiresAt = 0;
        this.publish("guest", undefined, "logout");
      } else if (data.type === "refresh" && data.session) {
        if (this.state.user?.id === data.session.user?.id) {
            this.publish("member", data.session);
        }
      }
    };
  }

  bootstrap(): Promise<void> {
    this.wireChannel();
    return (this.started ??= this.refresh()
      .then(async () => {
        if (this.state.status === "member") {
          await this.reloadUser().catch(() => {});
        }
      })
      .catch(() => {}));
  }

  async refresh(failedToken?: string | null): Promise<string | null> {
    this.wireChannel();

    if (this.logoutIntent) return null;

    // If an existing valid token is available and wasn't the failed token, reuse it
    if (
      this.token &&
      this.expiresAt > Date.now() + 15000 &&
      (!failedToken || this.token !== failedToken)
    ) {
      return this.token;
    }

    if (this.refreshing) {
      return this.refreshing;
    }

    const startGeneration = this.state.generation;
    const run = async (): Promise<string | null> => {
      try {
        const { data } = await apiRequest<AuthSession>("/auth/refresh", {
          method: "POST",
          body: {},
        });
        if (this.logoutIntent || this.state.generation !== startGeneration) return null;
        this.publish("member", data);
        this.channel?.postMessage({ type: "refresh", session: data });
        return data.token || data.accessToken || null;
      } catch (e) {
        if (this.state.generation !== startGeneration) return null;
        if (e instanceof ApiError && e.status === 401) {
          this.publish("guest", undefined, "expired");
          return null;
        }
        this.publish("unavailable");
        throw e;
      }
    };

    const operation = this.withLock(run);
    this.refreshing = operation.finally(() => {
      this.refreshing = null;
    });

    return this.refreshing;
  }

  async login(input: LoginInput): Promise<AuthSession> {
    this.wireChannel();
    this.resetLogoutIntent();

    return this.withLock(async () => {
      const { data } = await apiRequest<AuthSession>("/auth/login", {
        method: "POST",
        body: input,
      });

      if (this.state.user?.id && this.state.user.id !== data.user.id) {
        clearUserCaches();
      }

      this.publish("member", data);
      this.channel?.postMessage({
        type: "login",
        session: data,
      });

      return data;
    });
  }

  private logoutIntent = false;

  async logout(): Promise<void> {
    this.wireChannel();
    this.logoutIntent = true;

    try {
      await this.withLock(async () => {
        let serverLogoutFailed = false;
        try {
          await apiRequest("/auth/logout", {
            method: "POST",
            body: {},
          });
        } catch {
          serverLogoutFailed = true;
        }

        this.token = null;
        this.expiresAt = 0;
        this.publish("guest", undefined, "logout");
        this.channel?.postMessage({ type: "logout" });

        if (serverLogoutFailed) {
          throw new Error("Logout confirmed locally, but server failed to revoke session.");
        }
      });
    } catch (e) {
        throw e;
    }
  }

  resetLogoutIntent() {
    this.logoutIntent = false;
  }

  clearLocalSession(reason: SessionState["reason"] = "logout"): void {
    this.wireChannel();
    this.logoutIntent = true; // Set intent to true to block refresh during clear
    this.token = null;
    this.expiresAt = 0;
    this.publish("guest", undefined, reason);
    this.channel?.postMessage({ type: "logout" });
  }

  async reloadUser(): Promise<AuthUser | null> {
    const startGeneration = this.state.generation;
    try {
      const { data } = await apiRequest<AuthUser>("/me");
      if (this.state.generation !== startGeneration) return null;
      if (this.state.status === "member") {
        this.state = { ...this.state, user: data };
        cacheUserSummary(data);
        for (const fn of this.listeners) fn();
      }
      return data;
    } catch {
      return null;
    }
  }
}

export const sessionClient = new SessionClient();

export function subscribeSession(
  listener: (identity: {
    userId: string | null;
    sessionId: string | null;
    epoch: number;
  }) => void,
) {
  return sessionClient.subscribe(() => {
    const s = sessionClient.getSnapshot();
    listener({
      userId: s.user?.id || null,
      sessionId: s.sessionId,
      epoch: s.epoch,
    });
  });
}
