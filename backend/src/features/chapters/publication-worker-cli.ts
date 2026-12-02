import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { setTimeout } from "node:timers/promises";
import { AppModule } from "../../app.module";
import { ChapterPublicationWorker } from "./publication-worker";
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
    while (!stopping) {
      try {
        await app.get(ChapterPublicationWorker).runOnce({ limit: 20 });
      } catch {
        console.error("Publication worker temporarily unavailable; retrying.");
      }
      await setTimeout(1000);
    }
  } finally {
    await app.close();
  }
}
void main().catch(() => {
  console.error("Publication worker startup failed.");
  process.exitCode = 1;
});
