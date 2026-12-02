import { Inject, Injectable } from "@nestjs/common";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
export interface CookieReply {
  append(name: string, value: string): unknown;
}
@Injectable()
export class CookiePolicy {
  readonly name: string;
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {
    this.name =
      config.nodeEnv === "production" ? "__Secure-refresh" : "refresh";
  }
  assertOrigin(origin: string | undefined): void {
    if (origin !== this.config.webOrigin)
      throw new ApiFailure(
        403,
        "AUTH_403",
        "This sign-in request is not allowed.",
      );
  }
  private attributes() {
    return (
      "; Path=/api/v1/auth; HttpOnly; SameSite=Lax" +
      (this.config.nodeEnv === "production" ? "; Secure" : "")
    );
  }
  set(
    reply: CookieReply,
    grant: { refreshToken: string; familyExpiresAt: Date },
  ): void {
    const age = Math.max(
      0,
      Math.floor(
        (grant.familyExpiresAt.getTime() - this.clock.now().getTime()) / 1000,
      ),
    );
    reply.append(
      "Set-Cookie",
      `${this.name}=${grant.refreshToken}; Max-Age=${age}; Expires=${grant.familyExpiresAt.toUTCString()}${this.attributes()}`,
    );
  }
  clear(reply: CookieReply): void {
    reply.append(
      "Set-Cookie",
      `${this.name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${this.attributes()}`,
    );
  }
  read(header: unknown): string | undefined {
    if (typeof header !== "string") return;
    const found = header
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.startsWith(this.name + "="));
    return found.length === 1
      ? found[0].slice(this.name.length + 1)
      : undefined;
  }
}
