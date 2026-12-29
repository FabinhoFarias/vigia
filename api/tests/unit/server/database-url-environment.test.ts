import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeDatabaseUrls,
  resolveDatabaseUrls,
  resolveTestDatabaseUrl,
} from "../../../server/load-environment";

const projectRef = "abcdefghijklmnopqrst";
const prismaPoolerUrl = `postgresql://vigia_app.${projectRef}:test@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true`;
const poolerUrl = `postgresql://vigia_app.${projectRef}:test@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;
const directUrl = `postgresql://vigia_app:test@db.${projectRef}.supabase.co:5432/postgres?sslmode=verify-full`;

test("usa precedência nativa Supabase/Vercel para runtime e migração", () => {
  const resolved = resolveDatabaseUrls({
    NODE_ENV: "development",
    POSTGRES_PRISMA_URL: prismaPoolerUrl,
    POSTGRES_URL: poolerUrl,
    POSTGRES_URL_NON_POOLING: directUrl,
    DATABASE_URL: "postgresql://legacy:legacy@legacy.example/postgres",
    MIGRATION_DATABASE_URL:
      "postgresql://legacy:legacy@legacy.example/migrations",
  } as unknown as NodeJS.ProcessEnv);
  const normalizedPoolerUrl = new URL(prismaPoolerUrl);
  normalizedPoolerUrl.searchParams.set("sslmode", "verify-full");
  assert.equal(resolved.databaseUrl, normalizedPoolerUrl.toString());
  assert.equal(resolved.migrationDatabaseUrl, directUrl);
});

test("normaliza SSL para verify-full e mantém pgbouncer no pooler", () => {
  const resolved = resolveDatabaseUrls({
    POSTGRES_PRISMA_URL: poolerUrl,
    POSTGRES_URL_NON_POOLING: directUrl,
  } as unknown as NodeJS.ProcessEnv);
  const runtime = new URL(resolved.databaseUrl!);
  assert.equal(runtime.searchParams.get("sslmode"), "verify-full");
  assert.equal(runtime.searchParams.get("pgbouncer"), "true");
  assert.equal(resolved.migrationDatabaseUrl, directUrl);

  const preserved = new URL(
    resolveDatabaseUrls({
      POSTGRES_PRISMA_URL: prismaPoolerUrl,
    } as unknown as NodeJS.ProcessEnv).databaseUrl!,
  );
  assert.equal(preserved.searchParams.get("sslmode"), "verify-full");
  assert.equal(preserved.searchParams.get("pgbouncer"), "true");
});

test("resolve URLs em NODE_ENV=test sem exigir DATABASE_URL manual e protege alvo Supabase", () => {
  const unconfirmedEnvironment = {
    NODE_ENV: "test",
    POSTGRES_PRISMA_URL: prismaPoolerUrl,
    POSTGRES_URL_NON_POOLING: directUrl,
  } as unknown as NodeJS.ProcessEnv;
  normalizeDatabaseUrls(unconfirmedEnvironment);
  assert.equal(unconfirmedEnvironment.DATABASE_URL, undefined);
  assert.equal(unconfirmedEnvironment.MIGRATION_DATABASE_URL, undefined);

  const environment = {
    NODE_ENV: "test",
    POSTGRES_PRISMA_URL: prismaPoolerUrl,
    POSTGRES_URL_NON_POOLING: directUrl,
    SUPABASE_PROJECT_REF: projectRef,
    VIGIA_TEST_DATABASE_CONFIRMED: "true",
  } as unknown as NodeJS.ProcessEnv;
  normalizeDatabaseUrls(environment);
  const normalizedPoolerUrl = new URL(prismaPoolerUrl);
  normalizedPoolerUrl.searchParams.set("sslmode", "verify-full");
  assert.equal(environment.DATABASE_URL, normalizedPoolerUrl.toString());
  assert.equal(environment.MIGRATION_DATABASE_URL, directUrl);
  assert.equal(
    resolveTestDatabaseUrl(environment),
    normalizedPoolerUrl.toString(),
  );
  assert.equal(
    resolveTestDatabaseUrl({
      ...environment,
      VIGIA_TEST_DATABASE_CONFIRMED: undefined,
    } as unknown as NodeJS.ProcessEnv),
    undefined,
  );
});

test("prioriza DATABASE_URL e MIGRATION_DATABASE_URL como fallbacks legados", () => {
  const resolved = resolveDatabaseUrls({
    DATABASE_URL: directUrl,
    MIGRATION_DATABASE_URL: directUrl,
  } as unknown as NodeJS.ProcessEnv);
  assert.equal(resolved.databaseUrl, directUrl);
  assert.equal(resolved.migrationDatabaseUrl, directUrl);
});

test("rejeita fragments/strings inválidas sem imprimir URL e bloqueia projeto diferente em teste", () => {
  assert.throws(
    () =>
      resolveDatabaseUrls({
        POSTGRES_PRISMA_URL: "supa=base-pooler.x",
      } as unknown as NodeJS.ProcessEnv),
    { message: "DATABASE_URL_INVALID" },
  );
  assert.throws(
    () =>
      resolveDatabaseUrls({
        POSTGRES_URL: `${directUrl}#invalid-fragment`,
      } as unknown as NodeJS.ProcessEnv),
    { message: "DATABASE_URL_INVALID" },
  );
  assert.throws(
    () =>
      resolveTestDatabaseUrl({
        NODE_ENV: "test",
        POSTGRES_URL: directUrl,
        SUPABASE_PROJECT_REF: "differentproject1234",
        VIGIA_TEST_DATABASE_CONFIRMED: "true",
      } as unknown as NodeJS.ProcessEnv),
    { message: "DATABASE_TEST_PROJECT_MISMATCH" },
  );
  assert.throws(
    () =>
      resolveTestDatabaseUrl({
        NODE_ENV: "production",
        POSTGRES_URL: directUrl,
        SUPABASE_PROJECT_REF: projectRef,
      } as unknown as NodeJS.ProcessEnv),
    { message: "DATABASE_TEST_ENV_REQUIRED" },
  );
});
