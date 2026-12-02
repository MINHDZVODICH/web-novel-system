import {
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Principal } from "../../shared/contracts/auth";
import { SessionGuard } from "../../shared/guards/session.guard";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { isUUID } from "../../shared/validation/uuid";
import { WorkStatisticsService } from "./work-statistics.service";
import type { WorkStatistics } from "./work-statistics.dto";
@Controller("works")
@UseGuards(SessionGuard)
export class WorkStatisticsController {
  constructor(
    @Inject(WorkStatisticsService)
    private readonly statistics: WorkStatisticsService,
  ) {}
  @Get(":id/statistics")
  @Header("Cache-Control", "no-store")
  get(
    @Req() req: { principal: Principal },
    @Param("id") id: string,
  ): Promise<WorkStatistics> {
    if (!isUUID(id))
      throw new ApiFailure(400, "VALIDATION_400", "Invalid story identifier.");
    return this.statistics.get(req.principal, id.toLowerCase());
  }
}
