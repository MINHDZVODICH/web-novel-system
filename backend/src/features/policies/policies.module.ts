import { Global, Module } from "@nestjs/common";
import { PoliciesService } from "./policies.service";
import { PoliciesController } from "./policies.controller";
import { AdminPoliciesController } from "./admin-policies.controller";
import { AdminPoliciesService } from "./admin-policies.service";
import { POLICY_ACCESS } from "../../shared/contracts/policies";

@Global()
@Module({
  controllers: [PoliciesController, AdminPoliciesController],
  providers: [
    PoliciesService,
    AdminPoliciesService,
    { provide: POLICY_ACCESS, useExisting: PoliciesService },
  ],
  exports: [POLICY_ACCESS],
})
export class PoliciesModule {}
