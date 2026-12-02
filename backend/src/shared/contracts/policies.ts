import type { DbTx } from "../../core/database/database.service";
import type { PolicyDocument } from "./catalog";
export interface PolicyAccess {
  lockCurrent(tx: DbTx, slug: PolicyDocument["slug"]): Promise<PolicyDocument>;
}
export const POLICY_ACCESS = Symbol("PolicyAccess");
