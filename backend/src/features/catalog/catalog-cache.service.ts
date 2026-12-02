import { Inject, Injectable, Optional } from "@nestjs/common";
import { RedisService } from "../../core/cache/redis.service";

const CATALOG_VERSION_KEY = "catalog:version";
const HOME_TTL_SECONDS = 60;
const TAXONOMIES_TTL_SECONDS = 300;
const RANKINGS_TTL_SECONDS = 60;

@Injectable()
export class CatalogCacheService {
  constructor(
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {}

  async getCatalogVersion(): Promise<number> {
    if (!this.redis || this.redis.status?.() === "disabled") {
      return 1;
    }
    try {
      const version = await this.redis.getNumber(CATALOG_VERSION_KEY, 1);
      return Number.isFinite(version) && version >= 1 ? Math.floor(version) : 1;
    } catch {
      return 1;
    }
  }

  async bumpCatalogVersion(): Promise<void> {
    if (!this.redis || this.redis.status?.() === "disabled") {
      return;
    }
    try {
      const next = await this.redis.bumpCounter(CATALOG_VERSION_KEY);
      // Initial default version is 1 when absent, so the first INCR (returning 1) must advance to 2.
      if (next === 1) {
        await this.redis.bumpCounter(CATALOG_VERSION_KEY);
      }
    } catch {
      // Fail-open on cache invalidation errors so DB writes never fail due to Redis.
    }
  }

  async wrapVersioned<T>(
    prefix: string,
    keyParts: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    if (!this.redis || this.redis.status?.() === "disabled") {
      return loader();
    }

    let key: string | null = null;
    try {
      const version = await this.getCatalogVersion();
      key = `${prefix}:v${version}:${keyParts}`;
      const cached = await this.redis.getJson<T>(key);
      if (cached !== null) {
        return cached;
      }
    } catch {
      key = null;
    }

    const fresh = await loader();
    if (key !== null) {
      try {
        await this.redis.setJson(key, fresh, ttlSeconds);
      } catch {
        // Fail-open on cache write errors.
      }
    }
    return fresh;
  }

  wrapHome<T>(keyParts: string, loader: () => Promise<T>): Promise<T> {
    return this.wrapVersioned("catalog:home", keyParts, HOME_TTL_SECONDS, loader);
  }

  wrapTaxonomies<T>(keyParts: string, loader: () => Promise<T>): Promise<T> {
    return this.wrapVersioned(
      "catalog:taxonomies",
      keyParts,
      TAXONOMIES_TTL_SECONDS,
      loader,
    );
  }

  wrapRankings<T>(keyParts: string, loader: () => Promise<T>): Promise<T> {
    return this.wrapVersioned("rankings", keyParts, RANKINGS_TTL_SECONDS, loader);
  }
}
