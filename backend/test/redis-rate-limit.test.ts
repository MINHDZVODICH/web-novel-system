import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { APP_CONFIG, loadConfig } from "../src/config/env";
import { AppModule } from "../src/app.module";
import { configureApp, createApp } from "../src/app.factory";
import { RedisService } from "../src/core/cache/redis.service";
import { DatabaseService } from "../src/core/database/database.service";
import { RateLimiterService } from "../src/core/rate-limiter/rate-limiter.service";
import { PasswordResetService } from "../src/features/auth/password-reset.service";
import { ApiFailure } from "../src/shared/filters/api-exception.filter";
import {
  extractClientIp,
  type RequestWithClientIp,
} from "../src/shared/utils/client-ip.util";

const BASE_ENV = {
  DATABASE_URL: "postgresql://novelverse:test@127.0.0.1:5432/novelverse_test",
  JWT_SIGNING_KEY: "test-signing-key-32chars-minimum-0000",
  NODE_ENV: "test",
};

test("loadConfig validates REDIS_URL, TRUST_PROXY_HOPS, and INTERNAL_PROXY_SECRET", () => {
  const defaults = loadConfig(BASE_ENV);
  assert.equal(defaults.redisUrl, undefined);
  assert.equal(defaults.trustProxyHops, 0);
  assert.equal(defaults.internalProxySecret, undefined);

  const configured = loadConfig({
    ...BASE_ENV,
    REDIS_URL: "rediss://cache.example:6379",
    TRUST_PROXY_HOPS: "2",
    INTERNAL_PROXY_SECRET: "edge-proxy-secret-value",
  });
  assert.equal(configured.redisUrl, "rediss://cache.example:6379");
  assert.equal(configured.trustProxyHops, 2);
  assert.equal(configured.internalProxySecret, "edge-proxy-secret-value");

  const plainRedis = loadConfig({
    ...BASE_ENV,
    REDIS_URL: "redis://127.0.0.1:6379/0",
    TRUST_PROXY_HOPS: "0",
  });
  assert.equal(plainRedis.redisUrl, "redis://127.0.0.1:6379/0");
  assert.equal(plainRedis.trustProxyHops, 0);

  assert.throws(
    () => loadConfig({ ...BASE_ENV, TRUST_PROXY_HOPS: "-1" }),
    /TRUST_PROXY_HOPS/,
  );
  assert.throws(
    () => loadConfig({ ...BASE_ENV, TRUST_PROXY_HOPS: "1.5" }),
    /TRUST_PROXY_HOPS/,
  );
  assert.throws(
    () => loadConfig({ ...BASE_ENV, TRUST_PROXY_HOPS: "not-an-int" }),
    /TRUST_PROXY_HOPS/,
  );
  assert.throws(
    () => loadConfig({ ...BASE_ENV, REDIS_URL: "http://bad" }),
    /REDIS_URL/,
  );
  assert.throws(
    () => loadConfig({ ...BASE_ENV, REDIS_URL: "not-a-valid-url" }),
    /REDIS_URL/,
  );
});

test("RedisService disabled mode reports disabled and fails open safely", async () => {
  const config = loadConfig(BASE_ENV);
  const redis = new RedisService({ ...config, redisUrl: undefined });

  assert.equal(redis.status(), "disabled");
  assert.equal(await redis.getJson("missing:key"), null);
  await redis.setJson("some:key", { ok: true }, 60);
  assert.equal(await redis.getNumber("counter:key", 42), 42);
  assert.equal(await redis.bumpCounter("counter:key"), 0);
  assert.equal(await redis.incrementWindow("rl:key", 60000), null);
  await redis.onModuleDestroy();
});

test("RedisService works with healthy client and degrades fail-open on ECONNRESET", async () => {
  const config = loadConfig({
    ...BASE_ENV,
    REDIS_URL: "redis://127.0.0.1:6379",
  });

  const store = new Map<string, string>();
  let failCommands = false;
  const mockClient = Object.assign(new EventEmitter(), {
    get: async (key: string) => {
      if (failCommands) throw new Error("ECONNRESET");
      return store.get(key) ?? null;
    },
    set: async (key: string, value: string) => {
      if (failCommands) throw new Error("ECONNRESET");
      store.set(key, value);
      return "OK";
    },
    incr: async (key: string) => {
      if (failCommands) throw new Error("ECONNRESET");
      const next = Number(store.get(key) ?? "0") + 1;
      store.set(key, String(next));
      return next;
    },
    eval: async (_script: string, _numKeys: number, key: string, windowMs: string) => {
      if (failCommands) throw new Error("ECONNRESET");
      const next = Number(store.get(key) ?? "0") + 1;
      store.set(key, String(next));
      return [next, Number(windowMs)];
    },
  });

  const redis = new RedisService(config, mockClient as any);
  assert.equal(redis.status(), "connected");

  await redis.setJson("novel:1", { title: "Starlight" }, 120);
  assert.deepEqual(await redis.getJson("novel:1"), { title: "Starlight" });
  assert.equal(await redis.getJson("novel:missing"), null);
  assert.equal(await redis.getNumber("epoch", 1), 1);
  assert.equal(await redis.bumpCounter("epoch"), 1);
  assert.equal(await redis.getNumber("epoch", 1), 1);
  assert.equal(await redis.bumpCounter("epoch"), 2);
  assert.equal(await redis.getNumber("epoch", 1), 2);
  assert.deepEqual(await redis.incrementWindow("win:1", 5000), {
    count: 1,
    ttlMs: 5000,
  });

  // Unhandled socket error event degrades without crashing process
  mockClient.emit("error", new Error("ECONNRESET"));
  assert.equal(redis.status(), "degraded");

  // Recovery when commands succeed again
  assert.deepEqual(await redis.getJson("novel:1"), { title: "Starlight" });
  assert.equal(redis.status(), "connected");

  // Command rejections transition to degraded and return fail-open fallbacks
  failCommands = true;
  assert.equal(await redis.getJson("novel:1"), null);
  assert.equal(redis.status(), "degraded");
  await redis.setJson("novel:2", { title: "Fallback" }, 60);
  assert.equal(redis.status(), "degraded");
  assert.equal(await redis.getNumber("epoch", 99), 99);
  assert.equal(await redis.bumpCounter("epoch"), 0);
  assert.equal(await redis.incrementWindow("win:1", 5000), null);
  assert.equal(redis.status(), "degraded");
});

test("RateLimiterService enforces limits across instances via RedisService and falls back cleanly to Map", async () => {
  const sharedCounts = new Map<string, number>();
  let useRedis = true;

  const mockRedis = {
    incrementWindow: async (key: string, windowMs: number) => {
      if (!useRedis) return null;
      const next = (sharedCounts.get(key) ?? 0) + 1;
      sharedCounts.set(key, next);
      return { count: next, ttlMs: windowMs - 1500 };
    },
  } as unknown as RedisService;

  const limiterA = new RateLimiterService(mockRedis);
  const limiterB = new RateLimiterService(mockRedis);

  assert.deepEqual(await limiterA.checkLimit("ip:198.51.100.77", 3, 60000), {
    allowed: true,
  });
  assert.deepEqual(await limiterB.checkLimit("ip:198.51.100.77", 3, 60000), {
    allowed: true,
  });
  assert.deepEqual(await limiterA.checkLimit("ip:198.51.100.77", 3, 60000), {
    allowed: true,
  });

  const deniedB = await limiterB.checkLimit("ip:198.51.100.77", 3, 60000);
  assert.equal(deniedB.allowed, false);
  assert.equal(deniedB.retryAfter, 59);

  // Fallback when RedisService.incrementWindow returns null
  useRedis = false;
  const fallbackLimiter = new RateLimiterService(mockRedis);
  assert.deepEqual(await fallbackLimiter.checkLimit("fallback:1", 2, 30000), {
    allowed: true,
  });
  assert.deepEqual(await fallbackLimiter.checkLimit("fallback:1", 2, 30000), {
    allowed: true,
  });
  const fallbackDenied = await fallbackLimiter.checkLimit("fallback:1", 2, 30000);
  assert.equal(fallbackDenied.allowed, false);
  assert.ok((fallbackDenied.retryAfter ?? 0) >= 1);
});

test("TRUST_PROXY_HOPS configures Express proxy IP resolution and HealthController reports Redis status", async () => {
  const fakeDb = {
    client: { $queryRaw: async () => [], $disconnect: async () => undefined },
    transaction: (fn: any) => fn({}),
    ping: async () => undefined,
    onModuleDestroy: async () => undefined,
  };

  // Verify createApp applies Express trust proxy setting from APP_CONFIG
  const directApp = await createApp([
    {
      provide: APP_CONFIG,
      useValue: loadConfig({ ...BASE_ENV, TRUST_PROXY_HOPS: "2" }),
    },
  ]);
  try {
    const expressInstance = directApp.getHttpAdapter().getInstance() as any;
    assert.equal(expressInstance.get("trust proxy"), 2);
  } finally {
    await directApp.close();
  }

  // Verify TRUST_PROXY_HOPS=2 resolves rightmost-2-hop client IP via HTTP and HealthController reports disabled Redis
  const configTwoHops = loadConfig({ ...BASE_ENV, TRUST_PROXY_HOPS: "2" });
  const moduleTwoHops = await Test.createTestingModule({
    imports: [
      AppModule.register([{ provide: APP_CONFIG, useValue: configTwoHops }]),
    ],
  })
    .overrideProvider(DatabaseService)
    .useValue(fakeDb)
    .compile();

  const appTwoHops = moduleTwoHops.createNestApplication<NestExpressApplication>({
    logger: false,
    bodyParser: false,
  });
  configureApp(appTwoHops, configTwoHops);
  appTwoHops.use("/__probe/ip", (req: RequestWithClientIp, res: any) => {
    res.json({ ip: extractClientIp(req) });
  });
  await appTwoHops.init();
  await appTwoHops.listen(0, "127.0.0.1");

  try {
    const baseUrl = await appTwoHops.getUrl();
    // Global AuthModule exports RateLimiterService
    assert.ok(appTwoHops.get(RateLimiterService) instanceof RateLimiterService);

    const ipRes = await fetch(baseUrl + "/__probe/ip", {
      headers: {
        "X-Forwarded-For": "203.0.113.9, 198.51.100.77, 10.20.1.5",
      },
    });
    assert.equal(ipRes.status, 200);
    const ipBody = (await ipRes.json()) as any;
    assert.equal(ipBody.ip, "198.51.100.77");

    const readyRes = await fetch(baseUrl + "/health/ready");
    assert.equal(readyRes.status, 200);
    assert.deepEqual(await readyRes.json(), {
      status: "ok",
      redis: "disabled",
    });
  } finally {
    await appTwoHops.close();
  }

  // Verify TRUST_PROXY_HOPS=0 ignores X-Forwarded-For and HealthController reports degraded Redis
  const configZeroHops = loadConfig({ ...BASE_ENV, TRUST_PROXY_HOPS: "0" });
  const degradedRedis = new RedisService(
    loadConfig({ ...BASE_ENV, REDIS_URL: "redis://127.0.0.1:6379" }),
    {
      get: async () => {
        throw new Error("ECONNRESET");
      },
    } as any,
  );
  await degradedRedis.getJson("probe");
  assert.equal(degradedRedis.status(), "degraded");

  const moduleZeroHops = await Test.createTestingModule({
    imports: [
      AppModule.register([{ provide: APP_CONFIG, useValue: configZeroHops }]),
    ],
  })
    .overrideProvider(DatabaseService)
    .useValue(fakeDb)
    .overrideProvider(RedisService)
    .useValue(degradedRedis)
    .compile();

  const appZeroHops = moduleZeroHops.createNestApplication<NestExpressApplication>({
    logger: false,
    bodyParser: false,
  });
  configureApp(appZeroHops, configZeroHops);
  appZeroHops.use("/__probe/ip", (req: RequestWithClientIp, res: any) => {
    res.json({ ip: extractClientIp(req) });
  });
  await appZeroHops.init();
  await appZeroHops.listen(0, "127.0.0.1");

  try {
    const baseUrl = await appZeroHops.getUrl();
    const ipRes = await fetch(baseUrl + "/__probe/ip", {
      headers: {
        "X-Forwarded-For": "203.0.113.9, 198.51.100.77, 10.20.1.5",
      },
    });
    assert.equal(ipRes.status, 200);
    const ipBody = (await ipRes.json()) as any;
    assert.equal(ipBody.ip, "127.0.0.1");

    const readyRes = await fetch(baseUrl + "/health/ready");
    assert.equal(readyRes.status, 200);
    assert.deepEqual(await readyRes.json(), {
      status: "ok",
      redis: "degraded",
    });
  } finally {
    await appZeroHops.close();
  }
});

test("RedisService lazyConnect lifecycle and PasswordResetService async rate limiting", async () => {
  const lazyConfig = loadConfig({
    ...BASE_ENV,
    REDIS_URL: "redis://127.0.0.1:1",
  });
  const lazyRedis = new RedisService(lazyConfig);
  assert.equal(lazyRedis.status(), "connected");
  await lazyRedis.onModuleDestroy();

  const counts = new Map<string, number>();
  const mockRedis = {
    status: () => "connected" as const,
    incrementWindow: async (key: string, windowMs: number) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return { count: next, ttlMs: windowMs };
    },
  } as unknown as RedisService;

  const limiter = new RateLimiterService(mockRedis);
  const now = new Date("2026-11-22T00:00:00.000Z");
  const fakeTx = {
    user: { findUnique: async () => null },
    $executeRaw: async () => 1,
  };
  const fakeDb = {
    client: fakeTx,
    transaction: async (fn: any) => fn(fakeTx),
  };
  const resetService = new PasswordResetService(
    fakeDb as any,
    lazyConfig,
    { now: () => now },
    {} as any,
    limiter,
    {} as any,
  );

  for (let i = 0; i < 5; i++) {
    const res = await resetService.requestReset(
      { email: `reader${i}@example.test` },
      "198.51.100.77",
    );
    assert.match(res.message, /password reset link/i);
  }

  await assert.rejects(
    resetService.requestReset(
      { email: "reader5@example.test" },
      "198.51.100.77",
    ),
    (err: unknown) => err instanceof ApiFailure && err.status === 429 && err.code === "RATE_LIMIT_429",
  );
});

test("HealthController.ready reports connected Redis and 503 when DB fails", async () => {
  let dbHealthy = true;
  const fakeDb = {
    client: { $queryRaw: async () => [], $disconnect: async () => undefined },
    transaction: (fn: any) => fn({}),
    ping: async () => {
      if (!dbHealthy) throw new Error("DB unreachable");
    },
    onModuleDestroy: async () => undefined,
  };
  const mockConnectedRedis = {
    status: () => "connected",
    incrementWindow: async () => null,
    onModuleDestroy: async () => undefined,
  };
  const cfg = loadConfig(BASE_ENV);
  const mod = await Test.createTestingModule({
    imports: [AppModule.register([{ provide: APP_CONFIG, useValue: cfg }])],
  })
    .overrideProvider(DatabaseService)
    .useValue(fakeDb)
    .overrideProvider(RedisService)
    .useValue(mockConnectedRedis)
    .compile();

  const app = mod.createNestApplication<NestExpressApplication>({
    logger: false,
    bodyParser: false,
  });
  configureApp(app, cfg);
  await app.init();
  await app.listen(0, "127.0.0.1");

  try {
    const baseUrl = await app.getUrl();
    const okRes = await fetch(baseUrl + "/health/ready");
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), { status: "ok", redis: "connected" });

    dbHealthy = false;
    const downRes = await fetch(baseUrl + "/health/ready");
    assert.equal(downRes.status, 503);
    assert.deepEqual(await downRes.json(), { status: "unavailable" });
  } finally {
    await app.close();
  }
});
