import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { seedPublicPolicies } from "../prisma/seed-public-policies";
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const parsed = new URL(url);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol))
    throw new Error("Invalid database URL");
  const content = JSON.parse(
    readFileSync(resolve(__dirname, "../content/public-policies.json"), "utf8"),
  );
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url,
      connectionTimeoutMillis: 2000,
    }),
  });
  try {
    console.log(JSON.stringify(await seedPublicPolicies(db, content)));
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error(
    "Public policy seed failed. Check database configuration, policy content and current revision consistency. No partial seed is committed.",
  );
  process.exitCode = 1;
});
