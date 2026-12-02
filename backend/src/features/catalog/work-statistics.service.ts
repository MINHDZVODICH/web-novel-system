import { Inject, Injectable, Logger } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import {
  AUTHOR_READ_ACCESS,
  type AuthorReadAccess,
} from "../../shared/contracts/author-access";
import type { Principal } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { mapWorkStatistics, type WorkStatistics } from "./work-statistics.dto";
import { WorkStatisticsRepository } from "./work-statistics.repository";
@Injectable()
export class WorkStatisticsService {
  private readonly logger = new Logger(WorkStatisticsService.name);
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AUTHOR_READ_ACCESS) private readonly reads: AuthorReadAccess,
    @Inject(WorkStatisticsRepository)
    private readonly repo: WorkStatisticsRepository,
  ) {}
  async get(p: Principal, workId: string): Promise<WorkStatistics> {
    await this.reads.assertAllowed(p);
    try {
      return await this.db.transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
        const row = await this.repo.read(tx, p.userId, workId);
        if (!row) throw new ApiFailure(404, "WORK_404", "Story not found.");
        return mapWorkStatistics(row);
      });
    } catch (error) {
      if (!(error instanceof ApiFailure))
        this.logger.error({
          message: "Unable to read story statistics",
          workId,
        });
      throw error;
    }
  }
}
