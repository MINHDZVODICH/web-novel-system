import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { NotificationsService } from "./notifications.service";

@Controller("me")
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  @Get("notifications")
  list(@Req() r: any, @Query() query: unknown) {
    return this.notifications.list(r.principal, query);
  }

  @Patch("notifications/:id")
  mark(@Req() r: any, @Param("id") id: string, @Body() body: unknown) {
    return this.notifications.mark(r.principal, id, body);
  }

  @Post("notification-read-batches")
  @HttpCode(200)
  markBatch(@Req() r: any, @Body() body: unknown) {
    return this.notifications.markBatch(r.principal, body);
  }
}
