import { Inject, Injectable } from "@nestjs/common";
import type {
  AuthCredentialActions,
  AuthSession,
  LoginInput,
  PasswordInput,
  RegisterInput,
  AuthUser,
  Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type { DbTx } from "../../core/database/database.service";
import {
  CREDENTIAL_PROVIDER,
  CredentialProviderError,
  type CredentialProvider,
} from "../../core/identity/credential-provider";
import { SessionService } from "./session.service";
import { AuthRepository } from "./auth.repository";
import { RegistrationService } from "./registration.service";
import {
  IDENTITY_READER,
  type IdentityReader,
} from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { APP_CONFIG, type AppConfig } from "../../config/env";
export const AUTH_SESSION_ISSUER = Symbol("AuthSessionIssuer");
export type SessionGrant = {
  session: AuthSession;
  refreshToken: string;
  familyExpiresAt: Date;
};
export interface SessionIssuer {
  issueSession(
    tx: DbTx,
    userId: string,
    generation: number,
  ): Promise<SessionGrant>;
}
@Injectable()
export class AuthService implements AuthCredentialActions {
  constructor(
    @Inject(AuthRepository) private readonly repo: AuthRepository,
    @Inject(RegistrationService)
    private readonly registrations: RegistrationService,
    @Inject(CREDENTIAL_PROVIDER) private readonly provider: CredentialProvider,
    @Inject(IDENTITY_READER) private readonly users: IdentityReader,
    @Inject(AUTH_SESSION_ISSUER) private readonly issuer: SessionIssuer,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}
  register(input: RegisterInput) {
    return this.registrations.register(input);
  }
  async login(input: LoginInput): Promise<SessionGrant> {
    const user = await this.repo.findByLogin(input.login);
    const invalid = () =>
      new ApiFailure(401, "AUTH_401", "Invalid username or password.");
    const locked = () =>
      new ApiFailure(
        403,
        "AUTH_403",
        "This account has been locked. Please contact an administrator.",
      );
    if (
      !user ||
      user.identityState !== "ready" ||
      user.credentialState !== "ready"
    )
      throw invalid();
    let proof: { subject: string };
    try {
      if (user.cognitoSubject === `local-demo:${user.id}`) {
        if (!this.config.localDemoPassword || input.password !== this.config.localDemoPassword)
          throw new CredentialProviderError("rejected");
        proof = { subject: user.cognitoSubject };
      } else {
        proof = await this.provider.authenticate(user.id, input.password);
      }
    } catch (e) {
      if (e instanceof CredentialProviderError && e.outcome === "rejected")
        throw invalid();
      throw new ApiFailure(
        503,
        "IDENTITY_503",
        "Sign-in is currently unavailable.",
      );
    }
    const matchesSubject = (expected: string | null) =>
      expected === proof.subject ||
      (expected === null && proof.subject === `password:${user.id}`);
    if (!matchesSubject(user.cognitoSubject)) throw invalid();
    if (user.status === "locked") throw locked();
    if (user.status !== "active") throw invalid();
    return this.repo.db.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${user.id}::uuid FOR UPDATE`;
      const current = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      if (
        current.credentialGeneration !== user.credentialGeneration ||
        !matchesSubject(current.cognitoSubject) ||
        current.identityState !== "ready" ||
        current.credentialState !== "ready"
      )
        throw invalid();
      if (current.status === "locked") throw locked();
      if (current.status !== "active") throw invalid();
      return this.issuer.issueSession(tx, user.id, user.credentialGeneration);
    });
  }
  refresh(raw: string | undefined) {
    return this.sessions.refresh(raw);
  }
  logout(raw: string | undefined) {
    return this.sessions.logout(raw);
  }
  authenticate(token: string) {
    return this.sessions.authenticate(token);
  }
  getMe(p: Principal): Promise<AuthUser> {
    return this.users.getAuthUser(p.userId);
  }
  async verifyCurrentPassword(
    userId: string,
    currentPassword: string,
  ): Promise<void> {
    try {
      await this.provider.authenticate(userId, currentPassword);
    } catch (e) {
      if (e instanceof CredentialProviderError && e.outcome === "rejected")
        throw new ApiFailure(
          401,
          "AUTH_401",
          "Current password is incorrect.",
        );
      throw new ApiFailure(
        503,
        "IDENTITY_503",
        "Identity verification is currently unavailable.",
      );
    }
  }
  async revokeAllSessions(tx: DbTx, userId: string): Promise<void> {
    await tx.refreshFamily.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
  }
  async changePassword(p: Principal, input: PasswordInput): Promise<void> {
    const now = this.clock.now();
    const pre = await this.repo.db.client.user.findUnique({
      where: { id: p.userId },
    });
    if (!pre || pre.status !== "active" || pre.identityState !== "ready")
      throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
    if (pre.credentialState !== "ready") {
      if (
        pre.credentialState === "changing" &&
        now.getTime() - pre.updatedAt.getTime() > 10 * 60 * 1000
      ) {
        await this.repo.db.client.user.updateMany({
          where: { id: p.userId, credentialState: "changing" },
          data: { credentialState: "reconcile" },
        });
      }
      throw new ApiFailure(
        409,
        "AUTH_409",
        "A credential operation is already in progress or requires a password reset.",
      );
    }
    if (pre.credentialGeneration !== p.credentialGeneration)
      throw new ApiFailure(401, "AUTH_401", "Authentication is required.");

    await this.verifyCurrentPassword(p.userId, input.currentPassword);

    const opId = await this.repo.db.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${p.userId}::uuid FOR UPDATE`;
      const locked = await tx.user.findUniqueOrThrow({
        where: { id: p.userId },
      });
      if (
        locked.status !== "active" ||
        locked.identityState !== "ready" ||
        locked.credentialGeneration !== p.credentialGeneration
      )
        throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
      if (locked.credentialState !== "ready")
        throw new ApiFailure(
          409,
          "AUTH_409",
          "A credential operation is already in progress.",
        );
      await tx.user.update({
        where: { id: p.userId },
        data: {
          credentialState: "changing",
          credentialGeneration: { increment: 1 },
          version: { increment: 1 },
        },
      });
      await this.revokeAllSessions(tx, p.userId);
      let op;
      try {
        op = await tx.credentialOperation.create({
          data: {
            userId: p.userId,
            phase: "password_sent",
            state: "pending",
            createdAt: now,
          },
        });
      } catch (error: any) {
        if (error?.code === "P2002") {
          throw new ApiFailure(
            409,
            "AUTH_409",
            "A credential operation is already in progress.",
          );
        }
        throw error;
      }
      return op.id;
    });

    try {
      await this.provider.setPassword(p.userId, input.newPassword);
    } catch {
      await this.repo.db
        .transaction(async (tx) => {
          await tx.user.update({
            where: { id: p.userId },
            data: { credentialState: "reconcile" },
          });
          await tx.credentialOperation.update({
            where: { id: opId },
            data: { state: "ambiguous" },
          });
        })
        .catch(() => undefined);
      throw new ApiFailure(
        503,
        "SERVICE_503",
        "Password update failed. Please try again or reset your password.",
      );
    }

    const doneAt = this.clock.now();
    await this.repo.db.transaction(async (tx) => {
      await tx.user.update({
        where: { id: p.userId },
        data: { credentialState: "ready" },
      });
      await tx.credentialOperation.update({
        where: { id: opId },
        data: { phase: "verified", state: "completed" },
      });
      await tx.$executeRaw`
        UPDATE password_reset_tokens
        SET used_at = ${doneAt}
        WHERE user_id = ${p.userId}::uuid
          AND used_at IS NULL
          AND created_at <= ${doneAt}
      `;
      await tx.auditLog.create({
        data: {
          actorId: p.userId,
          action: "user.password_changed",
          resourceType: "user",
          resourceId: p.userId,
          createdAt: doneAt,
        },
      });
    });
  }
}
