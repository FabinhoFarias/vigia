import { spawnSync } from "node:child_process";

if (
  process.env.CI !== "true" ||
  process.env.E2E_PRODUCTION !== "true" ||
  process.env.NODE_ENV !== "production"
) {
  console.error(
    "E2E Playwright só pode rodar no job CI com o servidor em modo de produção.",
  );
  process.exit(2);
}

if (!process.env.E2E_BASE_URL) {
  console.error("E2E_BASE_URL não foi informado pelo workflow.");
  process.exit(2);
}

const args = ["playwright", "test", ...process.argv.slice(2)];
const result = spawnSync("npx", args, {
  stdio: "inherit",
  env: process.env,
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
