import type { components } from "./generated";
export type AuthUser = components["schemas"]["AuthUser"];
export type PublicUser = components["schemas"]["PublicUser"];
export type AuthorProfile = components["schemas"]["AuthorProfile"];
export type AdminUser = components["schemas"]["AdminUser"];
export type UserSettings = components["schemas"]["UserSettings"];
export type SettingsPatch = components["schemas"]["SettingsPatch"];
export type ProfilePatch = components["schemas"]["ProfilePatch"];
export type PasswordInput = components["schemas"]["PasswordInput"];
export type ResetInput = components["schemas"]["ResetInput"];
export type ResetConfirmationInput =
  components["schemas"]["ResetConfirmationInput"];
export type AuthSession = components["schemas"]["AuthSession"];
export type RegisterInput = components["schemas"]["RegisterInput"];
export type LoginInput = components["schemas"]["LoginInput"];
export type Principal = Readonly<{
  userId: string;
  sessionId: string;
  credentialGeneration: number;
}>;

import type { DbTx } from "../../core/database/database.service";
export interface IdentityReader {
  getAuthUser(id: string, tx?: DbTx): Promise<AuthUser>;
  getPublicAuthorByUsername(username: string): Promise<PublicUser>;
  assertSession(tx: DbTx, p: Principal): Promise<unknown>;
  assertAdmin(p: Principal): Promise<unknown>;
}
export const IDENTITY_READER = Symbol("IdentityReader");
export interface SessionAuthenticator {
  authenticate(token: string): Promise<Principal>;
}
export const SESSION_AUTHENTICATOR = Symbol("SessionAuthenticator");
export interface AuthCredentialActions {
  changePassword(p: Principal, input: PasswordInput): Promise<void>;
  verifyCurrentPassword(userId: string, currentPassword: string): Promise<void>;
  revokeAllSessions(tx: DbTx, userId: string): Promise<void>;
}
export const AUTH_CREDENTIAL_ACTIONS = Symbol("AuthCredentialActions");
export interface SessionCookieClearer {
  clear(reply: { append(name: string, value: string): unknown }): void;
}
export const SESSION_COOKIE_CLEARER = Symbol("SessionCookieClearer");
