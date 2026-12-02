export const CREDENTIAL_PROVIDER = Symbol("CredentialProvider");
export interface CredentialProvider {
  readonly replayInitialPassword?: boolean;
  createUser(id: string): Promise<{ subject: string }>;
  setInitialPassword(id: string, password: string): Promise<void>;
  setPassword(id: string, password: string): Promise<void>;
  authenticate(id: string, password: string): Promise<{ subject: string }>;
  getUser(id: string): Promise<{ subject: string } | null>;
}
export class CredentialProviderError extends Error {
  constructor(
    readonly outcome:
      "rejected" | "unavailable" | "ambiguous" | "already_exists",
    message = "Credential operation failed",
  ) {
    super(message);
  }
}
