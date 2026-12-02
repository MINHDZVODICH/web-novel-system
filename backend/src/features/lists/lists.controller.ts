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
import { ListsService } from "./lists.service";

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
export class ListsController {
  constructor(
    @Inject(ListsService) private readonly lists: ListsService,
    @Inject(SESSION_AUTHENTICATOR) private readonly auth: SessionAuthenticator,
  ) {}

  @Get("lists")
  listPublic(@Query() query: unknown) {
    return this.lists.listPublic(query);
  }

  @Get("catalog/lists/:slug")
  getBySlug(@Param("slug") slug: string) {
    return this.lists.getBySlug(slug);
  }

  @Post("lists")
  @HttpCode(201)
  @UseGuards(SessionGuard)
  create(@Req() r: any, @Body() body: unknown) {
    return this.lists.create(r.principal, body);
  }

  @Get("lists/:id")
  async getById(@Req() r: any, @Param("id") id: string) {
    const p = await optionalPrincipal(r, this.auth);
    return this.lists.getById(id, p);
  }

  @Patch("lists/:id")
  @UseGuards(SessionGuard)
  updateMeta(@Req() r: any, @Param("id") id: string, @Body() body: unknown) {
    return this.lists.updateMeta(r.principal, id, body);
  }

  @Delete("lists/:id")
  @UseGuards(SessionGuard)
  remove(@Req() r: any, @Param("id") id: string, @Body() body: unknown) {
    return this.lists.remove(r.principal, id, body);
  }

  @Get("lists/:id/items")
  async getItems(@Req() r: any, @Param("id") id: string, @Query() query: unknown) {
    const p = await optionalPrincipal(r, this.auth);
    return this.lists.getItems(id, query, p);
  }

  @Put("lists/:id/items")
  @UseGuards(SessionGuard)
  replaceItems(@Req() r: any, @Param("id") id: string, @Body() body: unknown) {
    return this.lists.replaceItems(r.principal, id, body);
  }

  @Get("me/lists")
  @UseGuards(SessionGuard)
  listMine(@Req() r: any, @Query() query: unknown) {
    return this.lists.listMine(r.principal, query);
  }

  @Get("me/saved-lists")
  @UseGuards(SessionGuard)
  listSaved(@Req() r: any, @Query() query: unknown) {
    return this.lists.listSaved(r.principal, query);
  }

  @Put("me/saved-lists/:listId")
  @UseGuards(SessionGuard)
  saveList(@Req() r: any, @Param("listId") listId: string) {
    return this.lists.saveList(r.principal, listId);
  }

  @Delete("me/saved-lists/:listId")
  @UseGuards(SessionGuard)
  unsaveList(@Req() r: any, @Param("listId") listId: string) {
    return this.lists.unsaveList(r.principal, listId);
  }
}
