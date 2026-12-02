import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
@Injectable()
export class AuthRepository {
  constructor(@Inject(DatabaseService) readonly db: DatabaseService) {}
  findByLogin(value: string) {
    const key = value.trim().toLowerCase();
    return this.db.client.user.findFirst({
      where: { OR: [{ usernameKey: key }, { emailKey: key }] },
    });
  }
}
