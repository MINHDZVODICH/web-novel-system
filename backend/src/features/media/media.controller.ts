import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { isUUID } from "../../shared/validation/uuid";
import { SessionGuard } from "../../shared/guards/session.guard";
import {
  SESSION_AUTHENTICATOR,
  type SessionAuthenticator,
} from "../../shared/contracts/auth";
import { MediaService, mediaNotFound } from "./media.service";
@Controller("media")
export class MediaController {
  constructor(
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
  ) {}
  @Post("uploads") @UseGuards(SessionGuard) upload(
    @Req() req: any,
    @Body() body: unknown,
  ) {
    return this.media.requestUpload(req.principal, body);
  }
  @Post("uploads/:id/completion")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async complete(@Req() req: any, @Param("id") id: string) {
    if (!isUUID(id)) throw mediaNotFound();
    return this.media.complete(req.principal, id);
  }
  @Post("uploads/:id/local-file")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5242881, files: 1, fields: 0 } }))
  uploadLocal(@Req() req: any, @Param("id") id: string, @UploadedFile() file?: { buffer: Buffer }) {
    if (!isUUID(id)) throw mediaNotFound();
    return this.media.uploadLocalCover(req.principal, id.toLowerCase(), file?.buffer);
  }
  @Get("local-files/:name")
  async localFile(@Param("name") name: string, @Query("expires") expires: string, @Query("signature") signature: string, @Res() res: any) {
    const bytes = await this.media.readLocalCover(name, Number(expires), signature);
    const mime = name.endsWith(".png")
      ? "image/png"
      : name.endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
    res.type(mime)
      .set("X-Content-Type-Options", "nosniff").send(bytes);
  }
  @Get(":id/access") async access(@Req() req: any, @Param("id") id: string) {
    if (!isUUID(id)) throw mediaNotFound();
    const header = req.headers.authorization;
    let p = null;
    if (header) {
      const m = /^Bearer ([A-Za-z0-9._-]+)$/i.exec(header);
      if (!m) throw mediaNotFound();
      p = await this.auth.authenticate(m[1]);
    }
    return this.media.access(p, id);
  }
}
