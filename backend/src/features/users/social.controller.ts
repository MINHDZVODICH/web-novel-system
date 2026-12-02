import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  SESSION_AUTHENTICATOR,
  type SessionAuthenticator,
} from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import {
  extractBearerToken,
  SessionGuard,
} from "../../shared/guards/session.guard";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { isUUID } from "../../shared/validation/uuid";
import { parseEmptyBody, parsePageQuery } from "./users.dto";
import { SocialService } from "./social.service";

function assertUserId(raw: string): string {
  if (!isUUID(raw)) throw new ApiFailure(400, "VALIDATION_400", "Invalid user ID.");
  return raw.toLowerCase();
}

@Controller()
export class SocialController {
  constructor(
    @Inject(SocialService) private readonly social: SocialService,
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
  ) {}

  private async optionalPrincipalId(req: any): Promise<string | undefined> {
    const authHeader = req.headers?.authorization;
    if (!authHeader) return undefined;
    try {
      const principal = await this.auth.authenticate(
        extractBearerToken(authHeader),
      );
      return principal.userId;
    } catch (error: any) {
      if (error instanceof ApiFailure && error.status === 401) {
        return undefined;
      }
      throw error;
    }
  }

  @Get("profiles/:username")
  async getProfile(
    @Param("username") username: string,
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    if (!/^[A-Za-z0-9_]{1,22}$/.test(username))
      throw new ApiFailure(404, "USER_404", "User not found.");
    const callerId = await this.optionalPrincipalId(req);
    res.setHeader(
      "Cache-Control",
      callerId ? "private, no-store" : "public, max-age=60",
    );
    return this.social.getPublicProfile(username, callerId);
  }

  @Get("users/:userId/followers")
  async getFollowers(
    @Param("userId") userId: string,
    @Query() query: unknown,
    @Req() req: any,
  ) {
    const { page, limit } = parsePageQuery(query);
    const callerId = await this.optionalPrincipalId(req);
    const res = await this.social.listFollowers(
      assertUserId(userId),
      page,
      limit,
      callerId,
    );
    return new ApiResult(res.items, {
      page: res.page,
      limit: res.limit,
      total: res.total,
      hasNext: res.hasNext,
    });
  }

  @Get("users/:userId/following")
  async getFollowing(
    @Param("userId") userId: string,
    @Query() query: unknown,
    @Req() req: any,
  ) {
    const { page, limit } = parsePageQuery(query);
    const callerId = await this.optionalPrincipalId(req);
    const res = await this.social.listFollowing(
      assertUserId(userId),
      page,
      limit,
      callerId,
    );
    return new ApiResult(res.items, {
      page: res.page,
      limit: res.limit,
      total: res.total,
      hasNext: res.hasNext,
    });
  }

  @Get("me/follows")
  @UseGuards(SessionGuard)
  async getMyFollows(@Req() req: any, @Query() query: unknown) {
    const { page, limit } = parsePageQuery(query);
    const res = await this.social.listMyFollows(req.principal, page, limit);
    return new ApiResult(res.items, {
      page: res.page,
      limit: res.limit,
      total: res.total,
      hasNext: res.hasNext,
    });
  }

  @Put("me/follows/:userId")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async follow(
    @Req() req: any,
    @Param("userId") userId: string,
    @Body() body: unknown,
  ) {
    parseEmptyBody(body);
    await this.social.followUser(req.principal, assertUserId(userId));
    return null;
  }

  @Delete("me/follows/:userId")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async unfollow(@Req() req: any, @Param("userId") userId: string) {
    await this.social.unfollowUser(req.principal, assertUserId(userId));
    return null;
  }

  @Get("me/blocks")
  @UseGuards(SessionGuard)
  async getMyBlocks(@Req() req: any, @Query() query: unknown) {
    const { page, limit } = parsePageQuery(query);
    const res = await this.social.listMyBlocks(req.principal, page, limit);
    return new ApiResult(res.items, {
      page: res.page,
      limit: res.limit,
      total: res.total,
      hasNext: res.hasNext,
    });
  }

  @Put("me/blocks/:userId")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async block(
    @Req() req: any,
    @Param("userId") userId: string,
    @Body() body: unknown,
  ) {
    parseEmptyBody(body);
    await this.social.blockUser(req.principal, assertUserId(userId));
    return null;
  }

  @Delete("me/blocks/:userId")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async unblock(@Req() req: any, @Param("userId") userId: string) {
    await this.social.unblockUser(req.principal, assertUserId(userId));
    return null;
  }
}
