import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  SESSION_AUTHENTICATOR,
  type Principal,
  type SessionAuthenticator,
} from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { SessionGuard } from "../../shared/guards/session.guard";
import { CommunityService } from "./community.service";
import { ReportsService } from "./reports.service";

async function optionalPrincipal(
  req: any,
  auth: SessionAuthenticator,
): Promise<Principal | undefined> {
  const header = req?.headers?.authorization;
  if (header === undefined) return undefined;
  const match =
    typeof header === "string"
      ? /^Bearer ([A-Za-z0-9._-]+)$/i.exec(header)
      : null;
  if (!match) {
    throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
  }
  return auth.authenticate(match[1]);
}

@Controller()
export class CommunityController {
  constructor(
    @Inject(CommunityService) private readonly community: CommunityService,
    @Inject(ReportsService) private readonly reports: ReportsService,
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
  ) {}

  @Get("posts")
  async listPosts(@Req() r: any, @Query() query: unknown) {
    const p = await optionalPrincipal(r, this.auth);
    return this.community.listPosts(query, p);
  }

  @Get("posts/:postId")
  async getPost(@Req() r: any, @Param("postId") postId: string) {
    const p = await optionalPrincipal(r, this.auth);
    return this.community.getPost(postId, p);
  }

  @Post("posts")
  @HttpCode(201)
  @UseGuards(SessionGuard)
  createPost(@Req() r: any, @Body() body: unknown) {
    return this.community.createPost(r.principal, body);
  }

  @Patch("posts/:postId")
  @UseGuards(SessionGuard)
  updatePost(
    @Req() r: any,
    @Param("postId") postId: string,
    @Body() body: unknown,
  ) {
    return this.community.updatePost(r.principal, postId, body);
  }

  @Delete("posts/:postId")
  @UseGuards(SessionGuard)
  deletePost(@Req() r: any, @Param("postId") postId: string) {
    return this.community.deletePost(r.principal, postId);
  }

  @Put("posts/:postId/vote")
  @UseGuards(SessionGuard)
  votePost(
    @Req() r: any,
    @Param("postId") postId: string,
    @Body() body: unknown,
  ) {
    return this.community.votePost(r.principal, postId, body);
  }

  @Delete("posts/:postId/vote")
  @UseGuards(SessionGuard)
  removeVote(@Req() r: any, @Param("postId") postId: string) {
    return this.community.removeVote(r.principal, postId);
  }

  @Get("me/saved-posts")
  @UseGuards(SessionGuard)
  listSavedPosts(@Req() r: any, @Query() query: unknown) {
    return this.community.listSavedPosts(r.principal, query);
  }

  @Put("me/saved-posts/:postId")
  @UseGuards(SessionGuard)
  savePost(@Req() r: any, @Param("postId") postId: string) {
    return this.community.savePost(r.principal, postId);
  }

  @Delete("me/saved-posts/:postId")
  @UseGuards(SessionGuard)
  unsavePost(@Req() r: any, @Param("postId") postId: string) {
    return this.community.unsavePost(r.principal, postId);
  }

  @Post("reports")
  @HttpCode(201)
  @UseGuards(SessionGuard)
  createReport(@Req() r: any, @Body() body: unknown) {
    return this.reports.createReport(r.principal, body);
  }
}
