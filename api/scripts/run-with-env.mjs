import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const projectRoot = path.resolve(apiRoot, "..");
const invocation = process.argv.slice(2);
const profile = invocation.shift();
let confirmedTest = false;
let skipIfNoDatabase = false;
while (invocation[0]?.startsWith("--")) {
  const flag = invocation.shift();
  if (flag === "--confirm-test") confirmedTest = true;
  else if (flag === "--skip-if-no-database") skipIfNoDatabase = true;
  else {
    invocation.unshift(flag);
    break;
  }
}
const [command, ...args] = invocation;

if (!["local", "test", "production"].includes(profile) || !command) {
  throw new Error(
    "Uso: node scripts/run-with-env.mjs <local|test|production> <comando> [argumentos...].",
  );
}

if (profile === "production") process.env.NODE_ENV = "production";
if (profile === "test") {
  if (process.env.NODE_ENV === "production") {
    throw new Error("O perfil test não pode usar NODE_ENV=production.");
  }
  process.env.NODE_ENV = "test";
  if (confirmedTest) process.env.VIGIA_TEST_DATABASE_CONFIRMED = "true";
}

const profileFile = profile === "production" ? ".env.production" : ".env.local";
dotenv.config({ path: path.join(projectRoot, profileFile) });
dotenv.config({ path: path.join(projectRoot, ".env") });

const firstConfigured = (...values) =>
  values.find((value) => typeof value === "string" && value.trim())?.trim();
const normalizePostgresUrl = (value) => {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL_INVALID");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !/^[a-z0-9.:[\]-]+$/i.test(url.hostname) ||
    url.pathname.length < 2 ||
    url.hash
  )
    throw new Error("DATABASE_URL_INVALID");
  if (/pooler/i.test(url.hostname)) {
    if (!url.searchParams.has("sslmode"))
      url.searchParams.set("sslmode", "require");
    if (!url.searchParams.has("pgbouncer"))
      url.searchParams.set("pgbouncer", "true");
  }
  return url.toString();
};
const databaseUrl = firstConfigured(
  process.env.POSTGRES_PRISMA_URL,
  process.env.POSTGRES_URL,
  process.env.DATABASE_URL,
  process.env.POSTGRES_URL_NON_POOLING,
);
const migrationDatabaseUrl = firstConfigured(
  process.env.POSTGRES_URL_NON_POOLING,
  process.env.MIGRATION_DATABASE_URL,
  process.env.POSTGRES_PRISMA_URL,
  process.env.POSTGRES_URL,
  process.env.DATABASE_URL,
);
if (databaseUrl) process.env.DATABASE_URL = normalizePostgresUrl(databaseUrl);
if (migrationDatabaseUrl)
  process.env.MIGRATION_DATABASE_URL =
    normalizePostgresUrl(migrationDatabaseUrl);

if (skipIfNoDatabase && !process.env.DATABASE_URL?.trim()) {
  console.info(
    "Seed Prisma ignorado: nenhuma URL de banco de runtime está configurada; a aplicação usa adapters mock.",
  );
  process.exit(0);
}

function projectRefFromConnectionString(raw) {
  try {
    const url = new URL(raw);
    const direct = url.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i);
    if (direct?.[1]) return direct[1].toLowerCase();
    const pooler = decodeURIComponent(url.username).match(
      /^[^.]+\.([a-z0-9]+)$/i,
    );
    return pooler?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

function supabaseRefFromUrl(raw) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return (
      url.hostname.match(/^([a-z0-9]+)\.supabase\.co$/i)?.[1]?.toLowerCase() ??
      null
    );
  } catch {
    return null;
  }
}

if (profile === "test" && command === "prisma") {
  if (!confirmedTest) throw new Error("DATABASE_TEST_CONFIRMATION_REQUIRED");
  const expectedProjectRef =
    process.env.SUPABASE_PROJECT_REF?.trim().toLowerCase() ||
    supabaseRefFromUrl(process.env.SUPABASE_URL);
  const selectedRefs = [
    process.env.DATABASE_URL
      ? projectRefFromConnectionString(process.env.DATABASE_URL)
      : null,
    process.env.MIGRATION_DATABASE_URL
      ? projectRefFromConnectionString(process.env.MIGRATION_DATABASE_URL)
      : null,
  ];
  if (
    !expectedProjectRef ||
    selectedRefs.some((ref) => ref !== expectedProjectRef) ||
    selectedRefs.some((ref) => !ref)
  ) {
    throw new Error("DATABASE_TEST_PROJECT_MISMATCH");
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
