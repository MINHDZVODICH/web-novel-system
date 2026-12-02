import { ARCHIVE_STORAGE } from "../core/storage/archive-storage";
import { S3ArchiveStorage } from "../core/storage/s3-archive-storage";
import {
  Global,
  Module,
  type DynamicModule,
  type Provider,
} from "@nestjs/common";
import { PostgresCredentialProvider } from "../core/identity/postgres-credential-provider";
import { CREDENTIAL_PROVIDER } from "../core/identity/credential-provider";
import { MAIL_SENDER_PORT } from "../core/mail/mail.tokens";
import { SesMailAdapter } from "../core/mail/ses-mail.adapter";
import { SmtpMailAdapter } from "../core/mail/smtp-mail.adapter";
import {
  MEDIA_RECONCILIATION,
  MEDIA_STORAGE,
} from "../core/storage/media-storage";
import { S3MediaStorage } from "../core/storage/s3-media-storage";
import { LocalAssetBridgeMediaStorage } from "../core/storage/local-asset-bridge-storage";
import { APP_CONFIG, loadConfig, type AppConfig } from "./env";
import { CLOCK, SystemClock } from "../shared/contracts/clock";
@Global()
@Module({})
export class ConfigModule {
  static register(overrides: Provider[] = []): DynamicModule {
    const providers: Provider[] = [
      { provide: APP_CONFIG, useFactory: () => loadConfig(process.env) },
      { provide: CLOCK, useClass: SystemClock },
      {
        provide: CREDENTIAL_PROVIDER,
        useClass: PostgresCredentialProvider,
      },
      {
        provide: MAIL_SENDER_PORT,
        useFactory: (config: AppConfig) =>
          config.smtp ? new SmtpMailAdapter(config) : new SesMailAdapter(config),
        inject: [APP_CONFIG],
      },
      {
        provide: MEDIA_STORAGE,
        useFactory: (config: any) => {
          if (config.localAssetBridge && config.nodeEnv !== "production") {
            const s3Storage = new S3MediaStorage(config);
            return new LocalAssetBridgeMediaStorage(config, s3Storage);
          }
          return new S3MediaStorage(config);
        },
        inject: [APP_CONFIG],
      },
      {
        provide: ARCHIVE_STORAGE,
        useFactory: (config: any) => new S3ArchiveStorage(config),
        inject: [APP_CONFIG],
      },
      { provide: MEDIA_RECONCILIATION, useExisting: MEDIA_STORAGE },
      ...overrides,
    ];
    const tokens = providers.map((p) =>
      typeof p === "function" ? p : (p as { provide: any }).provide,
    );
    return {
      module: ConfigModule,
      global: true,
      providers,
      exports: [...new Set(tokens)],
    };
  }
}
