import { Controller, Get, Inject, Param } from "@nestjs/common";
import { PoliciesService } from "./policies.service";
@Controller("policies")
export class PoliciesController {
  constructor(
    @Inject(PoliciesService) private readonly policies: PoliciesService,
  ) {}
  @Get(":slug") get(@Param("slug") slug: string) {
    return this.policies.getDocument(slug);
  }
}
