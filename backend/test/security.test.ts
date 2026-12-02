import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { RequestMethod } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { SignJWT } from "jose";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.factory";
import { ApiExceptionFilter } from "../src/shared/filters/api-exception.filter";
import { EnvelopeInterceptor } from "../src/shared/interceptors/envelope.interceptor";
import { APP_CONFIG, loadConfig } from "../src/config/env";
import { DatabaseService } from "../src/core/database/database.service";
import {
  CREDENTIAL_PROVIDER,
  CredentialProviderError,
} from "../src/core/identity/credential-provider";
import { CLOCK } from "../src/shared/contracts/clock";
import { extractClientIp } from "../src/shared/utils/client-ip.util";
import { JwtService } from "../src/features/auth/jwt.service";
import { ConfigModule } from "../src/config/config.module";
import { MAIL_SENDER_PORT } from "../src/core/mail/mail.tokens";
import { SesMailAdapter } from "../src/core/mail/ses-mail.adapter";
import { SmtpMailAdapter } from "../src/core/mail/smtp-mail.adapter";

const VALID_SIGNING_KEY =
  "integration-security-test-signing-key-32chars-minimum";

test("loadConfig fails closed on missing, weak, or placeholder secrets", () => {
  assert.throws(() =>
    loadConfig({ DATABASE_URL: "postgresql://localhost:5432/db" }),
  );
  assert.throws(() =>
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: "short-key",
    }),
  );
  assert.throws(() =>
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: "CHANGE_ME_0000000000000000000000000000000",
    }),
  );
  assert.throws(() =>
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
      NODE_ENV: "production",
    }),
  );
  assert.throws(() =>
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
      NODE_ENV: "production",
      RESET_TOKEN_OUTBOX_KEY: "not-64-hex",
    }),
  );
});

test("extractClientIp ignores spoofed X-Forwarded-For headers", () => {
  const ip = extractClientIp({
    ip: "::ffff:198.51.100.42",
    headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
  });
  assert.equal(ip, "198.51.100.42");
});

test("real Nest HTTP module/guard wiring enforces DB session, locked/revoked/generation denial, wrong-password rejection, and admin DB role", async () => {
  const now = new Date("2026-11-16T12:00:00.000Z");
  const config = loadConfig({
    DATABASE_URL: "postgresql://novelverse:test@127.0.0.1:5432/novelverse_test",
    JWT_SIGNING_KEY: VALID_SIGNING_KEY,
    NODE_ENV: "test",
  });

  const readerId = randomUUID();
  const adminId = randomUUID();
  const sessionId = randomUUID();
  const adminSessionId = randomUUID();

  let userRecord = {
    id: readerId,
    username: "reader1",
    usernameKey: "reader1",
    email: "reader1@example.test",
    emailKey: "reader1@example.test",
    displayName: "Reader One",
    penName: null as string | null,
    bio: "",
    role: "member",
    status: "active",
    cognitoSubject: "sub-reader-1",
    identityState: "ready",
    credentialState: "ready",
    credentialGeneration: 2,
    emailVerified: true,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  let familyRecord = {
    id: sessionId,
    userId: readerId,
    credentialGeneration: 2,
    expiresAt: new Date(now.getTime() + 86400000),
    revokedAt: null as Date | null,
    createdAt: now,
  };

  const fakeClient: any = {
    user: {
      findFirst: async ({ where }: any) => {
        const ors = where?.OR || [];
        const keys = ors.flatMap((c: any) =>
          [c.usernameKey, c.emailKey].filter(Boolean),
        );
        if (keys.includes(userRecord.usernameKey) || keys.includes(userRecord.emailKey)) {
          return userRecord;
        }
        return null;
      },
      findUnique: async ({ where }: any) => {
        if (where?.id === readerId) return userRecord;
        if (where?.id === adminId)
          return { ...userRecord, id: adminId, username: "admin1", usernameKey: "admin1", role: "admin", credentialGeneration: 0 };
        return null;
      },
      findMany: async () => [userRecord],
      count: async () => 1,
    },
    refreshFamily: {
      findUnique: async ({ where }: any) => {
        if (where?.id === sessionId) return familyRecord;
        if (where?.id === adminSessionId)
          return { ...familyRecord, id: adminSessionId, userId: adminId, credentialGeneration: 0 };
        return null;
      },
    },
    authorAccess: { findUnique: async () => null },
    authorRestriction: { findMany: async () => [] },
    $queryRaw: async () => [],
    $transaction: async (fn: any) => fn(fakeClient),
    $disconnect: async () => undefined,
  };

  const fakeDb = {
    client: fakeClient,
    transaction: (fn: any) => fn(fakeClient),
    ping: async () => undefined,
    onModuleDestroy: async () => undefined,
  };

  const moduleRef = await Test.createTestingModule({
    imports: [
      AppModule.register([
        { provide: APP_CONFIG, useValue: config },
        { provide: CLOCK, useValue: { now: () => now } },
        {
          provide: CREDENTIAL_PROVIDER,
          useValue: {
            createUser: async () => ({ subject: "sub" }),
            setInitialPassword: async () => undefined,
            setPassword: async () => undefined,
            authenticate: async (_id: string, pw: string) => {
              if (pw !== "CorrectPass123")
                throw new CredentialProviderError("rejected");
              return { subject: "sub-reader-1" };
            },
            getUser: async () => ({ subject: "sub-reader-1" }),
          },
        },
      ]),
    ],
  })
    .overrideProvider(DatabaseService)
    .useValue(fakeDb)
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix("api/v1", {
    exclude: [
      { path: "health/live", method: RequestMethod.GET },
      { path: "health/ready", method: RequestMethod.GET },
    ],
  });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  await app.init();
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  try {
    const jwt = app.get(JwtService);
    const readerToken = await jwt.issue(
      { userId: readerId, sessionId, credentialGeneration: 2 },
      new Date(now.getTime() + 900000),
    );
    const forgedAdminClaimToken = await new SignJWT({
      sid: sessionId,
      gen: 2,
      role: "admin",
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT", kid: "current" })
      .setSubject(readerId)
      .setIssuer("novelverse")
      .setAudience("novelverse-web")
      .setIssuedAt(Math.floor(now.getTime() / 1000))
      .setExpirationTime(Math.floor(now.getTime() / 1000) + 900)
      .sign(new TextEncoder().encode(VALID_SIGNING_KEY));
    const adminToken = await jwt.issue(
      { userId: adminId, sessionId: adminSessionId, credentialGeneration: 0 },
      new Date(now.getTime() + 900000),
    );

    // 1. Wrong password is rejected with 401
    const badLogin = await fetch(baseUrl + "/api/v1/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: config.webOrigin,
      },
      body: JSON.stringify({ login: "reader1", password: "WrongPassword1" }),
    });
    assert.equal(badLogin.status, 401);

    // 2. Valid member token reaches /api/v1/me, rejects /api/v1/admin/users even with forged role=admin claim
    const okMe = await fetch(baseUrl + "/api/v1/me", {
      headers: { Authorization: "Bearer " + readerToken },
    });
    assert.equal(okMe.status, 200);

    const forgedAdmin = await fetch(baseUrl + "/api/v1/admin/users", {
      headers: { Authorization: "Bearer " + forgedAdminClaimToken },
    });
    assert.equal(forgedAdmin.status, 403);

    // 3. Real admin token passes AdminGuard
    const realAdmin = await fetch(baseUrl + "/api/v1/admin/users", {
      headers: { Authorization: "Bearer " + adminToken },
    });
    assert.equal(realAdmin.status, 200);

    // 4. Stale credentialGeneration denied while JWT is otherwise valid
    userRecord.credentialGeneration = 3;
    assert.equal(
      (
        await fetch(baseUrl + "/api/v1/me", {
          headers: { Authorization: "Bearer " + readerToken },
        })
      ).status,
      401,
    );
    userRecord.credentialGeneration = 2;

    // 5. Locked user denied while JWT is otherwise valid
    userRecord.status = "locked";
    assert.equal(
      (
        await fetch(baseUrl + "/api/v1/me", {
          headers: { Authorization: "Bearer " + readerToken },
        })
      ).status,
      401,
    );
    userRecord.status = "active";

    // 6. Revoked session denied while JWT is otherwise valid
    familyRecord.revokedAt = now;
    assert.equal(
      (
        await fetch(baseUrl + "/api/v1/me", {
          headers: { Authorization: "Bearer " + readerToken },
        })
      ).status,
      401,
    );
  } finally {
    await app.close();
  }
});

test("SesMailAdapter fails closed when unconfigured and invokes SendEmailCommand when configured", async () => {
  const unconfigured = new SesMailAdapter(
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
    }),
  );
  await assert.rejects(
    unconfigured.sendPasswordResetEmail(
      "reader@example.test",
      "https://example.test/reset?token=secret",
    ),
    /not configured/,
  );

  const sentCommands: any[] = [];
  const configured = new SesMailAdapter(
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
      AWS_REGION: "ap-southeast-1",
      SES_FROM_EMAIL: "no-reply@example.test",
    }),
    {
      send: async (cmd: any) => {
        sentCommands.push(cmd);
        return {};
      },
    } as any,
  );
  await configured.sendPasswordResetEmail(
    "reader@example.test",
    "https://example.test/reset?token=abc",
  );
  assert.equal(sentCommands.length, 1);
  assert.equal(sentCommands[0].constructor.name, "SendEmailCommand");
  assert.equal(sentCommands[0].input.Source, "no-reply@example.test");
  assert.deepEqual(sentCommands[0].input.Destination.ToAddresses, [
    "reader@example.test",
  ]);

  await configured.sendOAuthInitialPasswordEmail(
    "oauth@example.test",
    {
      username: "g1234567890abcdef",
      password: "TempPass123456",
      appUrl: "https://novelverse.example",
    },
  );
  assert.equal(sentCommands.length, 2);
  const oauthMsg = sentCommands[1].input.Message;
  assert.match(oauthMsg.Subject.Data, /Temporary Password/i);
  assert.match(oauthMsg.Body.Text.Data, /g1234567890abcdef/);
  assert.match(oauthMsg.Body.Text.Data, /TempPass123456/);
  assert.match(oauthMsg.Body.Text.Data, /change this password immediately/i);

  const { generateOAuthTemporaryPassword } = await import("../src/features/auth/google-auth.controller");
  const gen = generateOAuthTemporaryPassword();
  assert.match(gen, /^(?=.*[A-Za-z])(?=.*[0-9])[\x21-\x7e]{14}$/);
});

test("TRUST_PROXY_HOPS trusts exact proxy hops in Express while TRUST_PROXY_HOPS=0 ignores X-Forwarded-For", async () => {
  const runProbe = async (trustProxyHops: string) => {
    const cfg = loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
      TRUST_PROXY_HOPS: trustProxyHops,
    });
    const moduleRef = await Test.createTestingModule({}).compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
      bodyParser: false,
    });
    configureApp(app, cfg);
    app.use("/__security-ip-probe", (req: any, res: any) => {
      res.json({ ip: extractClientIp(req) });
    });
    await app.init();
    await app.listen(0, "127.0.0.1");
    try {
      const res = await fetch((await app.getUrl()) + "/__security-ip-probe", {
        headers: {
          "X-Forwarded-For": "203.0.113.9, 198.51.100.77, 10.20.1.5",
        },
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as any;
      return body.ip as string;
    } finally {
      await app.close();
    }
  };

  assert.equal(await runProbe("2"), "198.51.100.77");
  assert.equal(await runProbe("0"), "127.0.0.1");
});

test("loadConfig validates SMTP settings and SmtpMailAdapter sends both email types safely", async () => {
  assert.throws(
    () =>
      loadConfig({
        DATABASE_URL: "postgresql://localhost:5432/db",
        JWT_SIGNING_KEY: VALID_SIGNING_KEY,
        SMTP_HOST: "smtp.gmail.com",
      }),
    /Incomplete SMTP configuration/,
  );

  assert.throws(
    () =>
      loadConfig({
        DATABASE_URL: "postgresql://localhost:5432/db",
        JWT_SIGNING_KEY: VALID_SIGNING_KEY,
        SMTP_HOST: "smtp.gmail.com",
        SMTP_PORT: "abc",
        SMTP_USER: "sender@example.test",
        SMTP_PASS: "app-password",
      }),
    /SMTP_PORT/,
  );

  const unconfigured = new SmtpMailAdapter(
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
    }),
  );
  await assert.rejects(
    unconfigured.sendPasswordResetEmail(
      "reader@example.test",
      "https://example.test/reset?token=secret",
    ),
    /not configured/,
  );

  const smtpConfig = loadConfig({
    DATABASE_URL: "postgresql://localhost:5432/db",
    JWT_SIGNING_KEY: VALID_SIGNING_KEY,
    SMTP_HOST: "smtp.gmail.com",
    SMTP_PORT: "465",
    SMTP_USER: "sender@example.test",
    SMTP_PASS: "app-password",
    SMTP_FROM_EMAIL: "noreply@example.test",
  });
  assert.deepEqual(smtpConfig.smtp, {
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    user: "sender@example.test",
    pass: "app-password",
    fromEmail: "noreply@example.test",
  });

  const sentMessages: Array<{
    from: string;
    to: string;
    subject: string;
    text: string;
  }> = [];
  let closed = false;
  const adapter = new SmtpMailAdapter(smtpConfig, {
    sendMail: async (mail) => {
      sentMessages.push(mail);
      return { messageId: "smtp-test-1" };
    },
    close: () => {
      closed = true;
    },
  });

  await adapter.sendPasswordResetEmail(
    "reader@example.test",
    "https://example.test/reset?token=abc",
  );
  await adapter.sendOAuthInitialPasswordEmail("oauth@example.test", {
    username: "g1234567890abcdef",
    password: "TempPass123456",
    appUrl: "https://novelverse.example",
  });
  adapter.onModuleDestroy();

  assert.equal(closed, true);
  assert.equal(sentMessages.length, 2);
  assert.equal(sentMessages[0].from, "noreply@example.test");
  assert.equal(sentMessages[0].to, "reader@example.test");
  assert.match(sentMessages[0].subject, /Reset your NovelVerse password/);
  assert.match(sentMessages[0].text, /reset\?token=abc/);

  assert.equal(sentMessages[1].from, "noreply@example.test");
  assert.equal(sentMessages[1].to, "oauth@example.test");
  assert.match(sentMessages[1].subject, /Temporary Password/);
  assert.match(sentMessages[1].text, /g1234567890abcdef/);
  assert.match(sentMessages[1].text, /TempPass123456/);
  assert.match(sentMessages[1].text, /change this password immediately/i);
});

test("ConfigModule selects SmtpMailAdapter when SMTP env vars are set and falls back to SesMailAdapter", () => {
  const mailProvider = (ConfigModule.register().providers || []).find(
    (p: any) => p?.provide === MAIL_SENDER_PORT,
  ) as { useFactory: (cfg: any) => unknown } | undefined;
  assert.ok(mailProvider && typeof mailProvider.useFactory === "function");

  const smtpAdapter = mailProvider.useFactory(
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
      SMTP_HOST: "smtp.gmail.com",
      SMTP_PORT: "587",
      SMTP_USER: "sender@example.test",
      SMTP_PASS: "app-password",
    }),
  );
  assert.ok(smtpAdapter instanceof SmtpMailAdapter);

  const sesAdapter = mailProvider.useFactory(
    loadConfig({
      DATABASE_URL: "postgresql://localhost:5432/db",
      JWT_SIGNING_KEY: VALID_SIGNING_KEY,
      AWS_REGION: "ap-southeast-1",
      SES_FROM_EMAIL: "noreply@example.test",
    }),
  );
  assert.ok(sesAdapter instanceof SesMailAdapter);
});
