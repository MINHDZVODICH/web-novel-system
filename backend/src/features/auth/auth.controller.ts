import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import {
  parseRegister,
  parseLogin,
  parseResetRequest,
  parseResetConfirm,
} from "./auth.dto";
import { CookiePolicy, type CookieReply } from "./cookie-policy";
import { PasswordResetService } from "./password-reset.service";
import {
  extractClientIp,
  type RequestWithClientIp,
} from "../../shared/utils/client-ip.util";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Controller("auth")
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(CookiePolicy) private readonly cookies: CookiePolicy,
    @Inject(PasswordResetService)
    private readonly resets: PasswordResetService,
  ) {}
  private cookieRequest(req: any, emptyBody?: unknown) {
    this.cookies.assertOrigin(req.headers.origin);
    if (
      String(req.headers["content-type"] || "")
        .split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Use an application/json request.",
      );
    if (
      emptyBody !== undefined &&
      (emptyBody === null ||
        typeof emptyBody !== "object" ||
        Array.isArray(emptyBody) ||
        Object.keys(emptyBody).length)
    )
      throw new ApiFailure(400, "VALIDATION_400", "Send an empty JSON object.");
  }
  @Post("register") register(@Body() body: unknown) {
    return this.auth.register(parseRegister(body));
  }
  @Post("login") @HttpCode(200) async login(
    @Req() req: any,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: CookieReply,
  ) {
    this.cookieRequest(req);
    const grant = await this.auth.login(parseLogin(body));
    this.cookies.set(res, grant);
    return grant.session;
  }
  @Post("refresh") @HttpCode(200) async refresh(
    @Req() req: any,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: CookieReply,
  ) {
    this.cookieRequest(req, body);
    try {
      const grant = await this.auth.refresh(
        this.cookies.read(req.headers.cookie),
      );
      this.cookies.set(res, grant);
      return grant.session;
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 401) this.cookies.clear(res);
      throw e;
    }
  }
  @Post("logout") @HttpCode(200) async logout(
    @Req() req: any,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: CookieReply,
  ) {
    this.cookieRequest(req, body);
    await this.auth.logout(this.cookies.read(req.headers.cookie));
    this.cookies.clear(res);
    return null;
  }
  @Post("password-resets") @HttpCode(202) requestPasswordReset(
    @Req() req: RequestWithClientIp,
    @Body() body: unknown,
  ) {
    return this.resets.requestReset(
      parseResetRequest(body),
      extractClientIp(req),
    );
  }
  @Post("password-reset-confirmations")
  @HttpCode(200)
  async confirmPasswordReset(@Body() body: unknown) {
    await this.resets.confirmReset(parseResetConfirm(body));
    return null;
  }
}
