import 'reflect-metadata';
import { loadConfig } from "../src/config/env";
import { createApp } from "../src/app.factory";
import { CREDENTIAL_PROVIDER } from "../src/core/identity/credential-provider";
import { FakeCredentialProvider } from "./helpers/fake-credential-provider";
import { APP_CONFIG } from "../src/config/env";
import { randomBytes } from "node:crypto";
import { assertTestDatabase } from "./helpers/test-database";
import { MAIL_SENDER_PORT } from "../src/core/mail/mail.tokens";
import type { MailSenderPort } from "../src/core/mail/mail.port";
import { PasswordResetService } from "../src/features/auth/password-reset.service";

class TestMailSender implements MailSenderPort {
  public sent: Array<{ to: string; resetLink: string; timestamp: number }> = [];
  async sendPasswordResetEmail(to: string, resetLink: string): Promise<void> {
    this.sent.push({ to, resetLink, timestamp: Date.now() });
  }
}

async function bootstrap() {
  process.env.NODE_ENV = 'test';
  const urlStr = process.env.TEST_DATABASE_URL;
  if (!urlStr) {
    console.error("TEST_DATABASE_URL is required");
    process.exit(1);
  }
  const url = new URL(urlStr);
  if (
    url.protocol !== 'postgresql:' ||
    (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') ||
    url.port !== '54511' ||
    (url.pathname !== '/wire_auth_20261117_test' &&
      url.pathname !== '/wire_author_20261117_test')
  ) {
    console.error("Invalid TEST_DATABASE_URL structure");
    process.exit(1);
  }

  assertTestDatabase(urlStr);

  const config = loadConfig({
    ...process.env,
    DATABASE_URL: urlStr,
    WEB_ORIGIN: 'http://127.0.0.1:54602',
    NODE_ENV: 'test',
    RANKINGS_CURSOR_SECRET: 'test-only-rankings-cursor-key-000000000000',
    JWT_SIGNING_KEY: randomBytes(32).toString('hex'),
  });

  const testMailer = new TestMailSender();

  const app = await createApp([
    { provide: APP_CONFIG, useValue: config },
    { provide: CREDENTIAL_PROVIDER, useValue: new FakeCredentialProvider() },
    { provide: MAIL_SENDER_PORT, useValue: testMailer },
  ]);

  const resetService = app.get(PasswordResetService);

  await app.listen(54601, "127.0.0.1");
  console.log("Backend server listening on 127.0.0.1:54601");

  // Intercept test-only endpoints at raw HTTP server level after listen (guarded: NODE_ENV=test, loopback only)
  const server = app.getHttpServer();
  const existingListeners = server.listeners('request').slice();
  server.removeAllListeners('request');
  server.on('request', (req: any, res: any) => {
    const remote = req.socket?.remoteAddress;
    const isLoopback =
      !remote || remote === '127.0.0.1' || remote === '::1' || remote.endsWith('127.0.0.1');

    if (process.env.NODE_ENV === 'test' && isLoopback && req.url) {
      let reqUrl: URL | null = null;
      try {
        reqUrl = new URL(req.url, 'http://127.0.0.1:54601');
      } catch {
        reqUrl = null;
      }

      if (reqUrl && req.method === 'POST' && reqUrl.pathname === '/_test/drain-reset-outbox') {
        req.resume();
        resetService.processOutboxBatch(20).then(
          (stats) => {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ success: true, ...stats }));
          },
          (err: any) => {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ success: false, error: err?.message || 'drain_failed' }));
          },
        );
        return;
      }

      if (reqUrl && req.method === 'GET' && reqUrl.pathname === '/_test/latest-reset-link') {
        const email = reqUrl.searchParams.get('email')?.toLowerCase();
        if (!email) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify({ error: 'email query parameter is required' }));
        }
        const item = testMailer.sent
          .slice()
          .reverse()
          .find((m) => m.to.toLowerCase() === email);
        if (!item) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify({ error: 'No reset email captured' }));
        }
        const token = new URL(item.resetLink).searchParams.get('token');
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ to: item.to, resetLink: item.resetLink, token }));
      }
    }

    for (const listener of existingListeners) {
      listener.call(server, req, res);
    }
  });

  const cleanup = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', cleanup);
  process.on('SIGINT', cleanup);
}

bootstrap().catch(err => { console.error(err); process.exit(1); });
