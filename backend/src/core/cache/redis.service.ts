import {
  Inject,
  Injectable,
  Optional,
  type OnModuleDestroy,
} from "@nestjs/common";
import Redis from "ioredis";
import { APP_CONFIG, type AppConfig } from "../../config/env";

export const REDIS_CLIENT = Symbol("RedisClient");

export type RedisStatus = "disabled" | "connected" | "degraded";

export interface RedisClientLike {
  status?: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  set(
    key: string,
    value: string,
    secondsToken: "EX",
    seconds: number,
  ): Promise<unknown>;
  incr(key: string): Promise<number>;
  eval(
    script: string,
    numkeys: number,
    ...args: (string | number)[]
  ): Promise<unknown>;
  quit?: () => Promise<unknown>;
  disconnect?: () => void;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

const INCREMENT_WINDOW_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  return { count, tonumber(ARGV[1]) }
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: RedisClientLike | null;
  private readonly hasInjectedClient: boolean;
  private degraded = false;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    @Optional() @Inject(REDIS_CLIENT) clientOverride?: RedisClientLike,
  ) {
    this.hasInjectedClient = Boolean(clientOverride);
    if (clientOverride) {
      this.client = clientOverride;
    } else if (config.redisUrl) {
      this.client = new Redis(config.redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
    } else {
      this.client = null;
    }

    if (this.client && typeof this.client.on === "function") {
      // Attach error listener so unhandled socket errors never crash the Node process.
      this.client.on("error", () => {
        this.degraded = true;
      });
      this.client.on("close", () => {
        this.degraded = true;
      });
      this.client.on("end", () => {
        this.degraded = true;
      });
      this.client.on("ready", () => {
        this.degraded = false;
      });
    }
  }

  status(): RedisStatus {
    if (!this.client) return "disabled";
    return this.degraded ? "degraded" : "connected";
  }

  private async runFailOpen<T>(
    fallback: T,
    op: (client: RedisClientLike) => Promise<T>,
  ): Promise<T> {
    if (!this.client) return fallback;
    try {
      const result = await op(this.client);
      this.degraded = false;
      return result;
    } catch {
      this.degraded = true;
      return fallback;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.runFailOpen<string | null>(null, (client) =>
      client.get(key),
    );
    if (raw === null || raw === undefined) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return;
    const ttl = Math.floor(ttlSeconds);
    await this.runFailOpen<void>(undefined, async (client) => {
      if (Number.isFinite(ttl) && ttl > 0) {
        await client.set(key, serialized, "EX", ttl);
      } else {
        await client.set(key, serialized);
      }
    });
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const raw = await this.runFailOpen<string | null>(null, (client) =>
      client.get(key),
    );
    if (raw === null || raw === undefined) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  async bumpCounter(key: string): Promise<number> {
    return this.runFailOpen<number>(0, async (client) => {
      const next = Number(await client.incr(key));
      return Number.isFinite(next) ? next : 0;
    });
  }

  async incrementWindow(
    key: string,
    windowMs: number,
  ): Promise<{ count: number; ttlMs: number } | null> {
    const safeWindowMs = Math.max(1, Math.floor(windowMs));
    return this.runFailOpen<{ count: number; ttlMs: number } | null>(
      null,
      async (client) => {
        const res = await client.eval(
          INCREMENT_WINDOW_SCRIPT,
          1,
          key,
          String(safeWindowMs),
        );
        if (!Array.isArray(res) || res.length < 2) return null;
        const count = Number(res[0]);
        const ttlMs = Number(res[1]);
        if (!Number.isFinite(count) || !Number.isFinite(ttlMs)) return null;
        return { count, ttlMs: Math.max(0, ttlMs) };
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client || this.hasInjectedClient) return;
    try {
      if (
        (this.client.status === "ready" || this.client.status === "connect") &&
        typeof this.client.quit === "function"
      ) {
        await this.client.quit();
      } else if (typeof this.client.disconnect === "function") {
        this.client.disconnect();
      }
    } catch {
      if (typeof this.client.disconnect === "function") {
        this.client.disconnect();
      }
    }
  }
}
