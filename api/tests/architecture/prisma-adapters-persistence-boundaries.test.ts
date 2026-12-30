import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const adapterRoot = path.join(apiRoot, "database/prisma-adapters");

async function adapterSources() {
  const names = (await readdir(adapterRoot)).filter((name) =>
    name.endsWith(".ts"),
  );
  return Promise.all(
    names.map(async (name) => ({
      name,
      source: await readFile(path.join(adapterRoot, name), "utf8"),
    })),
  );
}

test("adapters Prisma não importam mocks, seeds nem fixtures de demonstração", async () => {
  const sources = await adapterSources();
  for (const { name, source } of sources) {
    assert.doesNotMatch(
      source,
      /from\s+["'][^"']*(?:mock|seed|fixture|demo)[^"']*["']/i,
      name,
    );
    assert.doesNotMatch(
      source,
      /(?:bootstrapInitialTestTenant|enableTestTenantModules)/,
      name,
    );
  }
});

test("identidade não lê diretamente o mapa de tenants nem aplica defaults de apresentação", async () => {
  const source = await readFile(
    path.join(adapterRoot, "prisma-institutional-identity-store.ts"),
    "utf8",
  );
  assert.doesNotMatch(source, /process\.env\.API_DATABASE_TENANT_IDS_JSON/);
  assert.doesNotMatch(source, /configuredDatabaseTenantMappings/);
  assert.doesNotMatch(
    source,
    /\?\?\s*["'](?:AGENTE_CAMPO|VIGIA\+|#006B4F)["']/,
  );
  assert.doesNotMatch(source, /failed_login_attempts\s*\?\?\s*0/);
  assert.doesNotMatch(source, /auth_version\s*\?\?\s*1/);
});

test("runtime Prisma aceita apenas UUIDs já resolvidos para o tenant autenticado", async () => {
  const source = await readFile(
    path.join(apiRoot, "database/prisma/prisma-client.ts"),
    "utf8",
  );
  assert.doesNotMatch(source, /API_DATABASE_TENANT_IDS_JSON/);
  assert.doesNotMatch(source, /configuredDatabaseTenantMappings/);
  assert.match(source, /uuidPattern\.test\(municipalityId\)/);
});

test("templates local e produção não pedem mapa de tenants por ambiente", async () => {
  for (const file of [".env.local.example", ".env.production.example"]) {
    const source = await readFile(path.join(apiRoot, "..", file), "utf8");
    assert.doesNotMatch(source, /API_DATABASE_TENANT_IDS_JSON/, file);
  }
});

test("leitor municipal não completa marca, status ou unidade com valores sintéticos", async () => {
  const source = await readFile(
    path.join(adapterRoot, "prisma-municipal-admin-configuration-reader.ts"),
    "utf8",
  );
  assert.doesNotMatch(
    source,
    /#006B4F|VIGIA\+|INDEFINIDO|Não informado|\?\?\s*["']UNIDADE["']/,
  );
});
