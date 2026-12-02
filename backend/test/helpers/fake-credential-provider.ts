import { randomUUID } from "node:crypto";
import {
  CredentialProviderError,
  type CredentialProvider,
} from "../../src/core/identity/credential-provider";
export class FakeCredentialProvider implements CredentialProvider {
  readonly records = new Map<string, { subject: string; password?: string }>();
  passwordWrites = 0;
  createCalls = 0;
  authenticatedIds: string[] = [];
  failAfterCreate = false;
  failAfterPassword = false;
  afterAuthenticate?: () => Promise<void>;
  async createUser(id: string) {
    this.createCalls++;
    if (this.records.has(id))
      throw new CredentialProviderError("already_exists");
    const value = { subject: randomUUID() };
    this.records.set(id, value);
    if (this.failAfterCreate) {
      this.failAfterCreate = false;
      throw new CredentialProviderError("ambiguous");
    }
    return { subject: value.subject };
  }
  async setInitialPassword(id: string, password: string) {
    await this.setPassword(id, password);
  }
  async setPassword(id: string, password: string) {
    this.passwordWrites++;
    const value = this.records.get(id);
    if (!value) throw new CredentialProviderError("rejected");
    value.password = password;
    if (this.failAfterPassword) {
      this.failAfterPassword = false;
      throw new CredentialProviderError("ambiguous");
    }
  }
  async authenticate(id: string, password: string) {
    this.authenticatedIds.push(id);
    const value = this.records.get(id);
    if (!value || value.password !== password)
      throw new CredentialProviderError("rejected");
    if (this.afterAuthenticate) await this.afterAuthenticate();
    return { subject: value.subject };
  }
  async getUser(id: string) {
    const value = this.records.get(id);
    return value ? { subject: value.subject } : null;
  }
}
