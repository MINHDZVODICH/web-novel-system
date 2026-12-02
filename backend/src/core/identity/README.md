# Identity Credentials (`src/core/identity`)

Password hashing and credential verification abstraction stored in PostgreSQL. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `credential-provider.ts` | `CREDENTIAL_PROVIDER`, `CredentialProvider`, `CredentialProviderError` | Port interface (`createUser`, `setInitialPassword`, `setPassword`, `authenticate`, `getUser`) and typed outcome errors (`"rejected" \| "unavailable" \| "ambiguous" \| "already_exists"`). |
| `postgres-credential-provider.ts` | `PostgresCredentialProvider`, `hashPassword`, `verifyPassword` | Implements `CredentialProvider` using Node `crypto.scrypt` (`N: 32768`, `r: 8`, `p: 3`, 16-byte random salt, 64-byte key formatted as `scrypt-v1:...`) and `timingSafeEqual`, persisting hashes in `password_credentials`. |
