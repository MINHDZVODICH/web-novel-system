export const roleLabels = { member: "Member", admin: "Admin" } as const;
export type UserRole = keyof typeof roleLabels;
export type UserStatus = "active" | "locked";
export const statusLabels: Record<UserStatus, string> = { active: "Active", locked: "Locked" };
