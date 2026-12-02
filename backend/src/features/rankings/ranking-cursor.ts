import { Inject, Injectable } from "@nestjs/common";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
type CursorContext = { snapshotId: string; q: string; limit: number };
const bad = () =>
  new ApiFailure(400, "VALIDATION_400", "Invalid ranking cursor.");
const hash = (q: string) => createHash("sha256").update(q.trim()).digest("hex");
@Injectable()
export class RankingCursorCodec {
  constructor(@Inject(APP_CONFIG) private config: AppConfig) {}
  assertConfigured(): string {
    const key = this.config.rankingsCursorSecret;
    if (
      !key ||
      Buffer.byteLength(key) < 32 ||
      key.startsWith("CHANGE_ME") ||
      key === this.config.jwtSigningKey
    )
      throw new ApiFailure(
        503,
        "RANKING_503",
        "Leaderboards are temporarily unavailable.",
      );
    return key;
  }
  encode(input: CursorContext & { afterRank: bigint }): string {
    const key = this.assertConfigured();
    if (input.afterRank < 0n || input.afterRank > 9223372036854775807n)
      throw bad();
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        snapshotId: input.snapshotId,
        qHash: hash(input.q),
        limit: input.limit,
        afterRank: input.afterRank.toString(),
      }),
    ).toString("base64url");
    return (
      payload +
      "." +
      createHmac("sha256", key).update(payload).digest("base64url")
    );
  }
  decode(token: string, expected: CursorContext): { afterRank: bigint } {
    const key = this.assertConfigured();
    try {
      if (typeof token !== "string" || token.length > 2048) throw bad();
      const parts = token.split(".");
      if (
        parts.length !== 2 ||
        !/^[A-Za-z0-9_-]+$/.test(parts[0]) ||
        !/^[A-Za-z0-9_-]{43}$/.test(parts[1])
      )
        throw bad();
      const signature = Buffer.from(parts[1], "base64url"),
        mac = createHmac("sha256", key).update(parts[0]).digest();
      if (
        signature.length !== 32 ||
        signature.toString("base64url") !== parts[1] ||
        !timingSafeEqual(signature, mac)
      )
        throw bad();
      const raw = Buffer.from(parts[0], "base64url");
      if (raw.toString("base64url") !== parts[0]) throw bad();
      const p = JSON.parse(raw.toString("utf8"));
      if (
        !p ||
        Array.isArray(p) ||
        Object.keys(p).sort().join(",") !==
          "afterRank,limit,qHash,snapshotId,v" ||
        p.v !== 1 ||
        p.snapshotId !== expected.snapshotId ||
        p.qHash !== hash(expected.q) ||
        p.limit !== expected.limit ||
        typeof p.afterRank !== "string" ||
        !/^(0|[1-9][0-9]{0,18})$/.test(p.afterRank)
      )
        throw bad();
      const afterRank = BigInt(p.afterRank);
      if (afterRank > 9223372036854775807n) throw bad();
      return { afterRank };
    } catch {
      throw bad();
    }
  }
}
