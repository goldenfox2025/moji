import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:1427";
export default defineConfig({
  testDir: "./tests",
  workers: 2,
  fullyParallel: true,
  use: {
    baseURL,
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 1360, height: 850 },
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 1427",
    url: baseURL,
    reuseExistingServer: true,
  },
  expect: { timeout: 4000 },
  timeout: 18000,
});
