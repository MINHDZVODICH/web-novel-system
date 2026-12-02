import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { Controller, Get, Inject, Query, Req, Res } from "@nestjs/common";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { DatabaseService } from "../../core/database/database.service";
import { hashPassword } from "../../core/identity/postgres-credential-provider";
import { CookiePolicy, type CookieReply } from "./cookie-policy";
import { encryptToken } from "./password-reset.service";
import { SessionService } from "./session.service";

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const ALL_PWD_CHARS = UPPER + LOWER + DIGITS;

export function generateOAuthTemporaryPassword(length = 14): string {
  const chars = [
    UPPER[randomInt(UPPER.length)],
    LOWER[randomInt(LOWER.length)],
    DIGITS[randomInt(DIGITS.length)],
  ];
  while (chars.length < length) {
    chars.push(ALL_PWD_CHARS[randomInt(ALL_PWD_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const callbackPath = "/api/v1/auth/google/callback";
const flowCookie = "google_flow";
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const random = () => randomBytes(32).toString("base64url");
const cookiePattern = /^([\w-]{43})\.([\w-]{43})\.([\w-]{43})$/;

interface RedirectReply extends CookieReply {
  redirect(url: string): void;
  set(name: string, value: string): unknown;
}

@Controller("auth/google")
export class GoogleAuthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(CookiePolicy) private readonly cookies: CookiePolicy,
  ) {}

  private redirect(reply: RedirectReply, url: string) {
    reply.set("Cache-Control", "no-store");
    reply.set("Referrer-Policy", "no-referrer");
    reply.redirect(url);
  }

  private flow(reply: RedirectReply, value: string, maxAge: number) {
    const secure = this.config.webOrigin.startsWith("https:") ? "; Secure" : "";
    reply.append(
      "Set-Cookie",
      `${flowCookie}=${value}; Path=${callbackPath}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`,
    );
  }

  @Get("start")
  start(@Res() reply: RedirectReply) {
    const oauth = this.config.googleOAuth;
    if (!oauth) return this.redirect(reply, "/login?google=unavailable");

    const state = random(), verifier = random(), nonce = random();
    this.flow(reply, `${state}.${verifier}.${nonce}`, 600);
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: oauth.clientId,
      redirect_uri: this.config.webOrigin + callbackPath,
      response_type: "code",
      scope: "openid email profile",
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();
    this.redirect(reply, url.href);
  }

  @Get("callback")
  async callback(
    @Query("code") code: unknown,
    @Query("state") state: unknown,
    @Req() req: { headers: { cookie?: string } },
    @Res() reply: RedirectReply,
  ) {
    const oauth = this.config.googleOAuth;
    if (!oauth) return this.redirect(reply, "/login?google=unavailable");
    const prefix = flowCookie + "=";
    const cookies = (req.headers.cookie ?? "").split(";").map((s) => s.trim())
      .filter((s) => s.startsWith(prefix));
    const flow = cookies.length === 1 && cookiePattern.exec(cookies[0].slice(prefix.length));
    this.flow(reply, "", 0);
    if (!flow || state !== flow[1] || typeof code !== "string" || !code) {
      console.warn(
        `[google-auth] fail: callback_param hasFlow=${Boolean(flow)} stateMatch=${Boolean(flow && state === flow[1])} hasCode=${typeof code === "string" && code.length > 0}`,
      );
      return this.redirect(reply, "/login?google=failed");
    }

    try {
      const token = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
        body: new URLSearchParams({
          client_id: oauth.clientId,
          client_secret: oauth.clientSecret,
          redirect_uri: this.config.webOrigin + callbackPath,
          code,
          code_verifier: flow[2],
          grant_type: "authorization_code",
        }),
      });
      if (!token.ok) {
        let gErr = "unknown";
        try {
          const j = (await token.json()) as { error?: string; error_description?: string };
          gErr = `${j.error || "http"}:${j.error_description || ""}`.slice(0, 120);
        } catch {
          // ignore non-json body
        }
        console.warn(`[google-auth] fail: token_exchange status=${token.status} detail=${gErr}`);
        return this.redirect(reply, "/login?google=failed");
      }
      const { id_token: idToken } = await token.json() as { id_token?: string };
      if (typeof idToken !== "string") {
        console.warn("[google-auth] fail: missing_id_token");
        return this.redirect(reply, "/login?google=failed");
      }
      const { payload } = await jwtVerify(idToken, keys, {
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: oauth.clientId,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "nonce", "exp", "iat"],
        maxTokenAge: "10 min",
      });
      if (
        payload.nonce !== flow[3] || payload.email_verified !== true ||
        !payload.sub || payload.sub.length > 121 || typeof payload.email !== "string" ||
        payload.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email) ||
        (payload.azp !== undefined && payload.azp !== oauth.clientId)
      ) {
        console.warn(
          `[google-auth] fail: claims_invalid nonceMatch=${payload.nonce === flow[3]} emailVerified=${String(payload.email_verified)} azpOk=${payload.azp === undefined || payload.azp === oauth.clientId}`,
        );
        return this.redirect(reply, "/login?google=failed");
      }

      const subject = "google:" + payload.sub;
      const email = payload.email.toLowerCase();
      const displayName = typeof payload.name === "string" ? payload.name.trim().slice(0, 100) : "";
      const grant = await this.db.transaction(async (tx) => {
        const existingBySubject = await tx.user.findUnique({ where: { cognitoSubject: subject } });
        if (!existingBySubject) {
          const existingByEmail = await tx.user.findUnique({
            where: { emailKey: email },
            select: { id: true, status: true, identityState: true, credentialState: true },
          });
          if (existingByEmail) {
            console.warn(
              `[google-auth] fail: user_not_created emailConflict=true existingState=${existingByEmail.status}/${existingByEmail.identityState}/${existingByEmail.credentialState}`,
            );
            return null;
          }
          const username = "g" + randomUUID().replaceAll("-", "").slice(0, 20);
          const tempPassword = generateOAuthTemporaryPassword();
          const passwordHash = await hashPassword(tempPassword);
          const encryptedPassword = encryptToken(
            tempPassword,
            this.config.resetTokenOutboxKey,
          );
          const inserted = await tx.user.createMany({
            data: {
              username, usernameKey: username, email, emailKey: email,
              displayName: displayName || username, role: "member",
              cognitoSubject: subject, identityState: "ready", emailVerified: true,
            },
            skipDuplicates: true,
          });
          const created = await tx.user.findUnique({ where: { cognitoSubject: subject } });
          if (created && inserted.count > 0) {
            const now = new Date();
            await tx.$executeRaw`
              INSERT INTO password_credentials (user_id, password_hash)
              VALUES (${created.id}::uuid, ${passwordHash})
              ON CONFLICT (user_id) DO NOTHING
            `;
            await tx.$executeRaw`
              INSERT INTO outbox_events (id, type, aggregate_id, aggregate_version, payload, available_at, created_at)
              VALUES (
                ${randomUUID()}::uuid,
                'auth.oauth_welcome_password',
                ${created.id}::uuid,
                ${created.version},
                ${JSON.stringify({
                  userId: created.id,
                  username: created.username,
                  toEmail: email,
                  encryptedPassword,
                })}::jsonb,
                ${now},
                ${now}
              )
            `;
          }
        }
        await tx.$queryRaw`SELECT id FROM users WHERE cognito_subject = ${subject} FOR UPDATE`;
        const user = await tx.user.findUnique({ where: { cognitoSubject: subject } });
        if (!user) {
          console.warn("[google-auth] fail: user_not_created post_insert_missing");
          return null;
        }
        if (user.status !== "active" || user.identityState !== "ready" ||
            user.credentialState !== "ready") {
          console.warn(
            `[google-auth] fail: user_blocked status=${user.status} identity=${user.identityState} cred=${user.credentialState}`,
          );
          return null;
        }
        return this.sessions.issueSession(tx, user.id, user.credentialGeneration);
      });
      if (!grant) return this.redirect(reply, "/login?google=failed");
      this.cookies.set(reply, grant);
      return this.redirect(reply, "/");
    } catch (err: any) {
      console.warn(
        `[google-auth] fail: exception name=${String(err?.name || "Error")} code=${String(err?.code || "")} msg=${String(err?.message || "").slice(0, 120)}`,
      );
      return this.redirect(reply, "/login?google=failed");
    }
  }
}
