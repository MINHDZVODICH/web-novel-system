import { Inject, Injectable } from "@nestjs/common";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { READING_DEFAULTS } from "../../config/reading-policy";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { ReadingActor } from "./reading.dto";
export const minute = (d: Date) =>
  new Date(Math.floor(d.getTime() / 60000) * 60000);
@Injectable()
export class ReadingRatePolicy {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  get policy() {
    return this.config.readingPolicy || READING_DEFAULTS;
  }
  ipHash(req: any) {
    const normalize = (s: string) => (s.startsWith("::ffff:") ? s.slice(7) : s);
    let remote = normalize(String(req.socket?.remoteAddress || ""));
    const trusted = this.config.readingTrustedProxies || [];
    if (trusted.includes(remote)) {
      const chain = String(req.headers["x-forwarded-for"] || "")
        .split(",")
        .map((s) => normalize(s.trim()))
        .filter((s) => isIP(s));
      chain.push(remote);
      for (let i = chain.length - 1; i >= 0; i--) {
        remote = chain[i];
        if (!trusted.includes(remote)) break;
      }
    }
    return (
      "ip:" +
      createHmac("sha256", this.config.jwtSigningKey)
        .update(
          "reader-ip:" +
            this.clock.now().toISOString().slice(0, 10) +
            ":" +
            remote,
        )
        .digest("hex")
    );
  }
  private async increment(tx: DbTx, key: string, kind: string, now: Date) {
    const [r] = await tx.$queryRaw<
      { amount: number }[]
    >`INSERT INTO reading_rate_buckets(key,kind,bucket_at,amount) VALUES(${key},${kind},${minute(now)},1) ON CONFLICT(key,kind,bucket_at) DO UPDATE SET amount=reading_rate_buckets.amount+1 RETURNING amount`;
    return r.amount;
  }
  limited(now: Date) {
    return new ApiFailure(
      429,
      "RATE_429",
      "Too many reading requests. Please try again later.",
      {
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((minute(now).getTime() + 60000 - now.getTime()) / 1000),
        ),
      },
    );
  }
  async ipGate(req: any) {
    const now = this.clock.now(),
      amount = await this.db.transaction((tx) =>
        this.increment(tx, this.ipHash(req), "ip", now),
      );
    if (amount > this.policy.ipPerMinute) throw this.limited(now);
  }
  async check(
    tx: DbTx,
    actor: ReadingActor,
    kind: "ticket" | "event",
    now: Date,
    ipHash?: string,
  ) {
    const amount = await this.increment(tx, actor.key, kind, now),
      ip = ipHash ? await this.increment(tx, ipHash, "ip", now) : 0;
    return (
      amount >
        (kind === "ticket"
          ? this.policy.ticketsPerMinute
          : this.policy.eventsPerMinute) || ip > this.policy.ipPerMinute
    );
  }
  async registerChapter(tx: DbTx, actor: ReadingActor, id: string, now: Date) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"reader:" + actor.key},0))`;
    await tx.$executeRaw`INSERT INTO reading_distinct_chapters(actor_key,bucket_at,chapter_id) VALUES(${actor.key},${minute(now)},${id}::uuid) ON CONFLICT DO NOTHING`;
    const [r] = await tx.$queryRaw<
      { n: bigint }[]
    >`SELECT count(*)::bigint AS n FROM reading_distinct_chapters WHERE actor_key=${actor.key} AND bucket_at=${minute(now)}`;
    if (r.n >= BigInt(this.policy.distinctPerMinute))
      await tx.$executeRaw`INSERT INTO reading_actor_holds(actor_key,hold_until) VALUES(${actor.key},${new Date(now.getTime() + this.policy.holdSeconds * 1000)}) ON CONFLICT(actor_key) DO UPDATE SET hold_until=GREATEST(reading_actor_holds.hold_until,EXCLUDED.hold_until)`;
  }
  async held(tx: DbTx, actor: ReadingActor, now: Date) {
    const [h] = await tx.$queryRaw<
      { yes: boolean }[]
    >`SELECT hold_until>${now} AS yes FROM reading_actor_holds WHERE actor_key=${actor.key}`;
    return h?.yes ?? false;
  }
}
