import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import {
  IDENTITY_READER,
  SESSION_AUTHENTICATOR,
  type IdentityReader,
  type SessionAuthenticator,
} from "../contracts/auth";
import { extractBearerToken } from "./session.guard";

/** Enforces active authenticated session and server-side admin role from DB. */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
    @Inject(IDENTITY_READER) private readonly users: IdentityReader,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const principal = await this.auth.authenticate(
      extractBearerToken(request.headers.authorization),
    );
    request.principal = principal;
    await this.users.assertAdmin(principal);
    return true;
  }
}
