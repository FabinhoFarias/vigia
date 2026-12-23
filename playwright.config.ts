import { defineConfig, devices } from "@playwright/test";

const localExecution = process.env.CI !== "true";
const productionExecution =
  process.env.CI === "true" &&
  process.env.E2E_PRODUCTION === "true" &&
  process.env.NODE_ENV === "production";

if (!localExecution && !productionExecution) {
  throw new Error(
    "E2E exige o comando local explícito ou o job CI de produção.",
  );
}

const baseURL =
  process.env.E2E_BASE_URL ??
  (localExecution ? "http://localhost:3000" : undefined);
if (!baseURL) {
  throw new Error(
    "E2E_BASE_URL precisa apontar para o servidor web em execução.",
  );
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: productionExecution ? 1 : 0,
  workers: 1,
  reporter: productionExecution ? "github" : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
});
