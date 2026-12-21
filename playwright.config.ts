import { defineConfig, devices } from "@playwright/test";

if (
  process.env.CI !== "true" ||
  process.env.E2E_PRODUCTION !== "true" ||
  process.env.NODE_ENV !== "production"
) {
  throw new Error(
    "E2E desativado fora do job CI de produção. Execute pelo workflow e2e-smoke.",
  );
}

const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) {
  throw new Error(
    "E2E_BASE_URL precisa apontar para o servidor de produção do job.",
  );
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
});
