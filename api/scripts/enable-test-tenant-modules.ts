import { closePrismaClient } from "../database/prisma/prisma-client";
import { enableTestTenantModules } from "./support/prisma-test-tenant-bootstrap";
import {
  resolveDatabaseUrls,
  supabaseProjectRefFromConnectionString,
  supabaseProjectRefFromUrl,
} from "../server/load-environment";

function assertTestDatabase() {
  if (
    process.env.NODE_ENV !== "test" ||
    process.env.VIGIA_TEST_DATABASE_CONFIRMED !== "true" ||
    !process.argv.includes("--confirm-test")
  )
    throw new Error("TEST_DATABASE_CONFIRMATION_REQUIRED");

  const urls = resolveDatabaseUrls(process.env);
  const expectedRef =
    process.env.SUPABASE_PROJECT_REF?.trim().toLowerCase() ||
    supabaseProjectRefFromUrl(process.env.SUPABASE_URL);
  const selectedRefs = [
    urls.databaseUrl
      ? supabaseProjectRefFromConnectionString(urls.databaseUrl)
      : null,
    urls.migrationDatabaseUrl
      ? supabaseProjectRefFromConnectionString(urls.migrationDatabaseUrl)
      : null,
  ];
  if (!expectedRef || selectedRefs.some((ref) => ref !== expectedRef))
    throw new Error("TEST_DATABASE_PROJECT_MISMATCH");
}

async function main() {
  assertTestDatabase();
  const prefeituraId = process.argv
    .slice(2)
    .find((argument) => argument !== "--confirm-test");
  if (
    !prefeituraId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      prefeituraId,
    )
  )
    throw new Error("TEST_PREFEITURA_UUID_REQUIRED");

  const urls = resolveDatabaseUrls(process.env);
  if (!urls.databaseUrl) throw new Error("TEST_DATABASE_REQUIRED");

  const enabledModules = await enableTestTenantModules(prefeituraId);
  console.info("Módulos de teste habilitados para o tenant informado", {
    prefeituraId,
    enabledModules,
  });
}

void main()
  .catch(() => {
    console.error("Não foi possível habilitar os módulos do tenant de teste.");
    process.exitCode = 1;
  })
  .finally(() => closePrismaClient());
