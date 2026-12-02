import { Inject, Injectable } from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type { Principal } from "../../shared/contracts/auth";
import {
  IDENTITY_READER,
  type IdentityReader,
} from "../../shared/contracts/auth";
import { JwtService } from "./jwt.service";
import type { SessionGrant, SessionIssuer } from "./auth.service";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const valid = (token: string | undefined): token is string =>
  typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
@Injectable()
export class SessionService implements SessionIssuer {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(IDENTITY_READER) private readonly users: IdentityReader,
  ) {}
  async issueSession(
    tx: DbTx,
    userId: string,
    generation: number,
  ): Promise<SessionGrant> {
    const now = this.clock.now(),
      id = randomUUID(),
      expiresAt = new Date(now.getTime() + 30 * 86400000);
    await tx.refreshFamily.create({
      data: {
        id,
        userId,
        credentialGeneration: generation,
        createdAt: now,
        expiresAt,
      },
    });
    return this.grant(tx, {
      id,
      userId,
      credentialGeneration: generation,
      expiresAt,
    });
  }
  private async grant(
    tx: DbTx,
    family: {
      id: string;
      userId: string;
      credentialGeneration: number;
      expiresAt: Date;
    },
  ): Promise<SessionGrant> {
    const now = this.clock.now();
    const raw = randomBytes(32).toString("base64url");
    await tx.refreshToken.create({
      data: { familyId: family.id, hash: hash(raw), createdAt: now },
    });
    const p = {
      userId: family.userId,
      sessionId: family.id,
      credentialGeneration: family.credentialGeneration,
    };
    return {
      refreshToken: raw,
      familyExpiresAt: family.expiresAt,
      session: {
        accessToken: await this.jwt.issue(p, new Date(now.getTime() + 900000)),
        tokenType: "Bearer",
        expiresIn: 900,
        sessionId: family.id,
        user: await this.users.getAuthUser(family.userId, tx),
      },
    };
  }
  async refresh(raw: string | undefined): Promise<SessionGrant> {
    if (!valid(raw)) throw this.unauthorized();
    const candidate = await this.db.client.refreshToken.findUnique({
      where: { hash: hash(raw) },
      include: { family: true },
    });
    if (!candidate) throw this.unauthorized();
    const result = await this.db.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.family.userId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM refresh_families WHERE id=${candidate.familyId}::uuid FOR UPDATE`;
      const family = await tx.refreshFamily.findUniqueOrThrow({
        where: { id: candidate.familyId },
      });
      const token = await tx.refreshToken.findUniqueOrThrow({
        where: { id: candidate.id },
      });
      if (family.revokedAt || family.expiresAt <= this.clock.now()) return null;
      if (token.consumedAt) {
        await tx.refreshFamily.update({
          where: { id: family.id },
          data: { revokedAt: this.clock.now() },
        });
        await tx.auditLog.create({
          data: {
            actorId: family.userId,
            action: "session.refresh_reuse",
            resourceType: "session",
            resourceId: family.id,
          },
        });
        return null;
      }
      await this.users.assertSession(tx, {
        userId: family.userId,
        sessionId: family.id,
        credentialGeneration: family.credentialGeneration,
      });
      await tx.refreshToken.update({
        where: { id: token.id },
        data: { consumedAt: this.clock.now() },
      });
      return this.grant(tx, family);
    });
    if (!result) throw this.unauthorized();
    return result;
  }
  async logout(raw: string | undefined): Promise<void> {
    if (!valid(raw)) return;
    const candidate = await this.db.client.refreshToken.findUnique({
      where: { hash: hash(raw) },
      include: { family: true },
    });
    if (!candidate) return;
    await this.db.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.family.userId}::uuid FOR UPDATE`;
      await tx.refreshFamily.updateMany({
        where: { id: candidate.familyId, revokedAt: null },
        data: { revokedAt: this.clock.now() },
      });
    });
  }
  async authenticate(token: string): Promise<Principal> {
    const principal = await this.jwt.verify(token);
    await this.users.assertSession(this.db.client, principal);
    return principal;
  }
  private unauthorized() {
    return new ApiFailure(401, "AUTH_401", "Authentication is required.");
  }
}
