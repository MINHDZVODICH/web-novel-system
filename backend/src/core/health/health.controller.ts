import {
  Controller,
  Get,
  Inject,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { RedisService } from "../cache/redis.service";
import { DatabaseService } from "../database/database.service";

@Controller("health")
export class HealthController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {}

  @Get("live")
  live() {
    return { status: "ok" };
  }

  @Get("ready")
  async ready() {
    try {
      await this.db.ping();
      return {
        status: "ok",
        redis: this.redis?.status() ?? "disabled",
      };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}
