import { Prisma } from "@prisma/client";
import { parsePolicyDocument, InvalidPolicyDocument } from "./policy-document";
import { Inject, Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
import { DatabaseService } from "../../core/database/database.service";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { PolicyDocument } from "../../shared/contracts/catalog";
import type { PolicyAccess } from "../../shared/contracts/policies";
@Injectable()
export class PoliciesService implements PolicyAccess {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  async getDocument(slug: string): Promise<PolicyDocument> {
    return this.read(this.db.client, slug);
  }
  async lockCurrent(
    tx: DbTx,
    slug: PolicyDocument["slug"],
  ): Promise<PolicyDocument> {
    await tx.$queryRaw`SELECT slug FROM policy_documents WHERE slug=${slug} FOR SHARE`;
    return this.read(tx, slug);
  }
  private async read(tx: DbTx, slug: string): Promise<PolicyDocument> {
    if (!["author-terms", "rules", "privacy"].includes(slug))
      throw new ApiFailure(404, "POLICY_404", "Policy not found.");
    try {
      const doc = await tx.policyDocument.findUnique({ where: { slug } });
      return parsePolicyDocument(doc, slug as PolicyDocument["slug"]);
    } catch (error) {
      const unavailable =
        error instanceof Prisma.PrismaClientInitializationError ||
        (error instanceof Prisma.PrismaClientKnownRequestError &&
          [
            "P1000",
            "P1001",
            "P1002",
            "P1008",
            "P1017",
            "P2024",
            "P2037",
          ].includes(error.code));
      if (error instanceof InvalidPolicyDocument || unavailable)
        throw new ApiFailure(
          503,
          "POLICY_503",
          "The policy is currently unavailable. Please try again later.",
        );
      throw error;
    }
  }
}
