# Database (`src/core/database`)

Global Prisma/PostgreSQL database module backed by `pg` and `@prisma/adapter-pg`. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `database.module.ts` | `DatabaseModule` | Global `@Module` providing and exporting `DatabaseService`. |
| `database.service.ts` | `DatabaseService`, `DbTx` | Instantiates `PrismaClient` with `PrismaPg` (`max: 10`, `connectionTimeoutMillis: 2000`), exposes `transaction()` (`maxWait: 5000`, `timeout: 10000`), `ping()` (`SELECT 1`), and disconnects on `onModuleDestroy`. |
