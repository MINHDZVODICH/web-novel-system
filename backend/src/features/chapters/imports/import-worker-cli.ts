import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { setTimeout } from "node:timers/promises";
import { AppModule } from "../../../app.module";
import { ChapterImportWorker } from "./chapter-import-worker";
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
        await app.get(ChapterImportWorker).runOnce({ limit: 1 });
      } catch {
        console.error("ZIP worker temporarily unavailable; retrying.");
      }
      await setTimeout(1000);
    }
  } finally {
    await app.close();
  }
}
void main().catch(() => {
  console.error("ZIP worker startup failed.");
  process.exitCode = 1;
});
