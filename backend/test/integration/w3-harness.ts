import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { type Provider } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import { createApp } from "../../src/app.factory";
import { AppModule } from "../../src/app.module";
import { APP_CONFIG, loadConfig } from "../../src/config/env";
import { DatabaseService } from "../../src/core/database/database.service";
import {
  CREDENTIAL_PROVIDER,
  type CredentialProvider,
} from "../../src/core/identity/credential-provider";
import { CommunityModule } from "../../src/features/community/community.module";
import { ListsModule } from "../../src/features/lists/lists.module";
import { NotificationsModule } from "../../src/features/notifications/notifications.module";
import { SupportModule } from "../../src/features/support/support.module";
import { CLOCK } from "../../src/shared/contracts/clock";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { MutableClock } from "../helpers/session-fixture";
import { assertTestDatabase } from "../helpers/test-database";

export interface W3Harness {
  db: PrismaClient;
  clock: MutableClock;
  provider: FakeCredentialProvider;
  usesProductionAppModule: boolean;
  request(input: {
    method: string;
    path: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  }): Promise<{ status: number; body: any; headers: Record<string, string> }>;
  registerUser(role?: "member" | "admin"): Promise<{
    userId: string;
    username: string;
    accessToken: string;
    sessionId: string;
  }>;
  close(): Promise<void>;
}

export async function createW3Harness(): Promise<W3Harness> {
  const url = process.env.TEST_DATABASE_URL;
  assertTestDatabase(url);
  const clock = new MutableClock();
  const provider = new FakeCredentialProvider();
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

  const overrides: Provider[] = [
    { provide: APP_CONFIG, useValue: config },
    { provide: CLOCK, useValue: clock },
    { provide: CREDENTIAL_PROVIDER, useValue: provider as CredentialProvider },
  ];

  const prodImports = AppModule.register(overrides).imports ?? [];
  const usesProductionAppModule = [
    CommunityModule,
    ListsModule,
    NotificationsModule,
    SupportModule,
  ].every((m) => prodImports.includes(m));
  assert.equal(
    usesProductionAppModule,
    true,
    "Production AppModule must register CommunityModule, ListsModule, NotificationsModule, and SupportModule.",
  );

  const app = await createApp(overrides);

  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();
  const db = app.get(DatabaseService).client;

  const request: W3Harness["request"] = async (input) => {
    const headers: Record<string, string> = {
      Origin: config.webOrigin,
      ...input.headers,
    };
    if (input.token) headers.Authorization = `Bearer ${input.token}`;
    if (input.body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(baseUrl + input.path, {
      method: input.method,
      headers,
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
    });
    const body = await res.json().catch(() => null);
    return {
      status: res.status,
      body,
      headers: Object.fromEntries(res.headers),
    };
  };

  return {
    db,
    clock,
    provider,
    usesProductionAppModule,
    request,
    async registerUser(role = "member") {
      const n = randomUUID().slice(0, 8);
      const username = `u${n}`;
      const email = `${n}@example.test`;
      const password = "SecurePassword123!";
      const reg = await request({
        method: "POST",
        path: "/api/v1/auth/register",
        body: { username, email, password },
      });
      assert.equal(reg.status, 201, JSON.stringify(reg.body));
      const user = await db.user.findUniqueOrThrow({
        where: { usernameKey: username.toLowerCase() },
      });
      const userId = user.id;
      if (role === "admin") {
        await db.user.update({ where: { id: userId }, data: { role: "admin" } });
      }
      const login = await request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: { login: username, password },
      });
      assert.equal(login.status, 200, JSON.stringify(login.body));
      return {
        userId,
        username,
        accessToken: login.body.data.accessToken as string,
        sessionId: login.body.data.sessionId as string,
      };
    },
    async close() {
      await app.close();
    },
  };
}
