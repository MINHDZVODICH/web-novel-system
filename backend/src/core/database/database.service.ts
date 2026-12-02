import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { APP_CONFIG, type AppConfig } from "../../config/env";
export type DbTx = Prisma.TransactionClient;
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly client: PrismaClient;
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: 2000,
        max: 10,
      }),
    });
  }
  transaction<T>(run: (tx: DbTx) => Promise<T>): Promise<T> {
    return this.client.$transaction(run, { maxWait: 5000, timeout: 10000 });
  }
  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`;
  }
  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
