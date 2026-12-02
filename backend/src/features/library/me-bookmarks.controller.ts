import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { MeBookmarksService } from "./me-bookmarks.service";

@Controller("me")
@UseGuards(SessionGuard)
export class MeBookmarksController {
  constructor(
    @Inject(MeBookmarksService)
    private readonly bookmarks: MeBookmarksService,
  ) {}

  @Get("bookmarks")
  list(@Req() r: any, @Query() query: unknown) {
    return this.bookmarks.list(r.principal, query);
  }

  @Get("bookmarks/stats")
  stats(@Req() r: any) {
    return this.bookmarks.stats(r.principal);
  }

  @Post("bookmark-batches")
  @HttpCode(200)
  batch(@Req() r: any, @Body() body: unknown) {
    return this.bookmarks.batch(r.principal, body);
  }

  @Post("bookmark-imports")
  @HttpCode(200)
  importBookmarks(@Req() r: any, @Body() body: unknown) {
    return this.bookmarks.importBookmarks(r.principal, body);
  }

  @Get("bookmark-export")
  exportBookmarks(@Req() r: any, @Query() query: unknown) {
    return this.bookmarks.exportBookmarks(r.principal, query);
  }
}
