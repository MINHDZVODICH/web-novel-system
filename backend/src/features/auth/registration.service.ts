import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../../core/database/database.service";
import {
  CREDENTIAL_PROVIDER,
  CredentialProviderError,
  type CredentialProvider,
} from "../../core/identity/credential-provider";
import {
  IDENTITY_READER,
  type IdentityReader,
} from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { AuthUser, RegisterInput } from "../../shared/contracts/auth";

@Injectable()
export class RegistrationService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CREDENTIAL_PROVIDER) private readonly provider: CredentialProvider,
    @Inject(IDENTITY_READER) private readonly users: IdentityReader,
  ) {}

  async register(input: RegisterInput): Promise<AuthUser> {
    const usernameKey = input.username.toLowerCase(),
      emailKey = input.email.toLowerCase();
    let user = await this.db.client.user.findFirst({
      where: { OR: [{ usernameKey }, { emailKey }] },
    });
    let isNew = false;
    if (
      user &&
      (user.usernameKey !== usernameKey ||
        user.emailKey !== emailKey ||
        user.identityState === "ready")
    )
      throw new ApiFailure(
        409,
        "ACCOUNT_409",
        "An account with this username or email already exists.",
      );

    if (!user) {
      try {
        user = await this.db.transaction(async (tx) => {
          const row = await tx.user.create({
            data: {
              id: randomUUID(),
              username: input.username,
              usernameKey,
              email: input.email,
              emailKey,
              displayName: input.username,
              identityState: "provisioning",
              credentialState: "ready",
            },
          });
          await tx.credentialOperation.create({
            data: {
              userId: row.id,
              phase: "reserved",
              state: "pending",
            },
          });
          return row;
        });
        isNew = true;
      } catch (error: any) {
        if (error?.code === "P2002")
          throw new ApiFailure(
            409,
            "ACCOUNT_409",
            "An account with this username or email already exists.",
          );
        throw error;
      }
    }

    const id = user.id;

    // Atomically claim the provisioning operation
    const claim = await this.db.transaction(async (tx) => {
      const [lockedUser] = await tx.$queryRaw<
        Array<{
          id: string;
          identity_state: string;
          credential_state: string;
          cognito_subject: string | null;
        }>
      >`
        SELECT id, identity_state, credential_state, cognito_subject
        FROM users
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      if (!lockedUser) {
        throw new ApiFailure(
          409,
          "ACCOUNT_409",
          "An account with this username or email already exists.",
        );
      }
      if (lockedUser.identity_state === "ready") {
        throw new ApiFailure(
          409,
          "ACCOUNT_409",
          "An account with this username or email already exists.",
        );
      }
      if (lockedUser.credential_state === "changing") {
        throw new ApiFailure(
          409,
          "AUTH_409",
          "A registration or credential operation is already in progress.",
        );
      }

      await tx.user.update({
        where: { id },
        data: { credentialState: "changing" },
      });

      let op = await tx.credentialOperation.findFirst({
        where: { userId: id, state: { in: ["pending", "ambiguous"] } },
        orderBy: { createdAt: "desc" },
      });
      if (!op) {
        op = await tx.credentialOperation.create({
          data: {
            userId: id,
            phase: "reserved",
            state: "pending",
          },
        });
      }

      return {
        cognitoSubject: lockedUser.cognito_subject,
        opPhase: op.phase,
        opId: op.id,
      };
    });

    let initialPasswordAttempted = false;
    let setInitialPasswordSucceeded = false;
    try {
      let subject = claim.cognitoSubject;
      if (!subject) {
        try {
          const created = await this.provider.createUser(id);
          subject = created.subject;
        } catch (error: any) {
          if (
            error instanceof CredentialProviderError &&
            error.outcome === "already_exists"
          ) {
            const existing = await this.provider.getUser(id);
            if (!existing) throw error;
            subject = existing.subject;
          } else {
            throw error;
          }
        }
        await this.db.client.user.update({
          where: { id },
          data: { cognitoSubject: subject },
        });
      }

      if (claim.opPhase === "reserved") {
        // WRITE-AHEAD phase=password_sent persisted atomically under claimed operation BEFORE external password call
        await this.db.client.credentialOperation.update({
          where: { id: claim.opId },
          data: { phase: "password_sent" },
        });
        initialPasswordAttempted = true;
        await this.provider.setInitialPassword(id, input.password);
        setInitialPasswordSucceeded = true;
      }
      if (claim.opPhase === "password_sent" && this.provider.replayInitialPassword) {
        await this.provider.setInitialPassword(id, input.password);
      }

      const proof = await this.provider.authenticate(id, input.password);

      await this.db.transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`;
        const current = await tx.user.findUniqueOrThrow({ where: { id } });
        if (
          current.identityState !== "provisioning" ||
          current.status !== "active" ||
          (current.cognitoSubject && current.cognitoSubject !== proof.subject)
        )
          throw new Error("Identity cannot be finalized");
        await tx.user.update({
          where: { id },
          data: {
            cognitoSubject: proof.subject,
            identityState: "ready",
            credentialState: "ready",
          },
        });
        await tx.credentialOperation.update({
          where: { id: claim.opId },
          data: { phase: "verified", state: "completed" },
        });
      });

      return await this.users.getAuthUser(id);
    } catch (error) {
      if (error instanceof ApiFailure) {
        throw error;
      }

      // Only roll phase back to reserved for a proven definite pre-write rejection/unavailable outcome
      const isDefinitePreWriteError =
        initialPasswordAttempted &&
        !setInitialPasswordSucceeded &&
        error instanceof CredentialProviderError &&
        (error.outcome === "unavailable" || error.outcome === "rejected");

      let targetPhase = claim.opPhase;
      if (initialPasswordAttempted) {
        targetPhase = isDefinitePreWriteError ? "reserved" : "password_sent";
      }

      // Update claim release + phase + state in ONE row-locked transaction,
      // fenced to specific opId and claimed state (credentialState: 'changing').
      // Response mapping failure after finalization should not regress already-ready credentials.
      await this.db.transaction(async (tx) => {
        const [lockedUser] = await tx.$queryRaw<
          Array<{
            id: string;
            identity_state: string;
            credential_state: string;
          }>
        >`
          SELECT id, identity_state, credential_state
          FROM users
          WHERE id = ${id}::uuid
          FOR UPDATE
        `;

        if (
          !lockedUser ||
          lockedUser.identity_state === "ready" ||
          lockedUser.credential_state !== "changing"
        ) {
          return;
        }

        await tx.user.update({
          where: { id },
          data: { credentialState: "ready" },
        });

        await tx.credentialOperation.update({
          where: { id: claim.opId },
          data: {
            phase: targetPhase,
            state: "ambiguous",
          },
        });
      }).catch(() => undefined);

      throw new ApiFailure(
        503,
        "IDENTITY_503",
        "Account setup could not be confirmed. Retry with the same account details; your password will not be replaced.",
      );
    }
  }
}
