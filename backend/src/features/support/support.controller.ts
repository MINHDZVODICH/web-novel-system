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
import {
  SESSION_AUTHENTICATOR,
  type Principal,
  type SessionAuthenticator,
} from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { SessionGuard } from "../../shared/guards/session.guard";
import { SupportService } from "./support.service";

async function optionalPrincipal(
  req: any,
  auth: SessionAuthenticator,
): Promise<Principal | undefined> {
  const header = req?.headers?.authorization;
  if (header === undefined) return undefined;
  const match =
    typeof header === "string"
      ? /^Bearer ([A-Za-z0-9._-]+)$/i.exec(header)
      : null;
  if (!match) {
    throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
  }
  return auth.authenticate(match[1]);
}

@Controller()
export class SupportController {
  constructor(
    @Inject(SupportService) private readonly support: SupportService,
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
  ) {}

  @Post("contact-messages")
  @HttpCode(201)
  async submitContact(@Req() r: any, @Body() body: unknown) {
    const p = await optionalPrincipal(r, this.auth);
    return this.support.submitContact(body, p);
  }

  @Get("admin/contact-messages")
  @UseGuards(SessionGuard)
  listAdminContacts(@Req() r: any, @Query() query: unknown) {
    return this.support.listAdminContacts(r.principal, query);
  }

  @Patch("admin/contact-messages/:messageId")
  @UseGuards(SessionGuard)
  updateContactMessage(
    @Req() r: any,
    @Param("messageId") messageId: string,
    @Body() body: unknown,
  ) {
    return this.support.updateContactMessage(r.principal, messageId, body);
  }

  @Get("admin/feedback")
  @UseGuards(SessionGuard)
  listAdminFeedback(@Req() r: any, @Query() query: unknown) {
    return this.support.listAdminFeedback(r.principal, query);
  }

  @Patch("admin/feedback/:postId")
  @UseGuards(SessionGuard)
  updateFeedback(
    @Req() r: any,
    @Param("postId") postId: string,
    @Body() body: unknown,
  ) {
    return this.support.updateFeedback(r.principal, postId, body);
  }
}
