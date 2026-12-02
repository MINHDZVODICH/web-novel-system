import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Patch,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  AUTH_CREDENTIAL_ACTIONS,
  SESSION_COOKIE_CLEARER,
  type AuthCredentialActions,
  type SessionCookieClearer,
} from "../../shared/contracts/auth";
import { SessionGuard } from "../../shared/guards/session.guard";
import {
  parsePasswordInput,
  parseProfilePatch,
  parseSettingsPatch,
} from "./users.dto";
import { UsersService } from "./users.service";
import { UserProfileService } from "./user-profile.service";
import { UserSettingsService } from "./user-settings.service";

@Controller("me")
@UseGuards(SessionGuard)
export class MeController {
  constructor(
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(UserProfileService) private readonly profiles: UserProfileService,
    @Inject(UserSettingsService) private readonly settings: UserSettingsService,
    @Inject(AUTH_CREDENTIAL_ACTIONS)
    private readonly credentials: AuthCredentialActions,
    @Inject(SESSION_COOKIE_CLEARER)
    private readonly cookies: SessionCookieClearer,
  ) {}

  @Get()
  getMe(@Req() req: any) {
    return this.users.getAuthUser(req.principal.userId);
  }

  @Patch()
  @HttpCode(200)
  patchMe(@Req() req: any, @Body() body: unknown) {
    return this.profiles.updateProfile(req.principal, parseProfilePatch(body));
  }

  @Patch("password")
  @HttpCode(200)
  async patchMePassword(
    @Req() req: any,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: any,
  ) {
    await this.credentials.changePassword(
      req.principal,
      parsePasswordInput(body),
    );
    this.cookies.clear(res);
    return null;
  }

  @Get("settings")
  getSettings(@Req() req: any) {
    return this.settings.getSettings(req.principal);
  }

  @Patch("settings")
  @HttpCode(200)
  patchSettings(@Req() req: any, @Body() body: unknown) {
    return this.settings.updateSettings(
      req.principal,
      parseSettingsPatch(body),
    );
  }
}
