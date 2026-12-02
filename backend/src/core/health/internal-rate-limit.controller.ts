import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
} from "@nestjs/common";
import { z } from "zod";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import {
  extractClientIp,
  normalizeIpAddress,
  type RequestWithClientIp,
} from "../../shared/utils/client-ip.util";
import { RateLimiterService } from "../rate-limiter/rate-limiter.service";

const INTERNAL_LIMITS = {
  session: { maxRequests: 10, windowMs: 60_000 },
  prompt: { maxRequests: 30, windowMs: 60_000 },
} as const;

const requestBodySchema = z
  .object({
    bucket: z.enum(["session", "prompt"]),
    clientIp: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

const sha256 = (value: string) =>
  createHash("sha256").update(value, "utf8").digest();

function isLoopbackIp(rawIp: string | undefined): boolean {
  if (!rawIp || typeof rawIp !== "string") {
    return false;
  }
  const normalized = normalizeIpAddress(rawIp);
  return (
    normalized === "::1" ||
    (isIP(normalized) === 4 && normalized.startsWith("127."))
  );
}

@Controller("internal/ai-rate-limit")
export class InternalRateLimitController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(RateLimiterService) private readonly rateLimiter: RateLimiterService,
  ) {}

  private assertAuthorized(req: RequestWithClientIp): void {
    const expected = this.config.internalProxySecret;
    if (expected) {
      const header = req.headers?.["x-internal-secret"];
      if (
        typeof header !== "string" ||
        header.length === 0 ||
        !timingSafeEqual(sha256(header), sha256(expected))
      ) {
        throw new ApiFailure(403, "FORBIDDEN_403", "Forbidden.");
      }
      return;
    }

    // Without a configured shared secret, fail closed in production and restrict locally to loopback peers.
    if (this.config.nodeEnv === "production") {
      throw new ApiFailure(403, "FORBIDDEN_403", "Forbidden.");
    }
    const peerAddress = req.socket?.remoteAddress ?? req.ip;
    if (!isLoopbackIp(peerAddress)) {
      throw new ApiFailure(403, "FORBIDDEN_403", "Forbidden.");
    }
  }

  private resolveClientIp(
    req: RequestWithClientIp,
    candidateIp?: string,
  ): string {
    if (candidateIp !== undefined) {
      const normalized = normalizeIpAddress(candidateIp);
      if (isIP(candidateIp) === 0 && isIP(normalized) === 0) {
        throw new ApiFailure(400, "VALIDATION_400", "Invalid client IP address.");
      }
      return normalized;
    }
    return extractClientIp(req);
  }

  @Post()
  @HttpCode(200)
  async check(@Req() req: RequestWithClientIp, @Body() body: unknown) {
    this.assertAuthorized(req);

    const parsed = requestBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "Invalid AI rate-limit request.",
      );
    }

    const clientIp = this.resolveClientIp(req, parsed.data.clientIp);
    const policy = INTERNAL_LIMITS[parsed.data.bucket];
    const check = await this.rateLimiter.checkLimit(
      `ai:${parsed.data.bucket}:ip:${clientIp}`,
      policy.maxRequests,
      policy.windowMs,
    );

    if (!check.allowed) {
      throw new ApiFailure(
        429,
        "RATE_LIMIT_429",
        "Too many AI requests. Please try again later.",
        { retryAfterSeconds: check.retryAfter || 60 },
      );
    }

    return { allowed: true };
  }
}
