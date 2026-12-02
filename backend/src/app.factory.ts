import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { NestFactory } from "@nestjs/core";
import {
  RequestMethod,
  type INestApplication,
  type Provider,
} from "@nestjs/common";
import { AppModule } from "./app.module";
import { APP_CONFIG, type AppConfig } from "./config/env";
import { ApiExceptionFilter } from "./shared/filters/api-exception.filter";
import { EnvelopeInterceptor } from "./shared/interceptors/envelope.interceptor";

export function configureApp(
  app: NestExpressApplication,
  config: AppConfig,
): void {
  if (config.trustProxyHops > 0) {
    app.set("trust proxy", config.trustProxyHops);
  }
  app.setGlobalPrefix("api/v1", {
    exclude: [
      { path: "health/live", method: RequestMethod.GET },
      { path: "health/ready", method: RequestMethod.GET },
    ],
  });
  app.use((req: any, res: any, next: () => void) => {
    req.requestId = randomUUID();
    res.setHeader("X-Request-ID", req.requestId);
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.useBodyParser("json", { limit: "512kb" });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.enableShutdownHooks();
}

export async function createApp(
  overrides: Provider[] = [],
): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register(overrides),
    {
      bodyParser: false,
      logger: false,
      abortOnError: false,
    },
  );
  configureApp(app, app.get<AppConfig>(APP_CONFIG));
  await app.init();
  return app;
}
