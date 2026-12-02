import { UsersRankingPeopleAccess } from "./ranking-people-access";
import { RANKING_PEOPLE_ACCESS } from "../../shared/contracts/rankings";
import { ADMIN_WORK_ACCESS } from "../../shared/contracts/author-access";
import { AdminWorkGate } from "./admin-work-access";
import { StatusWarningPreferencesService } from "./status-warning-preferences.service";
import { StatusWarningPreferencesController } from "./status-warning-preferences.controller";
import { SCHEDULED_AUTHOR_ACCESS } from "../../shared/contracts/chapters";
import { ScheduledAuthorGate } from "./scheduled-author-access";
import { IDENTITY_READER } from "../../shared/contracts/auth";
import { Global, Module } from "@nestjs/common";
import { UsersService } from "./users.service";
import { AuthorAccessRepository } from "./author-access.repository";
import { AuthorAccessService } from "./author-access.service";
import { AuthorAccessController } from "./author-access.controller";
import { MeController } from "./me.controller";
import { UserProfileService } from "./user-profile.service";
import { UserSettingsService } from "./user-settings.service";
import { SocialController } from "./social.controller";
import { SocialService } from "./social.service";
import { AdminUsersController } from "./admin-users.controller";
import { AdminUsersService } from "./admin-users.service";
import {
  AUTHOR_READ_ACCESS,
  AUTHOR_WRITE_ACCESS,
} from "../../shared/contracts/author-access";
@Global()
@Module({
  controllers: [
    MeController,
    SocialController,
    AdminUsersController,
    AuthorAccessController,
    StatusWarningPreferencesController,
  ],
  providers: [
    UsersRankingPeopleAccess,
    { provide: RANKING_PEOPLE_ACCESS, useExisting: UsersRankingPeopleAccess },
    UsersService,
    UserProfileService,
    UserSettingsService,
    SocialService,
    AdminUsersService,
    AdminWorkGate,
    { provide: ADMIN_WORK_ACCESS, useExisting: AdminWorkGate },
    StatusWarningPreferencesService,
    ScheduledAuthorGate,
    { provide: SCHEDULED_AUTHOR_ACCESS, useExisting: ScheduledAuthorGate },
    { provide: IDENTITY_READER, useExisting: UsersService },
    AuthorAccessRepository,
    AuthorAccessService,
    { provide: AUTHOR_READ_ACCESS, useExisting: AuthorAccessService },
    { provide: AUTHOR_WRITE_ACCESS, useExisting: AuthorAccessService },
  ],
  exports: [
    RANKING_PEOPLE_ACCESS,
    ADMIN_WORK_ACCESS,
    UsersService,
    SCHEDULED_AUTHOR_ACCESS,
    IDENTITY_READER,
    AUTHOR_READ_ACCESS,
    AUTHOR_WRITE_ACCESS,
  ],
})
export class UsersModule {}
