import {
  Controller,
  UseGuards,
  Get,
  Put,
  Req,
  Body,
  Param,
  Inject,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { StatusWarningPreferencesService } from "./status-warning-preferences.service";
@Controller("me/preferences/publication-status-warnings")
@UseGuards(SessionGuard)
export class StatusWarningPreferencesController {
  constructor(
    @Inject(StatusWarningPreferencesService)
    readonly service: StatusWarningPreferencesService,
  ) {}
  @Get() get(@Req() r: any) {
    return this.service.get(r.principal);
  }
  @Put(":status") set(
    @Req() r: any,
    @Param("status") status: string,
    @Body() body: unknown,
  ) {
    return this.service.set(r.principal, status, body);
  }
}
