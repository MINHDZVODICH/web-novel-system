import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { AdminPoliciesService } from "./admin-policies.service";

@Controller("admin/policies")
@UseGuards(SessionGuard)
export class AdminPoliciesController {
  constructor(
    @Inject(AdminPoliciesService)
    private readonly adminPolicies: AdminPoliciesService,
  ) {}

  @Get(":slug")
  get(@Req() r: any, @Param("slug") slug: string) {
    return this.adminPolicies.getPolicy(r.principal, slug);
  }

  @Put(":slug")
  update(@Req() r: any, @Param("slug") slug: string, @Body() body: unknown) {
    return this.adminPolicies.updatePolicy(r.principal, slug, body);
  }

  @Post(":slug/restorations")
  @HttpCode(200)
  restore(@Req() r: any, @Param("slug") slug: string, @Body() body: unknown) {
    return this.adminPolicies.restorePolicy(r.principal, slug, body);
  }
}
