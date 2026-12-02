import { Inject, Injectable, Optional } from "@nestjs/common";
import { RedisService } from "../cache/redis.service";

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfter?: number; // seconds
}

@Injectable()
export class RateLimiterService {
  private readonly hits = new Map<string, number[]>();

  constructor(
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {}

  /**
   * Check and consume one token for a key.
   * @param key Unique identifier (e.g. IP or normalized email)
   * @param maxRequests Maximum allowed requests in the window
   * @param windowMs Window duration in milliseconds
   */
  async checkLimit(
    key: string,
    maxRequests: number,
    windowMs: number,
  ): Promise<RateLimitCheckResult> {
    if (maxRequests <= 0) {
      return {
        allowed: false,
        retryAfter: Math.max(1, Math.ceil(windowMs / 1000)),
      };
    }

    if (this.redis) {
      try {
        const remote = await this.redis.incrementWindow(
          `ratelimit:${key}`,
          windowMs,
        );
        if (remote !== null) {
          if (remote.count > maxRequests) {
            return {
              allowed: false,
              retryAfter: Math.max(1, Math.ceil(remote.ttlMs / 1000)),
            };
          }
          return { allowed: true };
        }
      } catch {
        // Fall back cleanly to local sliding window when Redis client rejects unexpectedly.
      }
    }

    return this.checkLocalLimit(key, maxRequests, windowMs);
  }

  private checkLocalLimit(
    key: string,
    maxRequests: number,
    windowMs: number,
  ): RateLimitCheckResult {
    const now = Date.now();
    const timestamps = this.hits.get(key) || [];

    // Filter out timestamps older than the window
    const validTimestamps = timestamps.filter((t) => now - t < windowMs);

    if (validTimestamps.length >= maxRequests) {
      const oldestValid = validTimestamps[0];
      const retryAfterMs = windowMs - (now - oldestValid);
      const retryAfter = Math.max(1, Math.ceil(retryAfterMs / 1000));
      this.hits.set(key, validTimestamps);
      return {
        allowed: false,
        retryAfter,
      };
    }

    validTimestamps.push(now);
    this.hits.set(key, validTimestamps);

    // Opportunistic cleanup
    if (this.hits.size > 10000) {
      this.cleanup(windowMs);
    }

    return { allowed: true };
  }

  reset(key?: string): void {
    if (key) {
      this.hits.delete(key);
    } else {
      this.hits.clear();
    }
  }

  private cleanup(windowMs: number): void {
    const now = Date.now();
    for (const [key, timestamps] of this.hits.entries()) {
      const active = timestamps.filter((t) => now - t < windowMs);
      if (active.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, active);
      }
    }
  }
}
