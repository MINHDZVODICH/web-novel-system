import {
  Controller,
  UseGuards,
  Patch,
  Delete,
  Req,
  Param,
  Body,
  Headers,
  Inject,
  HttpCode,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { isUUID } from "../../shared/validation/uuid";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { WorkVisibilityService } from "./work-visibility.service";
import { WorkDeletionService } from "./work-deletion.service";
const id = (v: string) => {
  if (!isUUID(v)) throw new ApiFailure(404, "WORK_404", "Story not found.");
  return v.toLowerCase();
};
@Controller("admin/works")
@UseGuards(SessionGuard)
export class AdminWorkController {
  constructor(
    @Inject(WorkVisibilityService) readonly visibility: WorkVisibilityService,
    @Inject(WorkDeletionService) readonly deletion: WorkDeletionService,
  ) {}
  @Patch(":id/visibility") hide(
    @Req() r: any,
    @Param("id") workId: string,
    @Body() body: unknown,
  ) {
    return this.visibility.changeAsAdmin(r.principal, id(workId), body);
  }
  @Delete(":id") @HttpCode(200) remove(
    @Req() r: any,
    @Param("id") workId: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.deletion.deleteAsAdmin(r.principal, id(workId), body, key);
  }
}
