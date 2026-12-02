import { Inject, Injectable } from "@nestjs/common";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { DatabaseService } from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import {
  SESSION_AUTHENTICATOR,
  type SessionAuthenticator,
} from "../../shared/contracts/auth";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { ReadingActor } from "./reading.dto";
export const tokenHash = (s: string) =>
  createHash("sha256").update(s).digest("hex");
@Injectable()
export class ReadingIdentityService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}
  async resolve(
    req: any,
    res: any,
    createGuest: boolean,
  ): Promise<ReadingActor> {
    if (req.headers.authorization !== undefined) {
      const m = /^Bearer ([A-Za-z0-9._-]+)$/i.exec(
        req.headers.authorization || "",
      );
      if (!m)
        throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
      const p = await this.auth.authenticate(m[1]);
      return {
        kind: "member",
        userId: p.userId,
        principal: p,
        key: "u:" + p.userId,
      };
    }
    const cookies = String(req.headers.cookie || "")
      .split(";")
      .map((v: string) => v.trim());
    const raw = cookies
      .find((v: string) => v.startsWith("reader_guest="))
      ?.slice(13);
    if (raw && /^[A-Za-z0-9_-]{43}$/.test(raw)) {
      const [g] = await this.db.client.$queryRaw<
        { id: string }[]
      >`SELECT id FROM reader_guests WHERE token_hash=${tokenHash(raw)} AND expires_at>${this.clock.now()}`;
      if (g) return { kind: "guest", guestId: g.id, key: "g:" + g.id };
    }
    if (!createGuest)
      throw new ApiFailure(401, "AUTH_401", "Reading identity is required.");
    const id = randomUUID(),
      token = randomBytes(32).toString("base64url"),
      expires = new Date(this.clock.now().getTime() + 30 * 86400000);
    await this.db.client
      .$executeRaw`INSERT INTO reader_guests(id,token_hash,expires_at) VALUES(${id}::uuid,${tokenHash(token)},${expires})`;
    res.cookie("reader_guest", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: this.config.nodeEnv === "production",
      path: "/",
      maxAge: 30 * 86400000,
    });
    return { kind: "guest", guestId: id, key: "g:" + id };
  }
}
