import { Controller, Get, Inject, Param, Res } from "@nestjs/common";
import {
  IDENTITY_READER,
  type IdentityReader,
} from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { AuthorsService } from "./authors.service";

@Controller("authors")
export class AuthorsController {
  constructor(
    @Inject(AuthorsService) private readonly authors: AuthorsService,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
  ) {}

  @Get("by-username/:username")
  getByUsername(
    @Param("username") username: string,
    @Res({ passthrough: true }) res: any,
  ) {
    if (!/^[A-Za-z0-9_]{1,22}$/.test(username))
      throw new ApiFailure(400, "VALIDATION_400", "Invalid username.");
    res.setHeader("Cache-Control", "public, max-age=300");
    return this.identity.getPublicAuthorByUsername(username);
  }

  @Get("by-slug/:slug")
  getBySlugAlias(
    @Param("slug") slug: string,
    @Res({ passthrough: true }) res: any,
  ) {
    return this.getBySlug(slug, res);
  }

  @Get(":slug")
  getBySlug(
    @Param("slug") slug: string,
    @Res({ passthrough: true }) res: any,
  ) {
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(slug))
      throw new ApiFailure(400, "VALIDATION_400", "Invalid author slug.");
    res.setHeader("Cache-Control", "public, max-age=300");
    return this.authors.getBySlug(slug);
  }
}
