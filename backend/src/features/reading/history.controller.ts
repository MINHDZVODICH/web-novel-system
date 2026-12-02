import {
  Controller,
  UseGuards,
  Get,
  Put,
  Inject,
  Req,
  Param,
  Body,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import { SessionGuard } from "../../shared/guards/session.guard";
import { parseReading } from "./reading.dto";
import { HistoryService } from "./history.service";
export const historyInput = z
  .object({
    chapterId: z.uuid().transform((x) => x.toLowerCase()),
    percent: z.number().min(0).max(100),
    eventId: z.uuid().transform((x) => x.toLowerCase()),
  })
  .strict();
export const historyQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(36),
    q: z.string().trim().max(100).optional(),
    order: z.enum(["newest", "oldest"]).default("newest"),
  })
  .strict();
@Controller("me/history")
@UseGuards(SessionGuard)
export class HistoryController {
  constructor(@Inject(HistoryService) private history: HistoryService) {}
  @Get() list(@Req() r: any, @Query() q: unknown) {
    return this.history.list(r.principal, parseReading(historyQuery, q));
  }
  @Get(":id") get(@Req() r: any, @Param("id") id: string) {
    return this.history.get(
      r.principal,
      parseReading(
        z.uuid().transform((x) => x.toLowerCase()),
        id,
      ),
    );
  }
  @Put(":id") save(@Req() r: any, @Param("id") id: string, @Body() b: unknown) {
    return this.history.save(
      r.principal,
      parseReading(
        z.uuid().transform((x) => x.toLowerCase()),
        id,
      ),
      parseReading(historyInput, b),
    );
  }
}
