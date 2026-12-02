import { Inject, Injectable } from "@nestjs/common";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { DatabaseService } from "../../core/database/database.service";
import {
  CREDENTIAL_PROVIDER,
  type CredentialProvider,
} from "../../core/identity/credential-provider";
import { MAIL_SENDER_PORT } from "../../core/mail/mail.tokens";
import type { MailSenderPort } from "../../core/mail/mail.port";
import { RateLimiterService } from "../../core/rate-limiter/rate-limiter.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type {
  ResetConfirmationInput,
  ResetInput,
} from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";

type EncryptedToken = { iv: string; tag: string; data: string };

const MAX_OUTBOX_ATTEMPTS = 5;

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export function encryptToken(raw: string, key: Buffer): EncryptedToken {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(raw, "utf8"), cipher.final()]);
  return {
    iv: iv.toString("hex"),
    tag: cipher.getAuthTag().toString("hex"),
    data: data.toString("hex"),
  };
}

export function decryptToken(payload: EncryptedToken, key: Buffer): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(payload.iv, "hex"),
  );
  decipher.setAuthTag(Buffer.from(payload.tag, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.data, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

@Injectable()
export class PasswordResetService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CREDENTIAL_PROVIDER) private readonly provider: CredentialProvider,
    @Inject(RateLimiterService) private readonly limiter: RateLimiterService,
    @Inject(MAIL_SENDER_PORT) private readonly mail: MailSenderPort,
  ) {}

  async requestReset(input: ResetInput, clientIp: string) {
    const windowMs = 15 * 60 * 1000;
    for (const key of [`reset:ip:${clientIp}`, `reset:email:${input.email}`]) {
      const check = await this.limiter.checkLimit(key, 5, windowMs);
      if (!check.allowed)
        throw new ApiFailure(
          429,
          "RATE_LIMIT_429",
          "Too many password reset requests. Please try again later.",
          { retryAfterSeconds: check.retryAfter || 60 },
        );
    }

    const now = this.clock.now();
    await this.db.transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { emailKey: input.email },
      });
      const isActiveReady = Boolean(
        user && user.status === "active" && user.identityState === "ready" &&
        !/^local-demo:/.test(user.cognitoSubject ?? ""),
      );
      const rawToken = randomBytes(32).toString("hex");
      const tokenHash = sha256(rawToken);
      const encrypted = encryptToken(rawToken, this.config.resetTokenOutboxKey);
      const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
      const tokenId = randomUUID();
      const operationId = randomUUID();
      const targetUserId = isActiveReady ? user!.id : randomUUID();
      const eventType = isActiveReady
        ? "auth.password_reset_email"
        : "auth.password_reset_noop";

      // Uniform single outbox write for both known and unknown emails eliminates DB write timing oracle.
      await tx.$executeRaw`
        INSERT INTO outbox_events (id, type, aggregate_id, aggregate_version, payload, available_at, created_at)
        VALUES (
          ${randomUUID()}::uuid,
          ${eventType},
          ${targetUserId}::uuid,
          ${isActiveReady ? user!.version : 1},
          ${JSON.stringify({
            tokenId,
            operationId,
            userId: targetUserId,
            tokenHash,
            toEmail: isActiveReady ? user!.email : input.email,
            expiresAt: expiresAt.toISOString(),
            encryptedToken: encrypted,
          })}::jsonb,
          ${now},
          ${now}
        )
      `;
    });

    return {
      message:
        "If that email is registered, a password reset link has been sent.",
    };
  }

  async confirmReset(input: ResetConfirmationInput): Promise<void> {
    const tokenHash = sha256(input.token);
    const now = this.clock.now();

    const claimed = await this.db.transaction(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ id: string; user_id: string }>>`
        SELECT id, user_id
        FROM password_reset_tokens
        WHERE token_hash = ${tokenHash}
          AND used_at IS NULL
          AND claimed_at IS NULL
          AND expires_at > ${now}
        FOR UPDATE
      `;
      if (!row)
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Invalid or expired password reset token.",
        );

      await tx.$queryRaw`SELECT id FROM users WHERE id = ${row.user_id}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: row.user_id } });
      if (!user || user.status !== "active" || user.identityState !== "ready" ||
          /^local-demo:/.test(user.cognitoSubject ?? ""))
        throw new ApiFailure(
          400,
          "VALIDATION_400",
          "Invalid or expired password reset token.",
        );

      if (user.credentialState !== "ready") {
        throw new ApiFailure(
          409,
          "AUTH_409",
          "A credential operation is already in progress.",
        );
      }

      await tx.$executeRaw`
        UPDATE password_reset_tokens SET claimed_at = ${now} WHERE id = ${row.id}::uuid
      `;
      await tx.user.update({
        where: { id: user.id },
        data: {
          credentialState: "changing",
          credentialGeneration: { increment: 1 },
          version: { increment: 1 },
        },
      });
      await tx.refreshFamily.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });

      let op;
      try {
        op = await tx.credentialOperation.create({
          data: {
            userId: user.id,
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
      return { tokenId: row.id, userId: user.id, opId: op.id };
    });

    try {
      await this.provider.setPassword(claimed.userId, input.newPassword);
    } catch {
      await this.db
        .transaction(async (tx) => {
          await tx.user.update({
            where: { id: claimed.userId },
            data: { credentialState: "reconcile" },
          });
          await tx.credentialOperation.update({
            where: { id: claimed.opId },
            data: { state: "ambiguous" },
          });
        })
        .catch(() => undefined);
      throw new ApiFailure(
        503,
        "SERVICE_503",
        "Password reset could not be completed. Please try again.",
      );
    }

    const doneAt = this.clock.now();
    await this.db.transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE password_reset_tokens
        SET used_at = ${doneAt}
        WHERE user_id = ${claimed.userId}::uuid
          AND used_at IS NULL
          AND created_at <= ${doneAt}
      `;
      await tx.user.update({
        where: { id: claimed.userId },
        data: { credentialState: "ready" },
      });
      await tx.credentialOperation.update({
        where: { id: claimed.opId },
        data: { phase: "verified", state: "completed" },
      });
      await tx.auditLog.create({
        data: {
          actorId: claimed.userId,
          action: "user.password_reset_completed",
          resourceType: "user",
          resourceId: claimed.userId,
          createdAt: doneAt,
        },
      });
    });
  }

  async processOutboxBatch(batchSize = 10): Promise<{
    claimed: number;
    sent: number;
    expired: number;
    failed: number;
    deadlettered: number;
  }> {
    const workerId = `recon-${randomUUID().slice(0, 8)}`;
    const now = this.clock.now();
    const leaseUntil = new Date(now.getTime() + 120000);
    const events = await this.db.transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; type: string; payload: any; attempts: number }>
      >`
        SELECT id, type, payload, attempts
        FROM outbox_events
        WHERE type IN ('auth.password_reset_email', 'auth.password_reset_noop', 'auth.oauth_welcome_password')
          AND dispatched_at IS NULL
          AND attempts < ${MAX_OUTBOX_ATTEMPTS}
          AND available_at <= ${now}
          AND (lease_until IS NULL OR lease_until < ${now})
        ORDER BY available_at ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      `;
      if (rows.length) {
        const ids = rows.map((r) => r.id);
        await tx.$executeRaw`
          UPDATE outbox_events
          SET lease_until = ${leaseUntil}, locked_by = ${workerId}
          WHERE id = ANY(${ids}::uuid[])
        `;
      }
      return rows;
    });

    const stats = {
      claimed: events.length,
      sent: 0,
      expired: 0,
      failed: 0,
      deadlettered: 0,
    };
    for (const ev of events) {
      if (ev.type === "auth.password_reset_noop") {
        await this.db.client.$executeRaw`
          DELETE FROM outbox_events WHERE id = ${ev.id}::uuid AND locked_by = ${workerId}
        `;
        continue;
      }

      const payload =
        typeof ev.payload === "string" ? JSON.parse(ev.payload) : ev.payload;
      const checkNow = this.clock.now();
      const expiresAt = payload.expiresAt ? new Date(payload.expiresAt) : null;
      if (expiresAt && expiresAt.getTime() < checkNow.getTime()) {
        const count = await this.db.client.$executeRaw`
          UPDATE outbox_events
          SET dispatched_at = ${checkNow}, last_error = 'expired_before_dispatch', payload = '{}'::jsonb, lease_until = NULL, locked_by = NULL
          WHERE id = ${ev.id}::uuid AND locked_by = ${workerId}
        `;
        if (count > 0) stats.expired++;
        continue;
      }

      try {
        if (ev.type === "auth.oauth_welcome_password") {
          const user = await this.db.client.user.findUnique({
            where: { id: payload.userId },
          });
          if (!user || user.status !== "active" || user.identityState !== "ready") {
            await this.db.client.$executeRaw`
              UPDATE outbox_events
              SET dispatched_at = ${checkNow}, last_error = 'user_unavailable', payload = '{}'::jsonb, lease_until = NULL, locked_by = NULL
              WHERE id = ${ev.id}::uuid AND locked_by = ${workerId}
            `;
            continue;
          }
          if (!this.mail.sendOAuthInitialPasswordEmail) {
            throw new Error("Mail sender does not support OAuth initial password email.");
          }
          const rawPassword = decryptToken(
            payload.encryptedPassword,
            this.config.resetTokenOutboxKey,
          );
          await this.mail.sendOAuthInitialPasswordEmail(payload.toEmail, {
            username: String(payload.username || user.username),
            password: rawPassword,
            appUrl: this.config.appUrl,
          });
        } else {
          const ready = await this.db.transaction(async (tx) => {
            const user = await tx.user.findUnique({
              where: { id: payload.userId },
            });
            if (!user || user.status !== "active" || user.identityState !== "ready")
              return "user_unavailable";

            await tx.$executeRaw`
              INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, operation_id, created_at)
              VALUES (${payload.tokenId}::uuid, ${payload.userId}::uuid, ${payload.tokenHash}, ${expiresAt!}, ${payload.operationId}::uuid, ${checkNow})
              ON CONFLICT (id) DO NOTHING
            `;

            const [tok] = await tx.$queryRaw<
              Array<{ claimed_at: Date | null; used_at: Date | null }>
            >`
              SELECT claimed_at, used_at FROM password_reset_tokens WHERE id = ${payload.tokenId}::uuid
            `;
            if (tok?.claimed_at || tok?.used_at) return "already_consumed";
            return "ready";
          });

          if (ready !== "ready") {
            await this.db.client.$executeRaw`
              UPDATE outbox_events
              SET dispatched_at = ${checkNow}, last_error = ${ready}, payload = '{}'::jsonb, lease_until = NULL, locked_by = NULL
              WHERE id = ${ev.id}::uuid AND locked_by = ${workerId}
            `;
            continue;
          }

          const rawToken = decryptToken(
            payload.encryptedToken,
            this.config.resetTokenOutboxKey,
          );
          const link = `${this.config.appUrl}/login/reset-confirm?token=${rawToken}`;
          await this.mail.sendPasswordResetEmail(payload.toEmail, link);
        }

        const count = await this.db.client.$executeRaw`
          UPDATE outbox_events
          SET dispatched_at = ${this.clock.now()}, payload = '{}'::jsonb, lease_until = NULL, locked_by = NULL, last_error = NULL
          WHERE id = ${ev.id}::uuid AND locked_by = ${workerId}
        `;
        if (count > 0) stats.sent++;
      } catch (err: any) {
        const nextAttempts = ev.attempts + 1;
        const isDeadletter = nextAttempts >= MAX_OUTBOX_ATTEMPTS;
        const nowErr = this.clock.now();
        const backoffMs = Math.min(2 ** nextAttempts * 10000, 3600000);
        const nextAvailable = new Date(nowErr.getTime() + backoffMs);
        const errMsg = String(err?.message || "dispatch_failed").slice(0, 1000);
        console.error(
          `[mail-outbox] event ${ev.id} (${ev.type}) failed (attempt ${nextAttempts}/${MAX_OUTBOX_ATTEMPTS}${isDeadletter ? ", deadlettered" : ""}): ${errMsg}`,
        );

        // Terminal failures stay durably unsent (dispatched_at = NULL, locked_by = 'deadletter').
        const count = await this.db.client.$executeRaw`
          UPDATE outbox_events
          SET attempts = ${nextAttempts},
              last_error = ${errMsg},
              available_at = ${isDeadletter ? nowErr : nextAvailable},
              lease_until = NULL,
              locked_by = ${isDeadletter ? "deadletter" : null},
              dispatched_at = NULL
          WHERE id = ${ev.id}::uuid AND locked_by = ${workerId}
        `;
        if (count > 0) {
          stats.failed++;
          if (isDeadletter) stats.deadlettered++;
        }
      }
    }
    return stats;
  }
}
