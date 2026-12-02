import { ChapterScheduleService } from "./chapter-schedule.service";
import { ChapterPublicationService } from "./chapter-publication.service";
import { ChapterReadService } from "./chapter-read.service";
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Delete,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { isUUID } from "../../shared/validation/uuid";
import { ChapterDraftService } from "./chapter-draft.service";
function id(x: string) {
  if (!isUUID(x))
    throw new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
  return x.toLowerCase();
}
@Controller("works/:workId/chapters")
@UseGuards(SessionGuard)
export class ChaptersController {
  constructor(
    @Inject(ChapterDraftService) readonly drafts: ChapterDraftService,
    @Inject(ChapterPublicationService)
    readonly publications: ChapterPublicationService,
    @Inject(ChapterScheduleService) readonly schedules: ChapterScheduleService,
  ) {}
  @Post(":chapterId/publications") publish(
    @Req() r: any,
    @Param("workId") w: string,
    @Param("chapterId") c: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.publications.publish(
      r.principal,
      id(w),
      id(c),
      body,
      key ?? "",
    );
  }
  @Post(":chapterId/schedule") schedule(
    @Req() r: any,
    @Param("workId") w: string,
    @Param("chapterId") c: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.schedules.schedule(r.principal, id(w), id(c), body, key ?? "");
  }
  @Delete(":chapterId/schedule") @HttpCode(200) cancel(
    @Req() r: any,
    @Param("workId") w: string,
    @Param("chapterId") c: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.schedules.cancel(r.principal, id(w), id(c), body, key ?? "");
  }
  @Post() create(
    @Req() r: any,
    @Param("workId") w: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.drafts.create(r.principal, id(w), body, key ?? "");
  }
  @Get(":chapterId/draft") get(
    @Req() r: any,
    @Param("workId") w: string,
    @Param("chapterId") c: string,
  ) {
    return this.drafts.getOwned(r.principal, id(w), id(c));
  }
  @Patch(":chapterId/draft") save(
    @Req() r: any,
    @Param("workId") w: string,
    @Param("chapterId") c: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.drafts.save(r.principal, id(w), id(c), body, key ?? "");
  }
}
@Controller("me/works/:workId/chapters")
@UseGuards(SessionGuard)
export class OwnedChaptersController {
  constructor(
    @Inject(ChapterDraftService) readonly drafts: ChapterDraftService,
  ) {}
  @Get() async list(
    @Req() r: any,
    @Param("workId") w: string,
    @Query() q: unknown,
  ) {
    const { items, ...meta } = await this.drafts.listOwned(
      r.principal,
      id(w),
      q,
    );
    return new ApiResult(items, meta);
  }
}

@Controller("works/:workId/chapter-publications")
@UseGuards(SessionGuard)
export class ChapterSelectionController {
  constructor(
    @Inject(ChapterPublicationService)
    readonly publications: ChapterPublicationService,
    @Inject(ChapterScheduleService) readonly schedules: ChapterScheduleService,
  ) {}
  @Post() publish(
    @Req() r: any,
    @Param("workId") w: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    if (
      body &&
      typeof body === "object" &&
      "kind" in body &&
      body.kind === "later"
    )
      return this.schedules.scheduleSelected(
        r.principal,
        id(w),
        body,
        key ?? "",
      );
    return this.publications.publishSelected(
      r.principal,
      id(w),
      body,
      key ?? "",
    );
  }
}
@Controller("works/:workId/chapters")
export class PublicChaptersController {
  constructor(@Inject(ChapterReadService) readonly reads: ChapterReadService) {}
  @Get() async list(@Param("workId") w: string, @Query() q: unknown) {
    const { items, ...meta } = await this.reads.list(id(w), q);
    return new ApiResult(items, meta);
  }
  @Get(":chapterId") get(
    @Param("workId") w: string,
    @Param("chapterId") c: string,
    @Query("contentMode") mode: unknown,
  ) {
    return this.reads.get(id(w), id(c), mode);
  }
}
@Controller("reading/works/:workId/chapters")
export class NumericChapterController {
  constructor(@Inject(ChapterReadService) readonly reads: ChapterReadService) {}
  @Get(":number") get(
    @Param("workId") w: string,
    @Param("number") n: string,
    @Query("contentMode") mode: unknown,
  ) {
    return this.reads.getNumber(id(w), n, mode);
  }
}
