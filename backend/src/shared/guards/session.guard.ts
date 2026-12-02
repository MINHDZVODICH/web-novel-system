import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import {
  SESSION_AUTHENTICATOR,
  type SessionAuthenticator,
} from "../contracts/auth";
import { ApiFailure } from "../filters/api-exception.filter";
export function extractBearerToken(header: unknown): string {
  const match =
    typeof header === "string"
      ? /^Bearer ([A-Za-z0-9._-]+)$/i.exec(header)
      : null;
  if (!match)
    throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
  return match[1];
}
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    request.principal = await this.auth.authenticate(
      extractBearerToken(request.headers.authorization),
    );
    return true;
  }
}
