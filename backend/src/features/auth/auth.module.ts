import {
  AUTH_CREDENTIAL_ACTIONS,
  SESSION_AUTHENTICATOR,
  SESSION_COOKIE_CLEARER,
} from "../../shared/contracts/auth";
import { Global, Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { GoogleAuthController } from "./google-auth.controller";
import { AuthService, AUTH_SESSION_ISSUER } from "./auth.service";
import { AuthRepository } from "./auth.repository";
import { RegistrationService } from "./registration.service";
import { JwtService } from "./jwt.service";
import { SessionService } from "./session.service";
import { CookiePolicy } from "./cookie-policy";
import { PasswordResetService } from "./password-reset.service";
import { RateLimiterService } from "../../core/rate-limiter/rate-limiter.service";
import { SessionGuard } from "../../shared/guards/session.guard";
import { AdminGuard } from "../../shared/guards/admin.guard";
@Global()
@Module({
  controllers: [AuthController, GoogleAuthController],
  providers: [
    AuthService,
    { provide: SESSION_AUTHENTICATOR, useExisting: AuthService },
    { provide: AUTH_CREDENTIAL_ACTIONS, useExisting: AuthService },
    AuthRepository,
    RegistrationService,
    JwtService,
    SessionService,
    CookiePolicy,
    { provide: SESSION_COOKIE_CLEARER, useExisting: CookiePolicy },
    RateLimiterService,
    PasswordResetService,
    SessionGuard,
    AdminGuard,
    { provide: AUTH_SESSION_ISSUER, useExisting: SessionService },
  ],
  exports: [
    AuthService,
    CookiePolicy,
    SESSION_COOKIE_CLEARER,
    RateLimiterService,
    PasswordResetService,
    SessionGuard,
    AdminGuard,
    SESSION_AUTHENTICATOR,
    AUTH_CREDENTIAL_ACTIONS,
  ],
})
export class AuthModule {}
