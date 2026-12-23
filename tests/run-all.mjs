import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const scopes = [
  ["API", "test:api"],
  ["Frontend", "test:front"],
  ["Integração Front ↔ Back", "test:integration"],
];
const shouldRunE2e =
  process.env.RUN_E2E === "true" ||
  (process.env.CI === "true" &&
    process.env.E2E_PRODUCTION === "true" &&
    process.env.NODE_ENV === "production");
if (shouldRunE2e) scopes.push(["E2E Playwright", "test:e2e"]);
else
  console.log(
    "E2E não solicitado; use RUN_E2E=true para incluí-lo no npm test.",
  );
const results = [];

for (const [label, script] of scopes) {
  console.log(`\n========== Testes: ${label} ==========`);
  const result = spawnSync("npm", ["run", script], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  const status = result.error ? 1 : (result.status ?? 1);
  results.push({ label, status });
}

console.log("\n========== Resultado dos escopos ==========");
for (const { label, status } of results) {
  console.log(`${status === 0 ? "PASSOU" : "FALHOU"} · ${label}`);
}
process.exit(results.some(({ status }) => status !== 0) ? 1 : 0);
