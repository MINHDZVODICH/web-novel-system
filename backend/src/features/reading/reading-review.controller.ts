import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  HttpCode,
} from "@nestjs/common";
import { z } from "zod";
import { SessionGuard } from "../../shared/guards/session.guard";
import { parseReading } from "./reading.dto";
import { ReadingReviewService } from "./reading-review.service";
const query = z
  .object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(36),
    state: z
      .enum(["quarantined", "eligible", "rejected"])
      .default("quarantined"),
  })
  .strict();
const command = z
  .object({
    decision: z.enum(["accept", "reject"]),
    reason: z.string().trim().min(1).max(500),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
@Controller("admin/reading-events")
@UseGuards(SessionGuard)
export class ReadingReviewController {
  constructor(
    @Inject(ReadingReviewService) private review: ReadingReviewService,
  ) {}
  @Get() list(@Req() r: any, @Query() q: unknown) {
    return this.review.list(r.principal, parseReading(query, q));
  }
  @Post(":id/decision") @HttpCode(200) decide(
    @Req() r: any,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return this.review.decide(
      r.principal,
      parseReading(z.uuid(), id),
      parseReading(command, b),
    );
  }
}
