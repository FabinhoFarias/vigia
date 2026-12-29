import {
  closePrismaClient,
  configuredDatabaseTenantMappings,
} from "../database/prisma/prisma-client";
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
  const municipalityId = process.argv
    .slice(2)
    .find((argument) => argument !== "--confirm-test");
  if (!municipalityId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(municipalityId))
    throw new Error("TEST_TENANT_ID_REQUIRED");

  const urls = resolveDatabaseUrls(process.env);
  if (!configuredDatabaseTenantMappings()[municipalityId] || !urls.databaseUrl)
    throw new Error("TEST_TENANT_NOT_MAPPED");

  const enabledModules = await enableTestTenantModules(municipalityId);
  console.info("Módulos de teste habilitados para o tenant informado", {
    municipalityId,
    enabledModules,
  });
}

void main()
  .catch(() => {
    console.error("Não foi possível habilitar os módulos do tenant de teste.");
    process.exitCode = 1;
  })
  .finally(() => closePrismaClient());
