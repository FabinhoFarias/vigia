import dotenv from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

type ApiEnvironmentProfile = "local" | "production";

function projectRootDirectory() {
  const candidates = [
    path.resolve(__dirname, "../.."),
    path.resolve(__dirname, "../../.."),
    process.cwd(),
  ];

  for (const directory of candidates) {
    const packagePath = path.join(directory, "package.json");
    if (!existsSync(packagePath)) continue;

    const packageJson = JSON.parse(readFileSync(packagePath, "utf8")) as {
      name?: string;
    };
    if (packageJson.name === "vigia-plus") return directory;
  }
  return undefined;
}

export function loadApiEnvironment(
  profile: ApiEnvironmentProfile = process.env.NODE_ENV === "production"
    ? "production"
    : "local",
) {
  const root = projectRootDirectory();
  const profileFile =
    profile === "production" ? ".env.production" : ".env.local";

  // O ambiente do processo (CI, container ou plataforma) tem prioridade,
  // depois o arquivo específico do perfil e por último os valores comuns.
  if (root) {
    dotenv.config({ path: path.join(root, profileFile) });
    dotenv.config({ path: path.join(root, ".env") });
  }

  // Resolve nomes nativos Supabase/Vercel para os nomes internos do Prisma,
  // inclusive em teste; o contrato RLS valida que o projeto é o de teste.
  normalizeDatabaseUrls(process.env);

  if (!process.env.NODE_ENV) {
    const defaultNodeEnvironment =
      profile === "production" ? "production" : "development";
    Reflect.set(process.env, "NODE_ENV", defaultNodeEnvironment);
  }
}

export function normalizeDatabaseUrls(environment: NodeJS.ProcessEnv) {
  // Testes comuns usam os adapters mockados. A suíte PostgreSQL só recebe as
  // URLs internas quando o runner foi invocado com confirmação explícita.
  if (
    environment.NODE_ENV === "test" &&
    environment.VIGIA_TEST_DATABASE_CONFIRMED !== "true"
  )
    return;
  const resolved = resolveDatabaseUrls(environment);
  if (resolved.databaseUrl) environment.DATABASE_URL = resolved.databaseUrl;
  if (resolved.migrationDatabaseUrl)
    environment.MIGRATION_DATABASE_URL = resolved.migrationDatabaseUrl;
}

function firstConfigured(...values: Array<string | undefined>) {
  return values.find((value) => Boolean(value?.trim()))?.trim();
}

function validatePostgresUrl(value: string) {
  let url: URL;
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

  // The current pg-connection-string treats these legacy modes as
  // verify-full already; write that intent explicitly to avoid weaker
  // libpq semantics in future driver versions.
  const requestedSslMode = url.searchParams.get("sslmode")?.toLowerCase();
  if (["prefer", "require", "verify-ca"].includes(requestedSslMode ?? "")) {
    url.searchParams.set("sslmode", "verify-full");
  }

  // Supabase/Vercel pooler URLs require TLS and retain PgBouncer semantics.
  if (/pooler/i.test(url.hostname)) {
    if (!url.searchParams.has("sslmode"))
      url.searchParams.set("sslmode", "verify-full");
    if (!url.searchParams.has("pgbouncer"))
      url.searchParams.set("pgbouncer", "true");
  }
  return url.toString();
}

export function resolveDatabaseUrls(environment: NodeJS.ProcessEnv) {
  const databaseCandidate = firstConfigured(
    environment.POSTGRES_PRISMA_URL,
    environment.POSTGRES_URL,
    environment.DATABASE_URL,
    environment.POSTGRES_URL_NON_POOLING,
  );
  const migrationCandidate = firstConfigured(
    environment.POSTGRES_URL_NON_POOLING,
    environment.MIGRATION_DATABASE_URL,
    environment.POSTGRES_PRISMA_URL,
    environment.POSTGRES_URL,
    environment.DATABASE_URL,
  );
  return {
    ...(databaseCandidate
      ? { databaseUrl: validatePostgresUrl(databaseCandidate) }
      : {}),
    ...(migrationCandidate
      ? { migrationDatabaseUrl: validatePostgresUrl(migrationCandidate) }
      : {}),
  };
}

export function supabaseProjectRefFromConnectionString(raw: string) {
  try {
    const url = new URL(raw);
    const directHost = url.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i);
    if (directHost?.[1]) return directHost[1].toLowerCase();
    const poolerUser = decodeURIComponent(url.username).match(
      /^[^.]+\.([a-z0-9]+)$/i,
    );
    return poolerUser?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export function supabaseProjectRefFromUrl(raw: string | undefined) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const match = url.hostname.match(/^([a-z0-9]+)\.supabase\.co$/i);
    return match?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export function resolveTestDatabaseUrl(environment: NodeJS.ProcessEnv) {
  if (environment.NODE_ENV !== "test")
    throw new Error("DATABASE_TEST_ENV_REQUIRED");
  if (environment.VIGIA_TEST_DATABASE_CONFIRMED !== "true") return undefined;
  const { databaseUrl } = resolveDatabaseUrls(environment);
  if (!databaseUrl) return undefined;

  const expectedProjectRef =
    environment.SUPABASE_PROJECT_REF?.trim().toLowerCase() ||
    supabaseProjectRefFromUrl(environment.SUPABASE_URL);
  const actualProjectRef = supabaseProjectRefFromConnectionString(databaseUrl);
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(
    new URL(databaseUrl).hostname,
  );
  if (actualProjectRef) {
    if (!expectedProjectRef || actualProjectRef !== expectedProjectRef)
      throw new Error("DATABASE_TEST_PROJECT_MISMATCH");
  } else if (!localHost) {
    throw new Error("DATABASE_TEST_TARGET_UNVERIFIED");
  }
  return databaseUrl;
}

loadApiEnvironment();
