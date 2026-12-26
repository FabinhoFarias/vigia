import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const projectRoot = path.resolve(apiRoot, "..");
const [profile, command, ...args] = process.argv.slice(2);

if (!["local", "test", "production"].includes(profile) || !command) {
  throw new Error(
    "Uso: node scripts/run-with-env.mjs <local|test|production> <comando> [argumentos...].",
  );
}

if (profile === "production") process.env.NODE_ENV ??= "production";
if (profile === "test") process.env.NODE_ENV ??= "test";

const profileFile = profile === "production" ? ".env.production" : ".env.local";
dotenv.config({ path: path.join(projectRoot, profileFile) });
dotenv.config({ path: path.join(projectRoot, ".env") });

if (process.env.NODE_ENV !== "test") {
  const firstConfigured = (...values) =>
    values.find((value) => typeof value === "string" && value.trim());
  if (!process.env.DATABASE_URL?.trim()) {
    const databaseUrl = firstConfigured(
      process.env.POSTGRES_URL,
      process.env.POSTGRES_URL_NON_POOLING,
    );
    if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
  }
  if (!process.env.MIGRATION_DATABASE_URL?.trim()) {
    const migrationUrl = firstConfigured(
      process.env.POSTGRES_URL_NON_POOLING,
      process.env.POSTGRES_URL,
      process.env.DATABASE_URL,
    );
    if (migrationUrl) process.env.MIGRATION_DATABASE_URL = migrationUrl;
  }
}

if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";

const child = spawn(command, args, {
  cwd: apiRoot,
  env: process.env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

child.on("error", (error) => {
  console.error(`Não foi possível iniciar ${command}: ${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
