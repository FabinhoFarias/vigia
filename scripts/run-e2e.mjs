import { spawnSync } from "node:child_process";

const productionExecution =
  process.env.CI === "true" &&
  process.env.E2E_PRODUCTION === "true" &&
  process.env.NODE_ENV === "production";
const localExecution = process.env.CI !== "true";

if (!productionExecution && !localExecution) {
  console.error("No CI, o E2E só pode rodar no job configurado para produção.");
  process.exit(2);
}

const baseURL =
  process.env.E2E_BASE_URL ??
  (localExecution ? "http://localhost:3000" : undefined);
if (!baseURL) {
  console.error("E2E_BASE_URL não foi informado.");
  process.exit(2);
}

try {
  const response = await fetch(new URL("/login", baseURL), {
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
} catch {
  console.error(
    `Não encontrei o servidor web em ${baseURL}. Inicie a API e o servidor web em terminais separados antes do E2E.`,
  );
  process.exit(2);
}

const result = spawnSync(
  "npx",
  ["playwright", "test", ...process.argv.slice(2)],
  { stdio: "inherit", env: { ...process.env, E2E_BASE_URL: baseURL } },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
