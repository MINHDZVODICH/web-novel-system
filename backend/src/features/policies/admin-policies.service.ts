import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DatabaseService } from "../../core/database/database.service";
import type { Principal } from "../../shared/contracts/auth";
import {
  ADMIN_WORK_ACCESS,
  type AdminWorkAccess,
} from "../../shared/contracts/author-access";
import type { PolicyDocument } from "../../shared/contracts/catalog";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { InvalidPolicyDocument, parsePolicyDocument } from "./policy-document";

type EditablePolicySlug = "rules" | "privacy";

const versionSchema = z
  .object({ expectedVersion: z.number().int().min(1).max(2147483646) })
  .strict();

const policyUpdateSchema = z
  .object({
    blocks: z.array(z.unknown()).min(1).max(200),
    expectedVersion: z.number().int().min(1).max(2147483646),
  })
  .strict();

function assertEditableSlug(slug: string): EditablePolicySlug {
  if (slug !== "rules" && slug !== "privacy") {
    throw new ApiFailure(404, "POLICY_404", "Policy not found.");
  }
  return slug;
}

@Injectable()
export class AdminPoliciesService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ADMIN_WORK_ACCESS) private readonly admin: AdminWorkAccess,
  ) {}

  async getPolicy(p: Principal, rawSlug: string): Promise<PolicyDocument> {
    const slug = assertEditableSlug(rawSlug);
    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      const doc = await tx.policyDocument.findUnique({ where: { slug } });
      if (!doc) throw new ApiFailure(404, "POLICY_404", "Policy not found.");
      return parsePolicyDocument(doc, slug);
    });
  }

  async updatePolicy(
    p: Principal,
    rawSlug: string,
    body: unknown,
  ): Promise<PolicyDocument> {
    const slug = assertEditableSlug(rawSlug);
    const parsed = policyUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid policy update.");
    }
    let validated: PolicyDocument;
    try {
      validated = parsePolicyDocument(
        {
          slug,
          version: parsed.data.expectedVersion,
          blocks: parsed.data.blocks,
          updatedAt: new Date().toISOString(),
        },
        slug,
      );
    } catch (e) {
      if (e instanceof InvalidPolicyDocument) {
        throw new ApiFailure(400, "VALIDATION_400", "Invalid policy blocks.");
      }
      throw e;
    }

    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      await tx.$queryRaw`SELECT slug FROM policy_documents WHERE slug=${slug} FOR UPDATE`;
      const current = await tx.policyDocument.findUnique({ where: { slug } });
      if (!current) throw new ApiFailure(404, "POLICY_404", "Policy not found.");
      if (current.version !== parsed.data.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "Policy has changed. Reload and try again.",
        );
      }
      const nextVersion = current.version + 1;
      const blocks = validated.blocks as unknown as Prisma.InputJsonValue;
      await tx.policyRevision.create({
        data: {
          slug,
          version: nextVersion,
          blocks,
          editorId: p.userId,
          changeSummary: "Updated via admin policies",
        },
      });
      const updated = await tx.policyDocument.update({
        where: { slug },
        data: { version: nextVersion, blocks, updatedBy: p.userId },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p.userId,
          action: "policy.update",
          resourceType: "policy",
          resourceId: slug,
          metadata: { version: nextVersion },
        },
      });
      return parsePolicyDocument(updated, slug);
    });
  }

  async restorePolicy(
    p: Principal,
    rawSlug: string,
    body: unknown,
  ): Promise<PolicyDocument> {
    const slug = assertEditableSlug(rawSlug);
    const parsed = versionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiFailure(400, "VALIDATION_400", "Invalid restore request.");
    }
    return this.db.transaction(async (tx) => {
      await this.admin.assertAllowed(tx, p);
      await tx.$queryRaw`SELECT slug FROM policy_documents WHERE slug=${slug} FOR UPDATE`;
      const current = await tx.policyDocument.findUnique({ where: { slug } });
      if (!current) throw new ApiFailure(404, "POLICY_404", "Policy not found.");
      if (current.version !== parsed.data.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "Policy has changed. Reload and try again.",
        );
      }
      const baseline = await tx.policyRevision.findUnique({
        where: { slug_version: { slug, version: 1 } },
      });
      if (!baseline) {
        throw new ApiFailure(
          404,
          "POLICY_404",
          "Baseline policy revision not found.",
        );
      }
      const nextVersion = current.version + 1;
      const blocks = baseline.blocks as Prisma.InputJsonValue;
      await tx.policyRevision.create({
        data: {
          slug,
          version: nextVersion,
          blocks,
          editorId: p.userId,
          changeSummary: "Restored baseline version 1",
        },
      });
      const updated = await tx.policyDocument.update({
        where: { slug },
        data: { version: nextVersion, blocks, updatedBy: p.userId },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: p.userId,
          action: "policy.restore",
          resourceType: "policy",
          resourceId: slug,
          metadata: { version: nextVersion, restoredFromVersion: 1 },
        },
      });
      return parsePolicyDocument(updated, slug);
    });
  }
}
