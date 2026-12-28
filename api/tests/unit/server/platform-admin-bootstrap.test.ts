import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertSupabaseTestProject,
  updateTenantMappingInEnvFile,
  validateBootstrapInput,
} from "../../../scripts/bootstrap-platform-admin";
import { supabaseProjectRefFromConnectionString } from "../../../server/load-environment";

const projectRef = "abcdefghijklmnopqrst";

test("identifica o projeto Supabase em conexão direta e pooler", () => {
  assert.equal(
    supabaseProjectRefFromConnectionString(
      `postgresql://user:pass@db.${projectRef}.supabase.co:5432/postgres`,
    ),
    projectRef,
  );
  assert.equal(
    supabaseProjectRefFromConnectionString(
      `postgresql://postgres.${projectRef}:pass@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`,
    ),
    projectRef,
  );
  assert.equal(
    supabaseProjectRefFromConnectionString(
      `postgresql://vigia_owner.${projectRef}:pass@aws-0-sa-east-1.pooler.supabase.com:5432/postgres`,
    ),
    projectRef,
  );
  assert.equal(supabaseProjectRefFromConnectionString("not-a-url"), null);
});

test("bootstrap exige que DATABASE_URL e MIGRATION_DATABASE_URL sejam do projeto de teste confirmado", () => {
  assert.doesNotThrow(() =>
    assertSupabaseTestProject(
      projectRef,
      undefined,
      `postgresql://user:pass@db.${projectRef}.supabase.co:5432/postgres`,
      `postgresql://user:pass@db.${projectRef}.supabase.co:5432/postgres`,
    ),
  );
  assert.throws(
    () =>
      assertSupabaseTestProject(
        projectRef,
        undefined,
        `postgresql://user:pass@db.${projectRef}.supabase.co:5432/postgres`,
        "postgresql://user:pass@db.otherproject123456.supabase.co:5432/postgres",
      ),
    { message: "BOOTSTRAP_DATABASE_PROJECT_MISMATCH" },
  );
});

test("entrada de bootstrap valida identidade e nunca retorna detalhes sensíveis em erro", () => {
  const input = validateBootstrapInput({
    municipalityId: "tenant-test",
    name: "Admin de Teste",
    email: "ADMIN@example.test",
    unitId: "unit-test",
    temporaryPassword: "temporary-password-long-enough",
  });
  assert.equal(input.email, "admin@example.test");
  assert.throws(
    () =>
      validateBootstrapInput({
        municipalityId: "tenant-test",
        name: "Admin de Teste",
        email: "not-an-email",
        unitId: "unit-test",
      }),
    { message: "BOOTSTRAP_INPUT_INVALID" },
  );
});

test("modo de tenant inicial aceita criar unidade sem ID prévio", () => {
  const input = validateBootstrapInput({
    createTestTenant: true,
    municipalityId: "vigia-teste",
    municipalityName: "Prefeitura de Teste",
    name: "Admin de Teste",
    email: "admin@example.test",
  });
  assert.equal(input.createTestTenant, true);
  assert.equal(input.unitId, undefined);
  assert.throws(
    () =>
      validateBootstrapInput({
        createTestTenant: true,
        municipalityId: "slug inválido",
        municipalityName: "Prefeitura de Teste",
        name: "Admin de Teste",
        email: "admin@example.test",
      }),
    { message: "BOOTSTRAP_INPUT_INVALID" },
  );
});

test("persiste só o mapeamento de tenant e preserva as demais linhas do .env.local", () => {
  const updated = updateTenantMappingInEnvFile(
    "NODE_ENV=development\nAPI_DATABASE_TENANT_IDS_JSON='{}'\nBREVO_API_KEY=secret-placeholder\n",
    { "vigia-teste": "123e4567-e89b-42d3-a456-426614174000" },
  );
  assert.match(
    updated,
    /^API_DATABASE_TENANT_IDS_JSON='\{"vigia-teste":"123e4567-e89b-42d3-a456-426614174000"\}'$/m,
  );
  assert.match(updated, /^NODE_ENV=development$/m);
  assert.match(updated, /^BREVO_API_KEY=secret-placeholder$/m);
});
