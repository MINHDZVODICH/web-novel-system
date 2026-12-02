import {
  Controller,
  Get,
  Put,
  Delete,
  Inject,
  Param,
  Req,
  Body,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { LibraryService } from "./library.service";
import { libraryWorkId, parseLibrary } from "./library.dto";
@Controller("me")
@UseGuards(SessionGuard)
export class LibraryController {
  constructor(
    @Inject(LibraryService) private readonly library: LibraryService,
  ) {}
  @Get("work-interactions/:id") read(@Req() r: any, @Param("id") id: string) {
    return this.library.read(r.principal, libraryWorkId(id));
  }
  @Put("bookmarks/:id") add(
    @Req() r: any,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.library.change(
      r.principal,
      libraryWorkId(id),
      parseLibrary("bookmark", body),
    );
  }
  @Delete("bookmarks/:id") remove(
    @Req() r: any,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.library.change(
      r.principal,
      libraryWorkId(id),
      parseLibrary("unbookmark", body),
    );
  }
  @Put("ratings/:id") rate(
    @Req() r: any,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.library.change(
      r.principal,
      libraryWorkId(id),
      parseLibrary("rate", body),
    );
  }
}
