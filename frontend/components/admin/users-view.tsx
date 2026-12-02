"use client";

import Link from "next/link";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  LockKeyhole,
  Search,
  Trash2,
  UnlockKeyhole,
  UserCheck,
  UserRound,
  Users,
  UserX,
} from "lucide-react";
import { Dialog } from "@/components/dialog";
import { Avatar } from "@/components/public/common";
import { AdminSidebar } from "./admin-sidebar";
import { useLocalAccount } from "@/lib/local-account";
import { personNameStyle } from "@/lib/profile-style";
import type { Person } from "@/lib/public-data";
import { apiRequest, ApiError } from "@/shared/api/client";
import type { components } from "@/shared/api/generated";
import { roleLabels, statusLabels, type UserRole, type UserStatus } from "@/data/admin-users";

const pageSize = 8;
const dateFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC" });
const readFormat = new Intl.NumberFormat("en-US");
const roleFilters = [
  { value: "", label: "All roles" },
  ...Object.entries(roleLabels).map(([value, label]) => ({ value, label })),
];
const statusFilters = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "locked", label: "Locked" },
];
const sortFilters = [
  { value: "newest", label: "Newest joined" },
  { value: "reads", label: "Most read" },
  { value: "violations", label: "Most violations" },
];

type ApiAdminUser = components["schemas"]["AdminUser"] & {
  createdAt?: string;
  isSuperAdmin?: boolean;
};

export type AdminUserItem = {
  id: string;
  name: string;
  username: string;
  email: string;
  avatar: string | null;
  profileStyle?: ApiAdminUser["profileStyle"];
  isSuperAdmin: boolean;
  role: UserRole;
  status: UserStatus;
  joinedAt: string | null;
  reads: number | null;
  violations: number | null;
  version: number;
};

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

function joinedDate(value: string | null) {
  return value ? dateFormat.format(new Date(value)) : "—";
}

function joinedTime(value: string | null) {
  return value ? new Date(value).getTime() : 0;
}

function StatusBadge({ status }: { status: UserStatus }) {
  return (
    <span className={`admin-status admin-status-${status}`}>
      {status === "active" ? (
        <UserCheck size={13} aria-hidden="true" />
      ) : (
        <LockKeyhole size={13} aria-hidden="true" />
      )}
      {statusLabels[status]}
    </span>
  );
}

function toDirectoryPerson(user: AdminUserItem, avatarFailed = false): Person {
  const style = user.profileStyle;
  return {
    username: user.username,
    avatar: avatarFailed ? "" : user.avatar ?? "",
    color: style?.color ?? "#d5deeb",
    colors: [],
    font: style?.font ?? "",
    reputation: 0,
    followers: null,
    following: null,
    secondsRead: null,
    badges: [],
    shape: style?.shape ?? "Circle",
    ring: style?.ring ?? false,
    nameStyle: style?.colorStyle,
  };
}

function UserAvatar({ user }: { user: AdminUserItem }) {
  const [failed, setFailed] = useState(false);
  return (
    <Avatar
      person={toDirectoryPerson(user, failed)}
      size={36}
      onError={() => setFailed(true)}
    />
  );
}

export function AdminUsersView() {
  const { user: currentAdmin } = useLocalAccount();
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminUserItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserItem | null>(null);
  const [actionError, setActionError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [roleError, setRoleError] = useState("");
  const canAssignRoles = currentAdmin?.role === "admin" && currentAdmin.email.trim().toLowerCase() === "admin@local.com";

  const loadUsers = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const allItems: ApiAdminUser[] = [];
        let nextPage = 1;
        let hasNext = true;
        while (hasNext) {
          const qParams: Record<string, string | number | undefined> = {
            page: nextPage,
            limit: 100,
          };
          const res = await apiRequest<ApiAdminUser[]>("/admin/users", {
            query: qParams,
            signal,
          });
          allItems.push(...(res.data || []));
          hasNext = Boolean(res.meta?.hasNext);
          nextPage += 1;
        }
        if (signal?.aborted) return;

        const mapped: AdminUserItem[] = allItems.map((u) => ({
          id: u.id,
          name: u.displayName || u.username,
          username: u.username,
          email: u.email,
          avatar: u.avatarUrl ?? null,
          profileStyle: u.profileStyle,
          isSuperAdmin: u.isSuperAdmin === true,
          role: u.role,
          status: u.status,
          joinedAt: u.createdAt ?? null,
          reads: u.reads ?? null,
          violations: u.violations ?? null,
          version: u.version,
        }));
        setUsers(mapped);
        setLoadError("");
      } catch (err: unknown) {
        if (signal?.aborted) return;
        setLoadError(
          err instanceof ApiError
            ? err.message || "Users could not be loaded."
            : "Users could not be loaded. Please check your connection.",
        );
      } finally {
        if (!signal?.aborted) setLoaded(true);
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadUsers(controller.signal);
    return () => controller.abort();
  }, [loadUsers]);

  const search = normalize(query).replace(/^@/, "");
  const filtered = users.filter(
    (user) =>
      (!search ||
        normalize(`${user.name} ${user.username} ${user.email}`).includes(search)) &&
      (!role || user.role === role) &&
      (!status || user.status === status),
  );

  const ordered = [...filtered].sort((a, b) => {
    const difference =
      sort === "reads"
        ? (b.reads ?? -1) - (a.reads ?? -1)
        : sort === "violations"
          ? (b.violations ?? -1) - (a.violations ?? -1)
          : 0;
    return difference || joinedTime(b.joinedAt) - joinedTime(a.joinedAt);
  });

  const pages = Math.max(1, Math.ceil(ordered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = ordered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasFilters = Boolean(query || role || status);
  const active = users.filter((user) => user.status === "active").length;

  function resetFilters() {
    setQuery("");
    setRole("");
    setStatus("");
    setPage(1);
  }

  const isSelf = (target: AdminUserItem) => {
    return target.id === currentAdmin?.id;
  };

  const cannotDeleteReason = (target: AdminUserItem): string | null => {
    if (isSelf(target)) return "You can't delete your own account.";
    if (target.isSuperAdmin) return "The Super Admin account cannot be deleted.";
    if (target.role === "admin" && !canAssignRoles) {
      return "Only admin@local.com can delete administrator accounts.";
    }
    return null;
  };

  async function changeStatus() {
    if (!selected || isSelf(selected) || selected.isSuperAdmin || busy) return;
    const nextStatus: UserStatus = selected.status === "active" ? "locked" : "active";
    const reason = nextStatus === "locked" ? "Administrative lock" : "Administrative unlock";
    setBusy(true);
    setActionError("");
    try {
      await apiRequest(`/admin/users/${selected.id}/status`, {
        method: "PATCH",
        body: {
          status: nextStatus,
          reason,
          expectedVersion: selected.version,
        },
      });
      setFeedback(
        `Account ${nextStatus === "locked" ? "locked" : "unlocked"} for ${selected.name}.`,
      );
      setSelected(null);
      await loadUsers();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === "VERSION_409") {
        setActionError("User version conflict; another administrator modified this user. Reloaded directory.");
        await loadUsers();
      } else if (err instanceof ApiError) {
        setActionError(err.message || "Failed to update account status.");
      } else {
        setActionError("Failed to update status. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(target: AdminUserItem, role: UserRole) {
    if (!canAssignRoles || target.isSuperAdmin || role === target.role || busy) return;
    setBusy(true);
    setRoleError("");
    setFeedback("");
    try {
      const { data } = await apiRequest<ApiAdminUser>(`/admin/users/${target.id}/role`, {
        method: "PATCH",
        body: { role, expectedVersion: target.version },
      });
      setUsers((users) => users.map((user) => user.id === target.id
        ? { ...user, role: data.role, version: data.version }
        : user));
      setFeedback(`Role updated for ${target.name}.`);
    } catch (error) {
      setRoleError(error instanceof ApiError ? error.message : "Could not update the role.");
      if (error instanceof ApiError && error.code === "VERSION_409") await loadUsers();
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!deleteTarget || cannotDeleteReason(deleteTarget) || busy) return;
    setBusy(true);
    setActionError("");
    try {
      await apiRequest(`/admin/users/${deleteTarget.id}`, {
        method: "DELETE",
        query: { expectedVersion: deleteTarget.version },
      });
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      await loadUsers();
      setFeedback(`Account deleted for ${deletedName}.`);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === "VERSION_409") {
        setActionError("User version conflict; another administrator modified this user. Reloaded directory.");
        await loadUsers();
      } else if (err instanceof ApiError) {
        setActionError(err.message || "Failed to delete account.");
      } else {
        setActionError("Failed to delete account. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="main member-layout admin-users" id="main-content" lang="en">
      <AdminSidebar />

      <div className="admin-content">
        <div className="admin-breadcrumb">
          <span>Admin</span>
          <ChevronRight size={14} aria-hidden="true" />
          <span>Users</span>
        </div>
        <header className="admin-heading">
          <div>
            <h1>User management</h1>
            <p className="muted">Review member accounts and manage account status.</p>
          </div>
        </header>

        <div className="admin-stats" aria-label="User statistics">
          {[
            { label: "Total users", value: users.length, icon: Users },
            { label: "Active accounts", value: active, icon: UserCheck },
            { label: "Locked accounts", value: users.length - active, icon: UserX },
          ].map(({ label, value, icon: Icon }) => (
            <div className="admin-stat" key={label}>
              <div>
                <span className="muted">{label}</span>
                <strong>{value}</strong>
              </div>
              <span className="admin-stat-icon">
                <Icon size={20} aria-hidden="true" />
              </span>
            </div>
          ))}
        </div>

        {loadError && (
          <div className="admin-management-error" role="alert">
            {loadError}
            <button type="button" className="button secondary" onClick={() => void loadUsers()}>
              Reload users
            </button>
          </div>
        )}

        <section className="admin-directory" aria-labelledby="admin-directory-heading">
          <div className="admin-directory-heading">
            <h2 id="admin-directory-heading">User directory</h2>
            <span className="admin-count">{users.length}</span>
          </div>
          <div className="admin-filters">
            <label className="admin-search">
              <span>Search users</span>
              <div>
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Search name, @username, email…"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </label>
            <label>
              <span>Role</span>
              <select
                value={role}
                onChange={(event) => {
                  setRole(event.target.value);
                  setPage(1);
                }}
              >
                {roleFilters.map(({ value, label }) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Status</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
              >
                {statusFilters.map(({ value, label }) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Sort by</span>
              <select
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value);
                  setPage(1);
                }}
              >
                {sortFilters.map(({ value, label }) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="admin-result-summary">
            <span role="status">
              {filtered.length} {filtered.length === 1 ? "user" : "users"}
              {hasFilters ? " found" : " in the directory"}
            </span>
            {hasFilters && (
              <button className="admin-clear" onClick={resetFilters}>
                Clear filters
              </button>
            )}
          </div>

          {roleError && <p className="admin-management-error" role="alert">{roleError}</p>}

          {!loaded ? (
            <p role="status">Loading users…</p>
          ) : visible.length ? (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <caption className="admin-sr-only">
                  User accounts, roles, and account status
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Users</th>
                    <th scope="col">Role</th>
                    <th scope="col" className="admin-reads">
                      Reads
                    </th>
                    <th scope="col" className="admin-violations">
                      Violations
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col" className="admin-joined">
                      Joined
                    </th>
                    <th scope="col">
                      <span className="admin-sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((user) => {
                    const person = toDirectoryPerson(user);
                    return (
                    <tr key={user.id}>
                      <td>
                        <div className="admin-identity">
                          <UserAvatar key={user.avatar} user={user} />
                          <div>
                            <strong
                              className="person-name"
                              style={personNameStyle(person)}
                              data-animated={person.nameStyle === "Animated gradient" || undefined}
                            >
                              {user.name}
                            </strong>
                            <span>{user.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <select
                          className="admin-role-select"
                          aria-label={`Role for ${user.name}`}
                          value={user.role}
                          disabled={!canAssignRoles || user.isSuperAdmin || busy}
                          onChange={(event) => void changeRole(user, event.target.value as UserRole)}
                        >
                          {Object.entries(roleLabels).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="admin-reads">
                        <span className="admin-metric-label">Reads</span>
                        {user.reads === null ? "—" : readFormat.format(user.reads)}
                      </td>
                      <td className="admin-violations">
                        <span className="admin-metric-label">Violations</span>
                        {user.violations === null ? "—" : user.violations}
                      </td>
                      <td>
                        <StatusBadge status={user.status} />
                      </td>
                      <td className="admin-joined">
                        {user.joinedAt ? (
                          <time dateTime={user.joinedAt}>{joinedDate(user.joinedAt)}</time>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <Link
                            className="icon-button"
                            href={`/u/${encodeURIComponent(user.username)}`}
                            aria-label={`View details for ${user.name}`}
                            title="View details"
                          >
                            <Eye size={17} aria-hidden="true" />
                          </Link>
                          <button
                            className="icon-button"
                            disabled={isSelf(user) || user.isSuperAdmin}
                            aria-label={`${user.status === "active" ? "Lock" : "Unlock"} ${user.name}`}
                            aria-describedby={
                              isSelf(user) ? `admin-self-lock-${user.id}` : undefined
                            }
                            title={
                              isSelf(user)
                                ? "You can't lock your own account."
                                : user.status === "active"
                                  ? "Lock account"
                                  : "Unlock account"
                            }
                            onClick={() => {
                              setActionError("");
                              setSelected(user);
                            }}
                          >
                            {user.status === "active" ? (
                              <LockKeyhole size={16} aria-hidden="true" />
                            ) : (
                              <UnlockKeyhole size={16} aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            className="icon-button admin-row-delete"
                            disabled={Boolean(cannotDeleteReason(user)) || busy}
                            aria-label={`Delete ${user.name}`}
                            aria-describedby={
                              isSelf(user) ? `admin-self-lock-${user.id}` : undefined
                            }
                            title={cannotDeleteReason(user) ?? "Delete account"}
                            onClick={() => {
                              setActionError("");
                              setDeleteTarget(user);
                            }}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                          {isSelf(user) && (
                            <span
                              className="admin-sr-only"
                              id={`admin-self-lock-${user.id}`}
                            >
                              You cannot lock or delete your own admin account.
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="admin-empty">
              <Search size={28} aria-hidden="true" />
              <h3>No users found</h3>
              <p className="muted">Try another search or clear the filters to see everyone.</p>
              <button className="button secondary" onClick={resetFilters}>
                Clear filters
              </button>
            </div>
          )}

          <footer className="admin-pagination">
            <p>
              {filtered.length
                ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filtered.length)} of ${filtered.length}`
                : "0 users"}
            </p>
            <nav aria-label="User pagination">
              <button
                className="icon-button"
                aria-label="Previous page"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <span>
                Page {currentPage} / {pages}
              </span>
              <button
                className="icon-button"
                aria-label="Next page"
                disabled={currentPage === pages}
                onClick={() => setPage(currentPage + 1)}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </nav>
          </footer>
        </section>
        <p className="admin-feedback" role="status">
          {feedback && (
            <>
              <Check size={16} aria-hidden="true" />
              {feedback}
            </>
          )}
        </p>
      </div>

      <Dialog
        open={selected !== null}
        onClose={() => {
          setActionError("");
          setSelected(null);
        }}
        title={`${selected?.status === "active" ? "Lock" : "Unlock"} account`}
        className="admin-user-dialog"
      >
        {selected && (
          <div lang="en">
            <span className="admin-confirm-icon">
              {selected.status === "active" ? (
                <LockKeyhole size={24} aria-hidden="true" />
              ) : (
                <UnlockKeyhole size={24} aria-hidden="true" />
              )}
            </span>
            <h2>{selected.status === "active" ? "Lock account?" : "Unlock account?"}</h2>
            <p className="admin-confirm-copy">
              Do you want to {selected.status === "active" ? "lock" : "unlock"} the account
              for <strong>{selected.name}</strong>?
            </p>
            {actionError && (
              <p className="admin-management-error" role="alert">
                {actionError}
              </p>
            )}
            <div className="admin-dialog-actions">
              <button
                className="button secondary"
                ref={(element) => {
                  if (element) element.autofocus = true;
                }}
                onClick={() => {
                  setActionError("");
                  setSelected(null);
                }}
              >
                Cancel
              </button>
              <button
                className={`button ${selected.status === "active" ? "admin-danger" : "primary"}`}
                disabled={isSelf(selected) || busy}
                onClick={changeStatus}
              >
                {busy
                  ? "Updating…"
                  : `Confirm ${selected.status === "active" ? "lock" : "unlock"}`}
              </button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => {
          setActionError("");
          setDeleteTarget(null);
        }}
        title="Delete account"
        className="admin-user-dialog"
      >
        {deleteTarget && (
          <div lang="en">
            <span className="admin-confirm-icon is-danger">
              <Trash2 size={24} aria-hidden="true" />
            </span>
            <h2>Delete account permanently?</h2>
            <p className="admin-confirm-copy">
              Delete the account for <strong>{deleteTarget.name}</strong> ({deleteTarget.email}) from
              the database? This action permanently removes the user and all owned data and cannot be
              undone.
            </p>
            {actionError && (
              <p className="admin-management-error" role="alert">
                {actionError}
              </p>
            )}
            <div className="admin-dialog-actions">
              <button
                type="button"
                className="button secondary"
                ref={(element) => {
                  if (element) element.autofocus = true;
                }}
                onClick={() => {
                  setActionError("");
                  setDeleteTarget(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button admin-danger"
                disabled={Boolean(cannotDeleteReason(deleteTarget)) || busy}
                onClick={deleteAccount}
              >
                {busy ? "Deleting…" : "Confirm delete"}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </main>
  );
}
