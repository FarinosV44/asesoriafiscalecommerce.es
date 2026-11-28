import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100", launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : undefined },
});
