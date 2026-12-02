import { DiscoveryService } from "./discovery.service";
import { parsePublicMode } from "./discovery.dto";
import { WorkDetailsService } from "./work-details.service";
import { OwnedPublishedChaptersService } from "./owned-published-chapters.service";
import { WorkDeletionService } from "./work-deletion.service";
import { WorkVisibilityService } from "./work-visibility.service";
import { PublicationStatusService } from "./publication-status.service";
import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Patch,
  Delete,
  HttpCode,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { SessionGuard } from "../../shared/guards/session.guard";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { isUUID } from "../../shared/validation/uuid";
import { CatalogService } from "./catalog.service";
import { parseOwnedQuery } from "./owned-works.dto";
function workId(id: string) {
  if (!isUUID(id)) throw new ApiFailure(404, "WORK_404", "Novel not found.");
  return id.toLowerCase();
}
@Controller("works")
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(DiscoveryService) private readonly discovery: DiscoveryService,
    @Inject(PublicationStatusService)
    private readonly statuses: PublicationStatusService,
    @Inject(WorkVisibilityService)
    private readonly visibility: WorkVisibilityService,
    @Inject(WorkDeletionService) private readonly deletion: WorkDeletionService,
    @Inject(WorkDetailsService) private readonly details: WorkDetailsService,
  ) {}
  @Post() @UseGuards(SessionGuard) async create(
    @Req() req: any,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    const result = await this.catalog.createNovel(
      req.principal,
      body,
      key || "",
    );
    return new ApiResult(result.work, { warnings: result.warnings });
  }
  @Patch(":id/publication-status") @UseGuards(SessionGuard) changeStatus(
    @Req() req: any,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.statuses.changeStatus(req.principal, workId(id), body);
  }
  @Patch(":id/visibility") @UseGuards(SessionGuard) changeVisibility(
    @Req() r: any,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.visibility.change(r.principal, workId(id), body);
  }
  @Delete(":id") @HttpCode(200) @UseGuards(SessionGuard) deleteOne(
    @Req() r: any,
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.deletion.deleteOne(r.principal, workId(id), body, key);
  }
  @Post("deletions") @HttpCode(200) @UseGuards(SessionGuard) deleteSelected(
    @Req() r: any,
    @Body() body: unknown,
    @Headers("idempotency-key") key: string,
  ) {
    return this.deletion.deleteSelected(r.principal, body, key);
  }
  @Patch(":id") @UseGuards(SessionGuard) saveDetails(
    @Req() r: any,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.details.update(r.principal, workId(id), body);
  }
  @Get(":id/manuscript") @UseGuards(SessionGuard) getOwned(
    @Req() req: any,
    @Param("id") id: string,
  ) {
    return this.catalog.getOwned(req.principal, workId(id));
  }
  @Get("suggestions") suggestions(@Query() q: unknown) {
    return this.discovery.suggestions(q);
  }
  @Get(":id") getPublic(@Param("id") id: string, @Query() q: unknown) {
    return this.discovery.resolve({ id: workId(id) }, parsePublicMode(q));
  }
  @Post(":id/views") @HttpCode(200) recordView(@Param("id") id: string) {
    return this.discovery.recordVisitView(workId(id));
  }
  @Get() async listPublic(@Query() q: unknown) {
    const { items, ...meta } = await this.discovery.search(q);
    return new ApiResult(items, {
      ...meta,
      hasNext: meta.page * meta.limit < meta.total,
    });
  }
}
@Controller("me/works")
@UseGuards(SessionGuard)
export class OwnedWorksController {
  constructor(
    @Inject(OwnedPublishedChaptersService)
    private readonly published: OwnedPublishedChaptersService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}
  @Get(":id/published-chapters") async summaries(
    @Req() r: any,
    @Param("id") id: string,
    @Query() q: unknown,
  ) {
    const { items, ...meta } = await this.published.list(
      r.principal,
      workId(id),
      q,
    );
    return new ApiResult(items, meta);
  }
  @Get() async list(@Req() req: any, @Query() query: unknown) {
    const q = parseOwnedQuery(query),
      result = await this.catalog.listOwned(req.principal, q);
    return new ApiResult(result.items, {
      page: q.page,
      limit: q.limit,
      total: result.total,
      hasNext: q.page * q.limit < result.total,
    });
  }
}
@Controller("taxonomies")
export class TaxonomiesController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}
  @Get() async list(@Query() query: unknown) {
    const schema = z
      .object({
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(100),
        kind: z.enum(["genre", "tag", "warning"]).optional(),
      })
      .strict();
    const r = schema.safeParse(query);
    if (!r.success)
      throw new ApiFailure(400, "VALIDATION_400", "Invalid taxonomy filters.");
    const q = r.data,
      result = await this.catalog.taxonomies(q);
    return new ApiResult(result.items, {
      page: q.page,
      limit: q.limit,
      total: result.total,
      hasNext: q.page * q.limit < result.total,
    });
  }
}
