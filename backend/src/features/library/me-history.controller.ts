import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { MeHistoryService } from "./me-history.service";

@Controller("me")
@UseGuards(SessionGuard)
export class MeHistoryController {
  constructor(
    @Inject(MeHistoryService) private readonly history: MeHistoryService,
  ) {}

  @Delete("history/:workId/chapters/:chapterId")
  removeChapter(
    @Req() r: any,
    @Param("workId") workId: string,
    @Param("chapterId") chapterId: string,
  ) {
    return this.history.removeChapter(r.principal, workId, chapterId);
  }

  @Delete("history")
  clearAll(@Req() r: any) {
    return this.history.clearAll(r.principal);
  }

  @Post("history-restorations")
  @HttpCode(200)
  restore(@Req() r: any, @Body() body: unknown) {
    return this.history.restore(r.principal, body);
  }
}
