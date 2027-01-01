import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const scopes = {
  api: path.join(root, "api/tests"),
  front: path.join(root, "tests/frontend"),
  integration: path.join(root, "tests/integration-front-back"),
};

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) return collect(target);
      return entry.isFile() && /\.test\.(?:mjs|js|ts|tsx)$/.test(entry.name)
        ? [target]
        : [];
    }),
  );
  return files.flat().sort();
}

const scope = process.argv[2];
if (!(scope in scopes)) {
  console.error("Uso: node scripts/run-test-scope.mjs <api|front|integration>");
  process.exit(2);
}

const discoveredFiles = await collect(scopes[scope]);
const files =
  scope === "api"
    ? discoveredFiles.filter(
        (file) => path.basename(file) !== "postgres-rls.integration.test.ts",
      )
    : discoveredFiles;
if (files.length === 0) {
  console.log(`Nenhum teste encontrado no escopo ${scope}.`);
  process.exit(0);
}

const requestedConcurrency = Number(process.env.TEST_CONCURRENCY ?? 2);
if (!Number.isInteger(requestedConcurrency) || requestedConcurrency < 1) {
  console.error("TEST_CONCURRENCY deve ser um inteiro positivo.");
  process.exit(2);
}
const concurrency = Math.min(2, requestedConcurrency);

const result = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", `--test-concurrency=${concurrency}`, ...files],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "test" },
  },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
