import assert from "node:assert/strict";
import { test } from "node:test";

(process.env as Record<string, string | undefined>).NODE_ENV = "test";

test("normaliza URLs Postgres sem herdar URLs nos testes de banco", async () => {
  const { normalizeDatabaseUrls } = await import(
    "../../../server/load-environment"
  );
  const local = {
    NODE_ENV: "development",
    DATABASE_URL: "",
    POSTGRES_URL: "postgres-pool-placeholder",
    POSTGRES_URL_NON_POOLING: "postgres-direct-placeholder",
    MIGRATION_DATABASE_URL: "",
  } as NodeJS.ProcessEnv;
  normalizeDatabaseUrls(local);
  assert.equal(local.DATABASE_URL, "postgres-pool-placeholder");
  assert.equal(local.MIGRATION_DATABASE_URL, "postgres-direct-placeholder");

  const explicitTestDatabase = {
    NODE_ENV: "test",
    DATABASE_URL: "postgres-test-placeholder",
    POSTGRES_URL: "postgres-pool-placeholder",
    POSTGRES_URL_NON_POOLING: "postgres-direct-placeholder",
  } as NodeJS.ProcessEnv;
  normalizeDatabaseUrls(explicitTestDatabase);
  assert.equal(explicitTestDatabase.DATABASE_URL, "postgres-test-placeholder");
  assert.equal(explicitTestDatabase.MIGRATION_DATABASE_URL, undefined);

  const missingTestDatabase = {
    NODE_ENV: "test",
    POSTGRES_URL: "postgres-pool-placeholder",
  } as NodeJS.ProcessEnv;
  normalizeDatabaseUrls(missingTestDatabase);
  assert.equal(missingTestDatabase.DATABASE_URL, undefined);
});
