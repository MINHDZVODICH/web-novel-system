import { Inject, Injectable } from "@nestjs/common";
import { SignJWT, jwtVerify, decodeProtectedHeader } from "jose";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type { Principal } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
@Injectable()
export class JwtService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  async issue(p: Principal, expiresAt: Date): Promise<string> {
    return new SignJWT({ sid: p.sessionId, gen: p.credentialGeneration })
      .setProtectedHeader({
        alg: "HS256",
        typ: "JWT",
        kid: this.config.jwtKeyId,
      })
      .setSubject(p.userId)
      .setIssuer("novelverse")
      .setAudience("novelverse-web")
      .setIssuedAt(Math.floor(this.clock.now().getTime() / 1000))
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(new TextEncoder().encode(this.config.jwtSigningKey));
  }
  async verify(token: string): Promise<Principal> {
    try {
      if (token.length > 8192) throw new Error("Invalid token");
      const header = decodeProtectedHeader(token);
      const kid = header.kid;
      const secret =
        kid === this.config.jwtKeyId
          ? this.config.jwtSigningKey
          : typeof kid === "string" &&
              Object.hasOwn(this.config.jwtPreviousKeys, kid)
            ? this.config.jwtPreviousKeys[kid]
            : undefined;
      if (!secret) throw new Error("Unknown key");
      const { payload } = await jwtVerify(
        token,
        new TextEncoder().encode(secret),
        {
          algorithms: ["HS256"],
          issuer: "novelverse",
          audience: "novelverse-web",
          currentDate: this.clock.now(),
        },
      );
      if (
        typeof payload.sub !== "string" ||
        !UUID.test(payload.sub) ||
        typeof payload.sid !== "string" ||
        !UUID.test(payload.sid) ||
        !Number.isSafeInteger(payload.gen) ||
        Number(payload.gen) < 0
      )
        throw new Error("Invalid principal");
      return {
        userId: payload.sub,
        sessionId: payload.sid,
        credentialGeneration: Number(payload.gen),
      };
    } catch {
      throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
    }
  }
}
