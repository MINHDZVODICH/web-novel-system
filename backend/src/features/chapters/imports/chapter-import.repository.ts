import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../../core/database/database.service";
@Injectable()
export class ChapterImportRepository {
  constructor(@Inject(DatabaseService) readonly db: DatabaseService) {}
}
