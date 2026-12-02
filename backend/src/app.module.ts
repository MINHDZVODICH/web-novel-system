import { RankingsModule } from "./features/rankings/rankings.module";
import { ReadingModule } from "./features/reading/reading.module";
import { LibraryModule } from "./features/library/library.module";
import { ChaptersModule } from "./features/chapters/chapters.module";
import { CommunityModule } from "./features/community/community.module";
import { ListsModule } from "./features/lists/lists.module";
import { NotificationsModule } from "./features/notifications/notifications.module";
import { SupportModule } from "./features/support/support.module";
import { Module, type DynamicModule, type Provider } from "@nestjs/common";
import { ConfigModule } from "./config/config.module";
import { RedisModule } from "./core/cache/redis.module";
import { DatabaseModule } from "./core/database/database.module";
import { CatalogModule } from "./features/catalog/catalog.module";
import { MediaModule } from "./features/media/media.module";
import { AuthModule } from "./features/auth/auth.module";
import { PoliciesModule } from "./features/policies/policies.module";
import { UsersModule } from "./features/users/users.module";
import { HealthController } from "./core/health/health.controller";
import { InternalRateLimitController } from "./core/health/internal-rate-limit.controller";
@Module({})
export class AppModule {
  static register(overrides: Provider[] = []): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(overrides),
        DatabaseModule,
        RedisModule,
        PoliciesModule,
        UsersModule,
        AuthModule,
        MediaModule,
        CatalogModule,
        ChaptersModule,
        LibraryModule,
        ReadingModule,
        RankingsModule,
        CommunityModule,
        ListsModule,
        NotificationsModule,
        SupportModule,
      ],
      controllers: [HealthController, InternalRateLimitController],
    };
  }
}
