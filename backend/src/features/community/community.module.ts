import { Module } from "@nestjs/common";
import { CommunityController } from "./community.controller";
import { CommunityService } from "./community.service";
import { ReportsService } from "./reports.service";

@Module({
  controllers: [CommunityController],
  providers: [CommunityService, ReportsService],
  exports: [CommunityService, ReportsService],
})
export class CommunityModule {}
