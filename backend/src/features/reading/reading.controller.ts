import { HttpCode } from "@nestjs/common";
import { ReadingRatePolicy } from "./reading-rate-policy";
import { ReadingEventService } from "./reading-event.service";
import { eventInput } from "./reading.dto";
import {
  Controller,
  Post,
  Inject,
  Req,
  Res,
  Param,
  Body,
} from "@nestjs/common";
import { ReadingIdentityService } from "./reading-identity.service";
import { ReadingTicketService } from "./reading-ticket.service";
import { parseReading, ticketInput } from "./reading.dto";
import { isUUID } from "../../shared/validation/uuid";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Controller("reading")
export class ReadingController {
  constructor(
    @Inject(ReadingRatePolicy) private readonly rate: ReadingRatePolicy,
    @Inject(ReadingEventService) private readonly events: ReadingEventService,
    @Inject(ReadingIdentityService)
    private readonly identity: ReadingIdentityService,
    @Inject(ReadingTicketService)
    private readonly tickets: ReadingTicketService,
  ) {}
  @Post("works/:workId/chapters/:chapterId/tickets") async ticket(
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
    @Param("workId") w: string,
    @Param("chapterId") c: string,
    @Body() body: unknown,
  ) {
    await this.rate.ipGate(req);
    const input = parseReading(ticketInput, body);
    if (!isUUID(w) || !isUUID(c))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Invalid reading identifier.",
      );
    const actor = await this.identity.resolve(req, res, true);
    return this.tickets.issue(
      actor,
      w.toLowerCase(),
      c.toLowerCase(),
      input.contentMode,
    );
  }
  @Post("events") @HttpCode(200) async event(
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
    @Body() raw: unknown,
  ) {
    await this.rate.ipGate(req);
    const input = parseReading(eventInput, raw);
    const actor = await this.identity.resolve(req, res, false);
    return this.events.record(actor, input);
  }
}
