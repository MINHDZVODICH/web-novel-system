import { Inject, Injectable } from "@nestjs/common";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { DatabaseService } from "../database/database.service";
import { CredentialProviderError, type CredentialProvider } from "./credential-provider";

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt-v1:${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = /^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{128})$/.exec(stored);
  if (!parts) return false;
  return timingSafeEqual(await derive(password, Buffer.from(parts[1], "hex")), Buffer.from(parts[2], "hex"));
}

@Injectable()
export class PostgresCredentialProvider implements CredentialProvider {
  readonly replayInitialPassword = true;

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async createUser(id: string) {
    return { subject: `password:${id}` };
  }

  async getUser(id: string) {
    const user = await this.db.client.user.findUnique({ where: { id }, select: { cognitoSubject: true } });
    return user?.cognitoSubject ? { subject: user.cognitoSubject } : null;
  }

  async setInitialPassword(id: string, password: string) {
    const hash = await hashPassword(password);
    await this.db.client.$executeRaw`
      INSERT INTO password_credentials (user_id, password_hash) VALUES (${id}::uuid, ${hash})
      ON CONFLICT (user_id) DO NOTHING
    `;
  }

  async setPassword(id: string, password: string) {
    const hash = await hashPassword(password);
    await this.db.transaction(async (tx) => {
      await tx.user.updateMany({
        where: { id, cognitoSubject: null },
        data: { cognitoSubject: `password:${id}` },
      });
      await tx.$executeRaw`
        INSERT INTO password_credentials (user_id, password_hash) VALUES (${id}::uuid, ${hash})
        ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash
      `;
    });
  }

  async authenticate(id: string, password: string) {
    const [credential] = await this.db.client.$queryRaw<{ subject: string | null; hash: string }[]>`
      SELECT u.cognito_subject AS subject, p.password_hash AS hash
      FROM password_credentials p JOIN users u ON u.id = p.user_id
      WHERE u.id = ${id}::uuid
    `;
    if (!credential || !await verifyPassword(password, credential.hash))
      throw new CredentialProviderError("rejected");
    return { subject: credential.subject ?? `password:${id}` };
  }
}
