import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3001", channel: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? undefined : "chrome", launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }, headless: true, trace: "retain-on-failure" },
  projects: [
    {name: "desktop", use: {viewport: {width: 1440, height: 1000}}},
    {name: "mobile", use: {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}},
  ],
  webServer: {command: "npm run dev", url: "http://127.0.0.1:3001", reuseExistingServer: !process.env.CI, timeout: 60000},
});
