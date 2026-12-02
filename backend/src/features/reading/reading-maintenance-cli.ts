import { createApp } from "../../app.factory";
import { ReadingRetentionWorker } from "./reading-retention.worker";
async function main() {
  const app = await createApp();
  let timer: ReturnType<typeof setTimeout> | undefined,
    stop = false;
  const halt = () => {
    stop = true;
    if (timer) clearTimeout(timer);
  };
  process.once("SIGINT", halt);
  process.once("SIGTERM", halt);
  try {
    do {
      console.log(
        JSON.stringify(await app.get(ReadingRetentionWorker).runOnce()),
      );
      if (process.argv.includes("--once") || stop) break;
      await new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 3600000);
        process.once("SIGINT", resolve);
        process.once("SIGTERM", resolve);
      });
    } while (!stop);
  } finally {
    if (timer) clearTimeout(timer);
    await app.close();
  }
}
void main().catch(() => {
  console.error("Reading maintenance failed.");
  process.exitCode = 1;
});
