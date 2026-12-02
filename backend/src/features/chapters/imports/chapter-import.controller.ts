import { ChapterImportCommitService } from "./chapter-import-commit.service";
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { SessionGuard } from "../../../shared/guards/session.guard";
import { isUUID } from "../../../shared/validation/uuid";
import { ApiFailure } from "../../../shared/filters/api-exception.filter";
import { ChapterImportService } from "./chapter-import.service";
function id(x: string) {
  if (!isUUID(x))
    throw new ApiFailure(404, "IMPORT_404", "ZIP import not found.");
  return x.toLowerCase();
}
@Controller("works/:workId/chapter-imports")
@UseGuards(SessionGuard)
export class WorkChapterImportController {
  constructor(
    @Inject(ChapterImportService) readonly imports: ChapterImportService,
    @Inject(ChapterImportCommitService)
    readonly commits: ChapterImportCommitService,
  ) {}
  @Post() create(
    @Req() r: any,
    @Param("workId") w: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.imports.requestImport(r.principal, id(w), body, key ?? "");
  }

  @Post("direct")
  @UseInterceptors(FileInterceptor("file", {
    limits: { fileSize: 10_000_001, files: 1, fields: 1, fieldSize: 32 },
  }))
  importArchive(
    @Req() r: any,
    @Param("workId") workId: string,
    @Body("expectedWorkVersion") version: unknown,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @Headers("idempotency-key") key: string,
  ) {
    return this.commits.importArchive(r.principal, id(workId), version, file, key ?? "");
  }
}
@Controller("chapter-imports")
@UseGuards(SessionGuard)
export class ChapterImportController {
  constructor(
    @Inject(ChapterImportService) readonly imports: ChapterImportService,
    @Inject(ChapterImportCommitService)
    readonly commits: ChapterImportCommitService,
  ) {}
  @Post(":importId/commit") commit(
    @Req() r: any,
    @Param("importId") i: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.commits.commit(r.principal, id(i), body, key ?? "");
  }
  @Get(":importId") get(@Req() r: any, @Param("importId") i: string) {
    return this.imports.getOwned(r.principal, id(i));
  }
  @Post(":importId/completion") @HttpCode(200) complete(
    @Req() r: any,
    @Param("importId") i: string,
    @Headers("idempotency-key") key: string,
  ) {
    if (!isUUID(key || ""))
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "A valid Idempotency-Key is required.",
      );
    return this.imports.completeImport(r.principal, id(i));
  }
}
