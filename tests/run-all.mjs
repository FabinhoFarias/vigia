import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const scopes = [
  ["API", "test:api"],
  ["Frontend", "test:front"],
  ["Integração Front ↔ Back", "test:integration"],
];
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
