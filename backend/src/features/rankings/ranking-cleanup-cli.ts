import { setTimeout as wait } from "node:timers/promises";
import { createApp } from "../../app.factory";
import { RankingCleanupWorker } from "./ranking-cleanup.worker";
const stopping = new AbortController();
async function main() {
  const halt = () => stopping.abort();
  process.once("SIGINT", halt);
  process.once("SIGTERM", halt);
  const app = await createApp();
  try {
    do {
      const started = Date.now();
      console.log(
        JSON.stringify(await app.get(RankingCleanupWorker).runOnce()),
      );
      if (process.argv.includes("--once") || stopping.signal.aborted) break;
      try {
        await wait(Math.max(0, 3600000 - (Date.now() - started)), undefined, {
          signal: stopping.signal,
        });
      } catch (e) {
        if (!stopping.signal.aborted) throw e;
      }
    } while (!stopping.signal.aborted);
  } finally {
    process.removeListener("SIGINT", halt);
    process.removeListener("SIGTERM", halt);
    await app.close();
  }
}
void main().catch(() => {
  if (!stopping.signal.aborted) {
    console.error("Ranking snapshot cleanup failed.");
    process.exitCode = 1;
  }
});
