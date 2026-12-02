import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.factory";
import { APP_CONFIG, loadConfig } from "../src/config/env";
import {
  RedisService,
  type RedisClientLike,
} from "../src/core/cache/redis.service";
import { DatabaseService } from "../src/core/database/database.service";
import { InternalRateLimitController } from "../src/core/health/internal-rate-limit.controller";
import { RateLimiterService } from "../src/core/rate-limiter/rate-limiter.service";
import { CatalogCacheService } from "../src/features/catalog/catalog-cache.service";
import { CatalogService } from "../src/features/catalog/catalog.service";
import { CatalogHomeService } from "../src/features/catalog/home.service";
import { PublicationStatusService } from "../src/features/catalog/publication-status.service";
import { WorkDeletionService } from "../src/features/catalog/work-deletion.service";
import { WorkVisibilityService } from "../src/features/catalog/work-visibility.service";
import { ChapterDraftService } from "../src/features/chapters/chapter-draft.service";
import { ChapterPublicationService } from "../src/features/chapters/chapter-publication.service";
import { ChapterPublicationWorker } from "../src/features/chapters/publication-worker";
import { RankingsService } from "../src/features/rankings/rankings.service";
import type { Principal } from "../src/shared/contracts/auth";
import { ApiFailure } from "../src/shared/filters/api-exception.filter";
import { ApiResult } from "../src/shared/interceptors/envelope.interceptor";

const BASE_ENV = {
  DATABASE_URL: "postgresql://novelverse:test@127.0.0.1:5432/novelverse_test",
  JWT_SIGNING_KEY: "test-signing-key-32chars-minimum-0000",
  RANKINGS_CURSOR_SECRET: "rankings-cursor-secret-32-chars-minimum",
  NODE_ENV: "test",
};

interface RecordedSet {
  key: string;
  value: string;
  ttlSeconds?: number;
}

function createInMemoryRedis(options: { failCommands?: () => boolean } = {}) {
  const store = new Map<string, string>();
  const sets: RecordedSet[] = [];
  const gets: string[] = [];

  const client: RedisClientLike = Object.assign(new EventEmitter(), {
    status: "ready",
    get: async (key: string) => {
      gets.push(key);
      if (options.failCommands?.()) throw new Error("ECONNRESET");
      return store.get(key) ?? null;
    },
    set: async (
      key: string,
      value: string,
      secondsToken?: "EX",
      seconds?: number,
    ) => {
      if (options.failCommands?.()) throw new Error("ECONNRESET");
      store.set(key, value);
      sets.push({
        key,
        value,
        ttlSeconds: secondsToken === "EX" ? seconds : undefined,
      });
      return "OK";
    },
    incr: async (key: string) => {
      if (options.failCommands?.()) throw new Error("ECONNRESET");
      const next = Number(store.get(key) ?? "0") + 1;
      store.set(key, String(next));
      return next;
    },
    eval: async (
      _script: string,
      _numKeys: number,
      key: string,
      windowMs: string,
    ) => {
      if (options.failCommands?.()) throw new Error("ECONNRESET");
      const next = Number(store.get(key) ?? "0") + 1;
      store.set(key, String(next));
      return [next, Number(windowMs)];
    },
  });

  const config = loadConfig({
    ...BASE_ENV,
    REDIS_URL: "redis://127.0.0.1:6379",
  });
  const service = new RedisService(config, client);
  return { service, store, sets, gets };
}

test("CatalogHomeService.get caches under versioned keys with safe vs all isolation and invalidates via bumpCatalogVersion", async () => {
  const { service: redis, store, sets } = createInMemoryRedis();
  const cache = new CatalogCacheService(redis);

  let queryManyCalls = 0;
  let versionTag = "first";
  const fakeDiscovery = {
    queryMany: async (queries: any[], asOf: Date) => {
      queryManyCalls++;
      return queries.map((q) => ({
        items: [
          {
            id: `${q.contentMode}:${q.sort}:${versionTag}`,
            title: `Work ${q.contentMode} ${versionTag}`,
          },
        ],
        total: 1,
        page: 1,
        limit: q.limit,
        asOf: asOf.toISOString(),
      }));
    },
  };
  const clock = { now: () => new Date("2026-11-22T10:00:00.000Z") };
  const home = new CatalogHomeService(fakeDiscovery as any, clock, cache);

  const safe1 = await home.get({ medium: "novel", contentMode: "safe" });
  assert.equal(queryManyCalls, 1);
  assert.equal(safe1.shelves[0].items[0].id, "safe:trending:first");
  const safeSet = sets.find((s) => s.key === "catalog:home:v1:novel:safe");
  assert.ok(safeSet, "expected cache write under catalog:home:v1:novel:safe");
  assert.equal(safeSet.ttlSeconds, 60);

  // Second call hits Redis and must not invoke DiscoveryService.queryMany
  const safe2 = await home.get({ medium: "novel", contentMode: "safe" });
  assert.equal(queryManyCalls, 1);
  assert.deepEqual(safe2, safe1);

  // Separate contentMode=all key does not share safe cache
  const all1 = await home.get({ medium: "novel", contentMode: "all" });
  assert.equal(queryManyCalls, 2);
  assert.equal(all1.shelves[0].items[0].id, "all:trending:first");
  assert.ok(store.has("catalog:home:v1:novel:all"));

  // O(1) version bump invalidates v1 -> v2
  assert.equal(await cache.getCatalogVersion(), 1);
  await cache.bumpCatalogVersion();
  assert.equal(await cache.getCatalogVersion(), 2);

  versionTag = "second";
  const safeAfterBump = await home.get({ medium: "novel", contentMode: "safe" });
  assert.equal(queryManyCalls, 3);
  assert.equal(safeAfterBump.shelves[0].items[0].id, "safe:trending:second");
  assert.ok(store.has("catalog:home:v2:novel:safe"));
});

test("CatalogService.taxonomies caches for 300s under versioned keys and reloads after bumpCatalogVersion", async () => {
  const { service: redis, sets } = createInMemoryRedis();
  const cache = new CatalogCacheService(redis);

  let dbCalls = 0;
  let label = "Fantasy";
  const fakeRepo = {
    db: {
      client: {
        taxonomy: {
          findMany: async () => {
            dbCalls++;
            return [
              {
                id: "tax-1",
                kind: "genre",
                slug: "fantasy",
                name: label,
                minimumContentRating: "safe",
              },
            ];
          },
          count: async () => 1,
        },
      },
    },
  };

  const catalog = new CatalogService(
    fakeRepo as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    { now: () => new Date() },
    cache,
  );

  const first = await catalog.taxonomies({ page: 1, limit: 50, kind: "genre" });
  assert.equal(dbCalls, 1);
  assert.equal(first.items[0].name, "Fantasy");
  const write = sets.find((s) => s.key.startsWith("catalog:taxonomies:v1:"));
  assert.ok(write);
  assert.equal(write.ttlSeconds, 300);

  const second = await catalog.taxonomies({ page: 1, limit: 50, kind: "genre" });
  assert.equal(dbCalls, 1);
  assert.deepEqual(second, first);

  await cache.bumpCatalogVersion();
  label = "Epic Fantasy";
  const third = await catalog.taxonomies({ page: 1, limit: 50, kind: "genre" });
  assert.equal(dbCalls, 2);
  assert.equal(third.items[0].name, "Epic Fantasy");
});

test("RankingsService.getBoard caches uncursored first page for 60s, preserves ApiResult, and bypasses cursor/snapshot queries", async () => {
  const { service: redis, sets } = createInMemoryRedis();
  const cache = new CatalogCacheService(redis);

  let txCalls = 0;
  let snapshotCreates = 0;
  const now = new Date("2026-11-22T12:00:00.000Z");

  const fakeDb = {
    client: {
      $transaction: async (fn: any) => {
        txCalls++;
        return fn({});
      },
    },
  };
  const makeSnapshot = (userId: string) => ({
    id: `snap-${userId}`,
    requesterId: userId,
    board: "works" as const,
    period: "day" as const,
    mode: "safe" as const,
    window: {
      period: "day" as const,
      start: new Date("2026-11-22T00:00:00.000Z"),
      end: new Date("2026-11-23T00:00:00.000Z"),
    },
    asOf: now,
    expiresAt: new Date("2026-11-23T12:00:00.000Z"),
    state: "ready" as const,
  });
  const fakeSnapshots = {
    create: async (p: Principal) => {
      snapshotCreates++;
      return {
        snapshot: makeSnapshot(p.userId),
        token: `snap-token-${p.userId}`,
      };
    },
    open: async (_tx: unknown, p: Principal) => makeSnapshot(p.userId),
  };
  const fakeCodec = {
    assertConfigured: () => undefined,
    decode: () => ({ afterRank: 40n }),
    encode: () => "next-cursor-token",
  };
  const sampleRow = {
    entityId: "work-1",
    rank: 1n,
    score: 150n,
    work: {
      id: "work-1",
      title: "Cached Chronicle",
      medium: "novel" as const,
      slug: "cached-chronicle",
      coverId: "cover-1",
      ownerId: "author-1",
    },
  };
  const fakePages = {
    select: async () => ({
      top: sampleRow,
      items: [sampleRow],
      hasNext: true,
      total: 41n,
      lastExaminedRank: 40n,
      checkedAt: now,
      owners: new Map([
        [
          "author-1",
          {
            id: "author-1",
            username: "writer1",
            displayName: "Writer One",
            penName: "Writer One",
          },
        ],
      ]),
    }),
  };
  const fakeWorks = {
    cover: async () => "https://cdn.example.test/cover.jpg",
  };

  const rankings = new RankingsService(
    fakeDb as any,
    fakeSnapshots as any,
    fakeCodec as any,
    fakePages as any,
    fakeWorks as any,
    cache,
  );
  const userA: Principal = {
    userId: "user-1",
    sessionId: "sess-1",
    role: "member",
    credentialGeneration: 0,
  };
  const userB: Principal = {
    userId: "user-2",
    sessionId: "sess-2",
    role: "member",
    credentialGeneration: 0,
  };

  const firstA = await rankings.getBoard(userA, "works", {
    period: "day",
    q: "",
    limit: 40,
    mode: "safe",
  });
  assert.ok(firstA instanceof ApiResult, "must return ApiResult instance");
  assert.equal(snapshotCreates, 1);
  assert.equal(txCalls, 2);
  assert.equal(firstA.data.items[0].name, "Cached Chronicle");
  assert.equal(firstA.meta.snapshot, "snap-token-user-1");
  const cacheWriteA = sets.find(
    (s) => s.key === "rankings:v1:user-1:works:day:safe::40",
  );
  assert.ok(
    cacheWriteA,
    "expected key rankings:v1:user-1:works:day:safe::40",
  );
  assert.equal(cacheWriteA.ttlSeconds, 60);

  // Repeat call from same principal hits cache and reconstructs ApiResult
  const secondA = await rankings.getBoard(userA, "works", {
    period: "day",
    q: "",
    limit: 40,
    mode: "safe",
  });
  assert.ok(secondA instanceof ApiResult, "cached value must remain ApiResult");
  assert.equal(snapshotCreates, 1);
  assert.equal(txCalls, 2);
  assert.deepEqual(secondA.data, firstA.data);
  assert.deepEqual(secondA.meta, firstA.meta);

  // Distinct principal must NOT reuse userA's cache entry or meta.snapshot
  const firstB = await rankings.getBoard(userB, "works", {
    period: "day",
    q: "",
    limit: 40,
    mode: "safe",
  });
  assert.ok(firstB instanceof ApiResult);
  assert.equal(snapshotCreates, 2);
  assert.equal(txCalls, 4);
  assert.equal(firstB.meta.snapshot, "snap-token-user-2");
  const cacheWriteB = sets.find(
    (s) => s.key === "rankings:v1:user-2:works:day:safe::40",
  );
  assert.ok(
    cacheWriteB,
    "expected key rankings:v1:user-2:works:day:safe::40",
  );
  assert.equal(cacheWriteB.ttlSeconds, 60);

  const secondB = await rankings.getBoard(userB, "works", {
    period: "day",
    q: "",
    limit: 40,
    mode: "safe",
  });
  assert.equal(snapshotCreates, 2);
  assert.equal(txCalls, 4);
  assert.equal(secondB.meta.snapshot, "snap-token-user-2");

  // Paginated request with cursor + snapshot bypasses cache
  const paged = await rankings.getBoard(userA, "works", {
    period: "day",
    q: "",
    limit: 40,
    mode: "safe",
    snapshot: "snap-token-user-1",
    cursor: "next-cursor-token",
  });
  assert.ok(paged instanceof ApiResult);
  assert.equal(txCalls, 6);

  // Snapshot-pinned first-page request also bypasses cache
  await rankings.getBoard(userA, "works", {
    period: "day",
    q: "",
    limit: 40,
    mode: "safe",
    snapshot: "snap-token-user-1",
  });
  assert.equal(txCalls, 8);
});

test("Redis outage fails open cleanly without breaking CatalogCacheService, CatalogHomeService, CatalogService, or RankingsService", async () => {
  let failRedis = false;
  const { service: redis } = createInMemoryRedis({
    failCommands: () => failRedis,
  });
  const cache = new CatalogCacheService(redis);
  const now = new Date("2026-11-22T12:00:00.000Z");

  let loaderCalls = 0;
  const home = new CatalogHomeService(
    {
      queryMany: async (queries: any[], asOf: Date) => {
        loaderCalls++;
        return queries.map(() => ({
          items: [{ id: `item-${loaderCalls}` }],
          total: 1,
          page: 1,
          limit: 12,
          asOf: asOf.toISOString(),
        }));
      },
    } as any,
    { now: () => now },
    cache,
  );

  let taxCalls = 0;
  const catalog = new CatalogService(
    {
      db: {
        client: {
          taxonomy: {
            findMany: async () => {
              taxCalls++;
              return [
                {
                  id: `tax-${taxCalls}`,
                  kind: "genre",
                  slug: `slug-${taxCalls}`,
                  name: `Genre ${taxCalls}`,
                  minimumContentRating: "safe",
                },
              ];
            },
            count: async () => 1,
          },
        },
      },
    } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    { now: () => now },
    cache,
  );

  let rankTx = 0;
  let rankSnapshots = 0;
  const makeSnapshot = (userId: string) => ({
    id: `snap-${userId}`,
    requesterId: userId,
    board: "works" as const,
    period: "day" as const,
    mode: "safe" as const,
    window: {
      period: "day" as const,
      start: new Date("2026-11-22T00:00:00.000Z"),
      end: new Date("2026-11-23T00:00:00.000Z"),
    },
    asOf: now,
    expiresAt: new Date("2026-11-23T12:00:00.000Z"),
    state: "ready" as const,
  });
  const rankings = new RankingsService(
    {
      client: {
        $transaction: async (fn: any) => {
          rankTx++;
          return fn({});
        },
      },
    } as any,
    {
      create: async (p: Principal) => {
        rankSnapshots++;
        return {
          snapshot: makeSnapshot(p.userId),
          token: `outage-snap-${rankSnapshots}`,
        };
      },
      open: async (_tx: unknown, p: Principal) => makeSnapshot(p.userId),
    } as any,
    {
      assertConfigured: () => undefined,
      encode: () => "cursor-1",
    } as any,
    {
      select: async () => {
        const row = {
          entityId: "work-1",
          rank: 1n,
          score: 42n,
          work: {
            id: "work-1",
            title: `Outage Work ${rankSnapshots}`,
            medium: "novel" as const,
            slug: "outage-work",
            coverId: "cover-1",
            ownerId: "author-1",
          },
        };
        return {
          top: row,
          items: [row],
          hasNext: false,
          total: 1n,
          lastExaminedRank: 1n,
          checkedAt: now,
          owners: new Map([
            [
              "author-1",
              {
                id: "author-1",
                username: "writer1",
                displayName: "Writer One",
                penName: "Writer One",
              },
            ],
          ]),
        };
      },
    } as any,
    { cover: async () => "https://cdn.example.test/cover.jpg" } as any,
    cache,
  );
  const principal: Principal = {
    userId: "user-outage",
    sessionId: "sess-outage",
    role: "member",
    credentialGeneration: 0,
  };

  failRedis = true;
  assert.equal(await cache.getCatalogVersion(), 1);
  await cache.bumpCatalogVersion();

  const res1 = await home.get({ medium: "novel", contentMode: "safe" });
  const res2 = await home.get({ medium: "novel", contentMode: "safe" });
  assert.equal(loaderCalls, 2);
  assert.equal(res1.shelves[0].items[0].id, "item-1");
  assert.equal(res2.shelves[0].items[0].id, "item-2");

  const tax1 = await catalog.taxonomies({ page: 1, limit: 20 });
  const tax2 = await catalog.taxonomies({ page: 1, limit: 20 });
  assert.equal(taxCalls, 2);
  assert.equal(tax1.items[0].id, "tax-1");
  assert.equal(tax2.items[0].id, "tax-2");

  const rank1 = await rankings.getBoard(principal, "works", {
    period: "day",
    q: "",
    mode: "safe",
    limit: 20,
  });
  const rank2 = await rankings.getBoard(principal, "works", {
    period: "day",
    q: "",
    mode: "safe",
    limit: 20,
  });
  assert.ok(rank1 instanceof ApiResult);
  assert.ok(rank2 instanceof ApiResult);
  assert.equal(rankSnapshots, 2);
  assert.equal(rankTx, 4);
  assert.equal(rank1.data.items[0].name, "Outage Work 1");
  assert.equal(rank2.data.items[0].name, "Outage Work 2");
  assert.equal(redis.status(), "degraded");

  // Disabled RedisService also works transparently
  const disabledCache = new CatalogCacheService(
    new RedisService({
      ...loadConfig(BASE_ENV),
      redisUrl: undefined,
    }),
  );
  assert.equal(await disabledCache.getCatalogVersion(), 1);
  await disabledCache.bumpCatalogVersion();
});

test("Mutation services bump catalog version after commit and skip bump on transaction failure", async () => {
  const { service: redis } = createInMemoryRedis();
  const cache = new CatalogCacheService(redis);
  const now = new Date("2026-11-22T12:00:00.000Z");
  const clock = { now: () => now };
  const principal: Principal = {
    userId: "owner-1",
    sessionId: "sess-1",
    role: "member",
    credentialGeneration: 0,
  };

  let shouldFailTx = false;
  const fakeTx = {
    work: {
      update: async () => ({}),
      findUniqueOrThrow: async () => ({ id: "work-1" }),
    },
    auditLog: {
      create: async () => ({}),
    },
    $queryRaw: async () => [],
  };
  const fakeDb = {
    transaction: async (fn: any) => {
      if (shouldFailTx) throw new Error("tx rollback");
      return fn(fakeTx);
    },
  };

  const visibility = new WorkVisibilityService(
    { db: fakeDb } as any,
    {} as any,
    { map: async () => ({ id: "work-1" }) } as any,
    {} as any,
    {
      lock: async () => ({
        id: "work-1",
        version: 1,
        status: "releasing",
        publishedChapterCount: 1,
        visibility: "public",
      }),
    } as any,
    clock,
    cache,
  );
  const status = new PublicationStatusService(
    { db: fakeDb } as any,
    {
      lockOwned: async () => ({
        id: "work-1",
        version: 1,
        status: "releasing",
        publishedChapterCount: 1,
      }),
    } as any,
    { map: async () => ({ id: "work-1" }) } as any,
    { assertAllowed: async () => undefined } as any,
    clock,
    cache,
  );
  const deletion = new WorkDeletionService(
    {
      db: {
        transaction: async () => ({ deletedIds: ["work-1"] }),
      },
    } as any,
    {} as any,
    {} as any,
    {} as any,
    clock,
    cache,
  );
  const chapterPub = new ChapterPublicationService(
    {
      run: async () => ({ id: "chap-1" }),
      clock,
    } as any,
    {} as any,
    cache,
  );
  const worker = new ChapterPublicationWorker(
    {
      db: {
        transaction: async () => "done" as const,
      },
      claim: async () => [],
      postpone: async () => ({ count: 1 }),
    } as any,
    {} as any,
    {} as any,
    clock,
    cache,
  );

  assert.equal(await cache.getCatalogVersion(), 1);

  shouldFailTx = true;
  await assert.rejects(
    visibility.change(principal, "work-1", {
      visibility: "hidden",
      expectedVersion: 1,
    }),
    /tx rollback/,
  );
  assert.equal(await cache.getCatalogVersion(), 1);

  shouldFailTx = false;
  await visibility.change(principal, "work-1", {
    visibility: "hidden",
    expectedVersion: 1,
  });
  assert.equal(await cache.getCatalogVersion(), 2);

  await status.changeStatus(principal, "work-1", {
    status: "completed",
    expectedVersion: 1,
  });
  assert.equal(await cache.getCatalogVersion(), 3);

  await deletion.deleteOne(
    principal,
    "work-1",
    { confirmationTitle: "My Story", expectedVersion: 1 },
    "11111111-1111-4111-8111-111111111111",
  );
  assert.equal(await cache.getCatalogVersion(), 4);

  await chapterPub.publish(
    principal,
    "work-1",
    "chap-1",
    { expectedVersion: 1, acceptedGuidelines: true },
    "22222222-2222-4222-8222-222222222222",
  );
  assert.equal(await cache.getCatalogVersion(), 5);

  await chapterPub.publishSelected(
    principal,
    "work-1",
    {
      kind: "now",
      expectedWorkVersion: 1,
      acceptedGuidelines: true,
      items: [
        {
          chapterId: "33333333-3333-4333-8333-333333333333",
          expectedVersion: 1,
        },
      ],
    },
    "44444444-4444-4444-8444-444444444444",
  );
  assert.equal(await cache.getCatalogVersion(), 6);

  const outcome = await worker.process({
    id: "sched-1",
    chapterId: "chap-1",
    revisionId: "rev-1",
    actorId: "owner-1",
    publishAt: now,
    state: "queued",
    attempts: 0,
    nextAttemptAt: now,
    leaseUntil: new Date(now.getTime() + 60000),
    holder: "worker-1",
    fence: 1,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  });
  assert.equal(outcome, "done");
  assert.equal(await cache.getCatalogVersion(), 7);
});

test("POST /api/v1/internal/ai-rate-limit validates X-Internal-Secret, extracts trusted IP, and enforces session/prompt limits", async () => {
  const { service: redis } = createInMemoryRedis();
  const fakeDb = {
    client: {
      $queryRaw: async () => [],
      $disconnect: async () => undefined,
      taxonomy: { findMany: async () => [], count: async () => 0 },
    },
    transaction: (fn: any) => fn({}),
    ping: async () => undefined,
    onModuleDestroy: async () => undefined,
  };
  const config = loadConfig({
    ...BASE_ENV,
    TRUST_PROXY_HOPS: "1",
    INTERNAL_PROXY_SECRET: "top-secret-proxy-token",
  });

  const mod = await Test.createTestingModule({
    imports: [AppModule.register([{ provide: APP_CONFIG, useValue: config }])],
  })
    .overrideProvider(DatabaseService)
    .useValue(fakeDb)
    .overrideProvider(RedisService)
    .useValue(redis)
    .compile();

  const app = mod.createNestApplication<NestExpressApplication>({
    logger: false,
    bodyParser: false,
  });
  configureApp(app, config);
  await app.init();
  await app.listen(0, "127.0.0.1");

  try {
    const baseUrl = await app.getUrl();
    assert.ok(app.get(CatalogCacheService) instanceof CatalogCacheService);

    // 1. Missing X-Internal-Secret -> 403
    const missingSecret = await fetch(
      baseUrl + "/api/v1/internal/ai-rate-limit",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bucket: "prompt" }),
      },
    );
    assert.equal(missingSecret.status, 403);

    // 2. Wrong X-Internal-Secret -> 403
    const wrongSecret = await fetch(
      baseUrl + "/api/v1/internal/ai-rate-limit",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": "wrong-secret",
        },
        body: JSON.stringify({ bucket: "prompt" }),
      },
    );
    assert.equal(wrongSecret.status, 403);

    // 3. Invalid payload / clientIp -> 400
    const badBucket = await fetch(baseUrl + "/api/v1/internal/ai-rate-limit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": "top-secret-proxy-token",
      },
      body: JSON.stringify({ bucket: "admin" }),
    });
    assert.equal(badBucket.status, 400);

    const badIp = await fetch(baseUrl + "/api/v1/internal/ai-rate-limit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": "top-secret-proxy-token",
      },
      body: JSON.stringify({ bucket: "prompt", clientIp: "not-an-ip" }),
    });
    assert.equal(badIp.status, 400);

    // 4. Session bucket allows 10/min per IP and rejects 11th with 429
    for (let i = 0; i < 10; i++) {
      const ok = await fetch(baseUrl + "/api/v1/internal/ai-rate-limit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": "top-secret-proxy-token",
          "X-Forwarded-For": "203.0.113.10",
        },
        body: JSON.stringify({ bucket: "session" }),
      });
      assert.equal(ok.status, 200);
      const body = (await ok.json()) as any;
      assert.equal(body.success, true);
      assert.deepEqual(body.data, { allowed: true });
    }

    const session429 = await fetch(baseUrl + "/api/v1/internal/ai-rate-limit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": "top-secret-proxy-token",
        "X-Forwarded-For": "203.0.113.10",
      },
      body: JSON.stringify({ bucket: "session" }),
    });
    assert.equal(session429.status, 429);
    assert.ok(Number(session429.headers.get("retry-after")) >= 1);
    const sessionErr = (await session429.json()) as any;
    assert.equal(sessionErr.success, false);
    assert.equal(sessionErr.error.code, "RATE_LIMIT_429");
    assert.ok(sessionErr.error.details.retryAfterSeconds >= 1);

    // Different IP is unaffected for session
    const otherIpSession = await fetch(
      baseUrl + "/api/v1/internal/ai-rate-limit",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": "top-secret-proxy-token",
          "X-Forwarded-For": "198.51.100.20",
        },
        body: JSON.stringify({ bucket: "session" }),
      },
    );
    assert.equal(otherIpSession.status, 200);

    // 5. Prompt bucket on same 203.0.113.10 IP has independent 30/min limit
    for (let i = 0; i < 30; i++) {
      const ok = await fetch(baseUrl + "/api/v1/internal/ai-rate-limit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": "top-secret-proxy-token",
          "X-Forwarded-For": "203.0.113.10",
        },
        body: JSON.stringify({ bucket: "prompt" }),
      });
      assert.equal(ok.status, 200);
    }
    const prompt429 = await fetch(baseUrl + "/api/v1/internal/ai-rate-limit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": "top-secret-proxy-token",
        "X-Forwarded-For": "203.0.113.10",
      },
      body: JSON.stringify({ bucket: "prompt" }),
    });
    assert.equal(prompt429.status, 429);
    const promptErr = (await prompt429.json()) as any;
    assert.equal(promptErr.error.code, "RATE_LIMIT_429");

    // 6. Explicit clientIp normalized via normalizeIpAddress (::ffff: prefix stripped)
    for (let i = 0; i < 10; i++) {
      const ok = await fetch(baseUrl + "/api/v1/internal/ai-rate-limit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": "top-secret-proxy-token",
        },
        body: JSON.stringify({
          bucket: "session",
          clientIp: "::ffff:192.0.2.55",
        }),
      });
      assert.equal(ok.status, 200);
    }
    const normalized429 = await fetch(
      baseUrl + "/api/v1/internal/ai-rate-limit",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": "top-secret-proxy-token",
        },
        body: JSON.stringify({ bucket: "session", clientIp: "192.0.2.55" }),
      },
    );
    assert.equal(normalized429.status, 429);

    // 7. Taxonomies HTTP endpoint works cleanly with CatalogCacheService DI
    const taxRes = await fetch(baseUrl + "/api/v1/taxonomies");
    assert.equal(taxRes.status, 200);
    const taxBody = (await taxRes.json()) as any;
    assert.equal(taxBody.success, true);
    assert.deepEqual(taxBody.data, []);
  } finally {
    await app.close();
  }
});

test("InternalRateLimitController enforces loopback-only access when internalProxySecret is unset locally and fails closed in production", async () => {
  const limiter = new RateLimiterService();
  const localConfig = loadConfig(BASE_ENV);
  const localController = new InternalRateLimitController(localConfig, limiter);

  assert.deepEqual(
    await localController.check(
      { socket: { remoteAddress: "::ffff:127.0.0.1" }, headers: {} } as any,
      { bucket: "session" },
    ),
    { allowed: true },
  );

  await assert.rejects(
    localController.check(
      { socket: { remoteAddress: "198.51.100.77" }, headers: {} } as any,
      { bucket: "session" },
    ),
    (err: unknown) => err instanceof ApiFailure && err.status === 403,
  );

  const prodConfig = loadConfig({
    ...BASE_ENV,
    NODE_ENV: "production",
    RESET_TOKEN_OUTBOX_KEY: "0".repeat(64),
  });
  const prodController = new InternalRateLimitController(prodConfig, limiter);
  await assert.rejects(
    prodController.check(
      { socket: { remoteAddress: "127.0.0.1" }, headers: {} } as any,
      { bucket: "session" },
    ),
    (err: unknown) => err instanceof ApiFailure && err.status === 403,
  );
});

test("ChapterDraftService.create bumps catalog version only on committed publication.kind === 'now'", async () => {
  const { service: redis } = createInMemoryRedis();
  const cache = new CatalogCacheService(redis);
  const clock = { now: () => new Date("2026-11-22T12:00:00.000Z") };
  const principal: Principal = {
    userId: "owner-1",
    sessionId: "sess-1",
    role: "member",
    credentialGeneration: 0,
  };

  let shouldFail = false;
  const drafts = new ChapterDraftService(
    {} as any,
    {
      run: async () => {
        if (shouldFail) throw new Error("tx rollback");
        return { id: "chap-1" };
      },
      clock,
    } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    cache,
  );

  const baseBody = {
    title: "Chapter One",
    content: { kind: "text", body: "A".repeat(400) },
    sourceMode: "text",
    policyVersion: 1,
    expectedWorkVersion: 1,
  };

  assert.equal(await cache.getCatalogVersion(), 1);

  // Draft without publication does not bump
  await drafts.create(
    principal,
    "work-1",
    baseBody,
    "11111111-1111-4111-8111-111111111111",
  );
  assert.equal(await cache.getCatalogVersion(), 1);

  // Scheduled ("later") chapter is not public yet, so it does not bump
  await drafts.create(
    principal,
    "work-1",
    {
      ...baseBody,
      publication: {
        kind: "later",
        acceptedGuidelines: true,
        publishAt: "2026-11-23T00:00:00.000Z",
      },
    },
    "22222222-2222-4222-8222-222222222222",
  );
  assert.equal(await cache.getCatalogVersion(), 1);

  // Failed transaction with publication.kind === "now" does not bump
  shouldFail = true;
  await assert.rejects(
    drafts.create(
      principal,
      "work-1",
      {
        ...baseBody,
        publication: { kind: "now", acceptedGuidelines: true },
      },
      "33333333-3333-4333-8333-333333333333",
    ),
    /tx rollback/,
  );
  assert.equal(await cache.getCatalogVersion(), 1);

  // Committed publication.kind === "now" bumps catalog version
  shouldFail = false;
  await drafts.create(
    principal,
    "work-1",
    {
      ...baseBody,
      publication: { kind: "now", acceptedGuidelines: true },
    },
    "44444444-4444-4444-8444-444444444444",
  );
  assert.equal(await cache.getCatalogVersion(), 2);
});
