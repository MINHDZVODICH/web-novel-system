import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { AdminGuard } from "../../shared/guards/admin.guard";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { isUUID } from "../../shared/validation/uuid";
import { z } from "zod";
import {
  parseAdminUsersQuery,
  parseUpdateUserStatus,
} from "./users.dto";
import { AdminUsersService } from "./admin-users.service";

const roleInput = z.object({
  role: z.enum(["member", "admin"]),
  expectedVersion: z.number().int().positive(),
}).strict();

const versionCheckSchema = z.coerce.number().int().positive();

@Controller("admin/users")
@UseGuards(AdminGuard)
export class AdminUsersController {
  constructor(
    @Inject(AdminUsersService) private readonly adminUsers: AdminUsersService,
  ) {}

  @Get()
  async getUsers(@Query() query: unknown) {
    const parsed = parseAdminUsersQuery(query);
    const res = await this.adminUsers.listUsers(parsed);
    return new ApiResult(res.items, {
      page: res.page,
      limit: res.limit,
      total: res.total,
      totalPages: res.totalPages,
      hasNext: res.hasNext,
    });
  }

  @Get("by-username/:username")
  @Header("Cache-Control", "private, no-store")
  getUser(@Param("username") username: string) {
    return this.adminUsers.getUserByUsername(username);
  }

  @Patch(":userId/status")
  @HttpCode(200)
  updateStatus(
    @Req() req: any,
    @Param("userId") userId: string,
    @Body() body: unknown,
  ) {
    if (!isUUID(userId))
      throw new ApiFailure(404, "USER_404", "User not found.");
    return this.adminUsers.updateUserStatus(
      req.principal,
      userId.toLowerCase(),
      parseUpdateUserStatus(body),
    );
  }

  @Patch(":userId/role")
  @HttpCode(200)
  updateRole(@Req() req: any, @Param("userId") userId: string, @Body() body: unknown) {
    if (!isUUID(userId)) throw new ApiFailure(404, "USER_404", "User not found.");
    const parsed = roleInput.safeParse(body);
    if (!parsed.success) throw new ApiFailure(400, "VALIDATION_400", "Invalid role assignment.");
    return this.adminUsers.updateUserRole(req.principal, userId.toLowerCase(), parsed.data);
  }

  @Delete(":userId")
  @HttpCode(200)
  deleteUser(
    @Req() req: any,
    @Param("userId") userId: string,
    @Query("expectedVersion") queryVersion: unknown,
    @Body() body: unknown,
  ) {
    if (!isUUID(userId)) throw new ApiFailure(404, "USER_404", "User not found.");
    const rawVersion =
      body && typeof body === "object" && "expectedVersion" in body
        ? (body as { expectedVersion?: unknown }).expectedVersion
        : queryVersion;
    let expectedVersion: number | undefined;
    if (rawVersion !== undefined && rawVersion !== "") {
      const parsed = versionCheckSchema.safeParse(rawVersion);
      if (!parsed.success) {
        throw new ApiFailure(400, "VALIDATION_400", "Invalid expectedVersion.");
      }
      expectedVersion = parsed.data;
    }
    return this.adminUsers.deleteUser(req.principal, userId.toLowerCase(), expectedVersion);
  }
}
