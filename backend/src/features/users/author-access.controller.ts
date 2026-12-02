import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { SessionGuard } from "../../shared/guards/session.guard";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { AuthorAccessService } from "./author-access.service";
const input = z
  .object({
    accepted: z.literal(true),
    termsVersion: z.number().int().positive(),
  })
  .strict();
@Controller("me/author-access")
@UseGuards(SessionGuard)
export class AuthorAccessController {
  constructor(
    @Inject(AuthorAccessService) private readonly authors: AuthorAccessService,
  ) {}
  @Post() @HttpCode(200) enable(@Req() req: any, @Body() body: unknown) {
    const parsed = input.safeParse(body);
    if (!parsed.success)
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Accept the current author terms before continuing.",
      );
    return this.authors.enable(req.principal, parsed.data.termsVersion);
  }
}
