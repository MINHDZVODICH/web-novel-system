import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { setTimeout } from "node:timers/promises";
import { AppModule } from "../../app.module";
import { PasswordResetService } from "./password-reset.service";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule.register(), {
    logger: false,
  });
  let stopping = false;
  process.on("SIGINT", () => {
    stopping = true;
  });
  process.on("SIGTERM", () => {
    stopping = true;
  });
  try {
    const resets = app.get(PasswordResetService);
    while (!stopping) {
      try {
        await resets.processOutboxBatch(20);
      } catch (err) {
        console.error(
          "Password reset outbox worker temporarily unavailable; retrying.",
          err instanceof Error ? err.message : String(err),
        );
      }
      await setTimeout(1000);
    }
  } finally {
    await app.close();
  }
}

void main().catch(() => {
  console.error("Password reset outbox worker startup failed.");
  process.exitCode = 1;
});
