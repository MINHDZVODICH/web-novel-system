import type { AuthUser, Principal } from "./auth";
export type AuthorCapabilities = Pick<
  AuthUser,
  "canAuthor" | "canCreateWork" | "canEditWork" | "authorRestriction"
>;
export interface AuthorReadAccess {
  assertAllowed(principal: Principal): Promise<void>;
}
export const AUTHOR_READ_ACCESS = Symbol("AuthorReadAccess");
export const AUTHOR_WRITE_ACCESS = Symbol("AuthorWriteAccess");
// Transaction-bearing write port is bound to generated Prisma types in identity foundation A1.
import type { DbTx } from "../../core/database/database.service";
export interface AuthorWriteAccess {
  assertAllowed(tx: DbTx, principal: Principal): Promise<void>;
}

export interface AdminWorkAccess {
  assertAllowed(tx: DbTx, principal: Principal): Promise<void>;
}
export const ADMIN_WORK_ACCESS = Symbol("AdminWorkAccess");
