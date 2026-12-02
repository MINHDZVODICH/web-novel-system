import { createApp } from "../../app.factory";
import { RatingRefreshWorker } from "./rating-refresh.worker";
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
      const started = Date.now();
      console.log(
        JSON.stringify(await app.get(RatingRefreshWorker).runCycle()),
      );
      if (process.argv.includes("--once") || stop) break;
      await new Promise<void>((resolve) => {
        timer = setTimeout(
          resolve,
          Math.max(0, 1800000 - (Date.now() - started)),
        );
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
  console.error("Rating refresh worker failed.");
  process.exitCode = 1;
});
