import type { PrismaClient } from "@prisma/client";
import type { Clock } from "../../src/shared/contracts/clock";
import { CLOCK } from "../../src/shared/contracts/clock";
import { APP_CONFIG, loadConfig } from "../../src/config/env";
import { DatabaseService } from "../../src/core/database/database.service";
import {
  CREDENTIAL_PROVIDER,
  type CredentialProvider,
} from "../../src/core/identity/credential-provider";
import { createApp } from "../../src/app.factory";
import { randomBytes } from "node:crypto";
import { assertTestDatabase } from "./test-database";
export interface HttpHarness {
  db: PrismaClient;
  baseUrl: string;
  request(input: {
    method: string;
    path: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
    cookie?: string;
  }): Promise<{
    status: number;
    body: any;
    setCookie: string[];
    headers: Record<string, string>;
  }>;
  resolve<T>(token: any): T;
  close(): Promise<void>;
}
export async function createHttpHarness(
  options: {
    databaseUrl?: string;
    credentialProvider?: CredentialProvider;
    clock?: Clock;
    overrides?: any[];
  } = {},
): Promise<HttpHarness> {
  const url = options.databaseUrl || process.env.TEST_DATABASE_URL;
  assertTestDatabase(url);
  const config = loadConfig({
    ...process.env,
    DATABASE_URL: url,
    NODE_ENV: "test",
    RANKINGS_CURSOR_SECRET:
      process.env.RANKINGS_CURSOR_SECRET ||
      "test-only-rankings-cursor-key-000000000000",
    JWT_SIGNING_KEY:
      process.env.JWT_SIGNING_KEY || randomBytes(32).toString("hex"),
  });
  const overrides: any[] = [{ provide: APP_CONFIG, useValue: config }];
  if (options.clock)
    overrides.push({ provide: CLOCK, useValue: options.clock });
  if (options.credentialProvider)
    overrides.push({
      provide: CREDENTIAL_PROVIDER,
      useValue: options.credentialProvider,
    });
  const app = await createApp([...overrides, ...(options.overrides || [])]);
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();
  return {
    db: app.get(DatabaseService).client,
    baseUrl,
    resolve<T>(token: any): T {
      return app.get<T>(token);
    },
    async request(input) {
      const headers: Record<string, string> = {
        Origin: config.webOrigin,
        ...input.headers,
      };
      if (input.token) headers.Authorization = "Bearer " + input.token;
      if (input.cookie) headers.Cookie = input.cookie;
      if (input.body !== undefined)
        headers["Content-Type"] = "application/json";
      const response = await fetch(baseUrl + input.path, {
        method: input.method,
        headers,
        body: input.body === undefined ? undefined : JSON.stringify(input.body),
      });
      const body = await response.json().catch(() => null);
      return {
        status: response.status,
        body,
        setCookie: response.headers.getSetCookie(),
        headers: Object.fromEntries(response.headers),
      };
    },
    async close() {
      await app.close();
    },
  };
}
