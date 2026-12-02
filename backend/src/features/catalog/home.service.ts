import { Inject, Injectable, Optional } from "@nestjs/common";
import { z } from "zod";
import { CatalogCacheService } from "./catalog-cache.service";
import { DiscoveryService } from "./discovery.service";
import { parseDiscoveryQuery } from "./discovery.dto";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
export const homeQuery = z
  .object({
    medium: z.enum(["novel"]).default("novel"),
    contentMode: z.enum(["safe", "all"]).default("safe"),
  })
  .strict();
@Injectable()
export class CatalogHomeService {
  constructor(
    @Inject(DiscoveryService) private discovery: DiscoveryService,
    @Inject(CLOCK) private clock: Clock,
    @Optional() @Inject(CatalogCacheService) private cache?: CatalogCacheService,
  ) {}
  async get(raw: unknown) {
    const r = homeQuery.safeParse(raw);
    if (!r.success)
      throw new ApiFailure(400, "VALIDATION_400", "Invalid home filters.");
    const load = async () => {
      const asOf = this.clock.now();
      const shelves = [
        ["trending", "trending"],
        ["popular", "popularity"],
        ["top-rated", "top_rated"],
        ["recently-updated", "updated"],
        ["recently-added", "added"],
      ] as const;
      const results = await this.discovery.queryMany(
        shelves.map(([, sort]) =>
          parseDiscoveryQuery({ ...r.data, sort, limit: 12 }),
        ),
        asOf,
      );
      return {
        medium: r.data.medium,
        shelves: shelves.map(([key, sort], i) => ({
          key,
          sort,
          items: results[i].items,
        })),
        asOf: asOf.toISOString(),
      };
    };
    if (!this.cache) return load();
    return this.cache.wrapHome(`${r.data.medium}:${r.data.contentMode}`, load);
  }
}
