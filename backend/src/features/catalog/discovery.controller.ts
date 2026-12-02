import { Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { DiscoveryService } from "./discovery.service";
import { parsePublicMode } from "./discovery.dto";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Controller("catalog/works")
export class DiscoveryController {
  constructor(@Inject(DiscoveryService) private discovery: DiscoveryService) {}
  @Get(":medium/:slug") resolve(
    @Param("medium") medium: string,
    @Param("slug") slug: string,
    @Query() q: unknown,
  ) {
    if (medium !== "novel" || slug.length > 180)
      throw new ApiFailure(404, "WORK_404", "Story not found.");
    return this.discovery.resolve({ medium, slug }, parsePublicMode(q));
  }
}
