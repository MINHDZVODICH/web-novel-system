import { createApp } from "./app.factory";
import { APP_CONFIG, type AppConfig } from "./config/env";
async function main() {
  const app = await createApp();
  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(
    config.port,
    process.env.HOST || (config.localDemoPassword ? "127.0.0.1" : "0.0.0.0"),
  );
}
void main().catch(() => {
  console.error("Backend startup failed; check required configuration.");
  process.exitCode = 1;
});
