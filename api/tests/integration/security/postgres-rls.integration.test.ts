import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  closePrismaClient,
  getPrismaClient,
  withPrismaTenant,
  withPrismaTransaction,
} from "../../../database/prisma/prisma-client";
import { prismaModel } from "../../../database/prisma/prisma-operations";
import { translatePrismaError } from "../../../database/prisma/prisma-errors";
import { resolveTestDatabaseUrl } from "../../../server/load-environment";
import { PrismaInstitutionalIdentityStore } from "../../../database/prisma-adapters/prisma-institutional-identity-store";

/**
 * Executar somente contra o banco de teste, pela guarda --confirm-test do script:
 * NODE_EXTRA_CA_CERTS="$PWD/.local-certs/supabase-test-ca.crt" npm --prefix api run test:contract:prisma
 */
const testDatabaseUrl = resolveTestDatabaseUrl(process.env);

test("traduz conflitos PostgreSQL para códigos estáveis de persistência", () => {
  const unique = translatePrismaError({ code: "23505" });
  assert.equal(unique.name, "PersistenceConstraintError");
  assert.equal(
    (unique as Error & { code: string }).code,
    "PERSISTENCE_UNIQUE_CONFLICT",
  );
  assert.equal((unique as Error & { statusCode: number }).statusCode, 409);

  const foreignKey = translatePrismaError({ code: "23503" });
  assert.equal(
    (foreignKey as Error & { code: string }).code,
    "PERSISTENCE_FK_CONFLICT",
  );
});

test(
  "PostgreSQL: role da aplicação sem BYPASSRLS, tabelas tenant com FORCE RLS e isolamento entre prefeituras",
  {
    skip:
      !testDatabaseUrl &&
      "Nenhuma URL de banco de teste Supabase/local foi configurada.",
  },
  async () => {
    const firstTenant = randomUUID();
    const secondTenant = randomUUID();
    const cityId = randomUUID();
    const secondCityId = randomUUID();
    const firstPlatformId = randomUUID();
    const secondPlatformId = randomUUID();
    const neighborhoodId = randomUUID();
    const identityUserId = randomUUID();
    const identityLinkId = randomUUID();
    const failedIdentityUserId = randomUUID();
    const failedIdentityLinkId = randomUUID();
    const rollbackSecretariatId = randomUUID();
    const identitySecretariatId = randomUUID();
    const identityUnitId = randomUUID();
    const hostLabel = randomUUID();
    const firstAppUrl = `https://${hostLabel}.example.test`;
    const secondAppUrl = `https://www.${hostLabel}.example.test`;
    const client = await getPrismaClient();

    try {
      const roles = await client.query(
        client.raw.sql`
          SELECT current_user AS role_name,
                 role.rolsuper AS is_superuser,
                 role.rolbypassrls AS bypasses_rls
            FROM pg_roles AS role
           WHERE role.rolname = current_user
        `
          .returnsRow({
            role_name: "pg/text@1",
            is_superuser: "pg/bool@1",
            bypasses_rls: "pg/bool@1",
          })
          .build(),
      );
      assert.equal(
        roles.length,
        1,
        "a conexão deve identificar uma role ativa",
      );
      assert.equal(roles[0]?.role_name, "vigia_app");
      assert.equal(roles[0]?.is_superuser, false);
      assert.equal(roles[0]?.bypasses_rls, false);

      const tenantTables = await client.query(
        client.raw.sql`
          SELECT relation.relname AS table_name,
                 relation.relrowsecurity AS rls_enabled,
                 relation.relforcerowsecurity AS rls_forced,
                 EXISTS (
                   SELECT 1
                     FROM pg_policy AS policy
                    WHERE policy.polrelid = relation.oid
                      AND policy.polname LIKE 'tenant_scope_%'
                      AND pg_get_expr(policy.polqual, policy.polrelid)
                          LIKE '%app.current_prefeitura_id%'
                      AND pg_get_expr(policy.polwithcheck, policy.polrelid)
                          LIKE '%app.current_prefeitura_id%'
                 ) AS has_tenant_policy
            FROM pg_class AS relation
            JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
           WHERE namespace.nspname = 'public'
             AND relation.relkind IN ('r', 'p')
             AND EXISTS (
               SELECT 1
                 FROM information_schema.columns AS column_info
                WHERE column_info.table_schema = namespace.nspname
                  AND column_info.table_name = relation.relname
                  AND column_info.column_name = 'prefeitura_id'
             )
           ORDER BY relation.relname
        `
          .returnsRow({
            table_name: "pg/text@1",
            rls_enabled: "pg/bool@1",
            rls_forced: "pg/bool@1",
            has_tenant_policy: "pg/bool@1",
          })
          .build(),
      );
      assert.ok(
        tenantTables.length > 0,
        "o schema precisa expor tabelas municipais",
      );
      for (const table of tenantTables) {
        assert.equal(
          table.rls_enabled,
          true,
          `${table.table_name} precisa habilitar RLS`,
        );
        assert.equal(
          table.rls_forced,
          true,
          `${table.table_name} precisa forçar RLS`,
        );
        assert.equal(
          table.has_tenant_policy,
          true,
          `${table.table_name} precisa ter política tenant_scope_*`,
        );
      }

      await prismaModel(client, "municipio").create({
        id: cityId,
        codigo_ibge: `TEST-${cityId}`,
        nome: "Município de contrato",
      });
      await prismaModel(client, "municipio").create({
        id: secondCityId,
        codigo_ibge: `TEST-${secondCityId}`,
        nome: "Outro município",
      });
      await prismaModel(client, "plataforma").create({
        id: firstPlatformId,
        codigo: `TEST-${firstPlatformId}`,
      });
      await prismaModel(client, "plataforma").create({
        id: secondPlatformId,
        codigo: `TEST-${secondPlatformId}`,
      });
      await prismaModel(client, "prefeitura").create({
        id: firstTenant,
        plataforma_id: firstPlatformId,
        municipio_id: cityId,
      });

      await withPrismaTenant(firstTenant, (tenantClient) =>
        prismaModel(tenantClient, "tenant_host_directory").create({
          prefeitura_id: firstTenant,
          app_url: firstAppUrl,
        }),
      );
      const identityStore = new PrismaInstitutionalIdentityStore();
      assert.deepEqual(
        await identityStore.resolveMunicipalityByHost(
          `${hostLabel}.example.test`,
        ),
        { municipalityId: firstTenant, platformId: firstPlatformId },
      );
      await assert.rejects(
        identityStore.resolveMunicipalityByHost("missing.example.test"),
        (error: unknown) =>
          (error as { code?: string }).code === "PERSISTENCE_NOT_FOUND",
      );
      await prismaModel(client, "prefeitura").create({
        id: secondTenant,
        plataforma_id: secondPlatformId,
        municipio_id: secondCityId,
      });
      await withPrismaTenant(firstTenant, async (tenantClient) => {
        await prismaModel(tenantClient, "secretaria").create({
          id: identitySecretariatId,
          prefeitura_id: firstTenant,
          nome: "Secretaria de integração",
          status: "ATIVO",
        });
        await prismaModel(tenantClient, "unidade_organizacional").create({
          id: identityUnitId,
          prefeitura_id: firstTenant,
          secretaria_id: identitySecretariatId,
          nome: "Unidade de integração",
          tipo: "ADMINISTRATIVA",
          status: "ATIVO",
        });
      });
      await withPrismaTenant(secondTenant, (tenantClient) =>
        prismaModel(tenantClient, "tenant_host_directory").create({
          prefeitura_id: secondTenant,
          app_url: secondAppUrl,
        }),
      );
      await assert.rejects(
        identityStore.resolveMunicipalityByHost(`${hostLabel}.example.test`),
        (error: unknown) =>
          (error as { code?: string }).code === "PERSISTENCE_UNIQUE_CONFLICT",
      );
      await identityStore.createAccount({
        id: identityUserId,
        linkId: identityLinkId,
        municipalityId: firstTenant,
        name: "Conta PostgreSQL de integração",
        role: "GESTOR",
        unitId: identityUnitId,
        secretariaId: identitySecretariatId,
        emailEncrypted: `ciphertext-${randomUUID()}`,
        emailLookupHash: randomUUID().replaceAll("-", ""),
        passwordHash: `hash-${randomUUID()}`,
        mustChangePassword: true,
        tempPasswordExpiresAt: null,
        passwordChangedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        authVersion: 1,
        isPlatformAdmin: false,
        active: true,
        cpfEncrypted: `cpf-ciphertext-${randomUUID()}`,
        cpfLookupHash: randomUUID().replaceAll("-", ""),
        mfaEnabled: false,
        avatarReference: "https://images.example.test/avatar.png",
        operationalFunctions: ["CAMPO"],
      });
      const persistedIdentity = await identityStore.findById(
        firstTenant,
        identityUserId,
      );
      assert.equal(
        persistedIdentity?.avatarReference,
        "https://images.example.test/avatar.png",
      );
      assert.equal(persistedIdentity?.mfaEnabled, false);
      assert.deepEqual(persistedIdentity?.operationalFunctions, ["CAMPO"]);
      assert.equal(
        (await identityStore.listAccounts(firstTenant)).some(
          (account) => account.id === identityUserId,
        ),
        true,
      );
      assert.equal(
        await identityStore.findById(secondTenant, identityUserId),
        null,
      );
      assert.equal(
        await identityStore
          .listAccounts(secondTenant)
          .then((accounts) => accounts.length),
        0,
      );
      assert.ok(persistedIdentity);
      assert.equal(
        await identityStore.isSessionCurrent(firstTenant, identityUserId, 1),
        true,
      );
      persistedIdentity.name = "Conta PostgreSQL editada";
      persistedIdentity.avatarReference = null;
      persistedIdentity.authVersion = 2;
      await identityStore.saveAccount(persistedIdentity);
      const editedIdentity = await identityStore.findById(
        firstTenant,
        identityUserId,
      );
      assert.equal(editedIdentity?.name, "Conta PostgreSQL editada");
      assert.equal(editedIdentity?.avatarReference, null);
      assert.equal(editedIdentity?.authVersion, 2);
      assert.equal(
        await identityStore.isSessionCurrent(firstTenant, identityUserId, 1),
        false,
      );
      assert.equal(
        await identityStore.isSessionCurrent(firstTenant, identityUserId, 2),
        true,
      );
      assert.ok(editedIdentity);
      editedIdentity.active = false;
      editedIdentity.authVersion = 3;
      await identityStore.saveAccount(editedIdentity);
      assert.equal(
        await identityStore.isSessionCurrent(firstTenant, identityUserId, 2),
        false,
      );
      assert.equal(
        await identityStore.isSessionCurrent(firstTenant, identityUserId, 3),
        false,
      );

      await assert.rejects(
        identityStore.createAccount({
          id: failedIdentityUserId,
          linkId: failedIdentityLinkId,
          municipalityId: firstTenant,
          name: "Conta com unidade inválida",
          role: "GESTOR",
          unitId: randomUUID(),
          secretariaId: identitySecretariatId,
          emailEncrypted: `ciphertext-${randomUUID()}`,
          emailLookupHash: randomUUID().replaceAll("-", ""),
          passwordHash: `hash-${randomUUID()}`,
          mustChangePassword: false,
          tempPasswordExpiresAt: null,
          passwordChangedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          authVersion: 1,
          isPlatformAdmin: false,
          active: true,
          cpfEncrypted: null,
          cpfLookupHash: null,
          mfaEnabled: false,
          avatarReference: null,
          operationalFunctions: [],
        }),
        (error: unknown) =>
          (error as { code?: string }).code === "PERSISTENCE_FK_CONFLICT",
      );
      assert.equal(
        await identityStore.findById(firstTenant, failedIdentityUserId),
        null,
      );

      await assert.rejects(
        withPrismaTransaction(async () =>
          withPrismaTenant(firstTenant, async (tenantClient) => {
            await prismaModel(tenantClient, "secretaria").create({
              id: rollbackSecretariatId,
              prefeitura_id: firstTenant,
              nome: "Registro temporário de rollback",
              status: "ATIVO",
            });
            throw new Error("Falha intencional do teste de rollback");
          }),
        ),
        /Falha intencional do teste de rollback/,
      );
      assert.equal(
        await withPrismaTenant(firstTenant, (tenantClient) =>
          prismaModel(tenantClient, "secretaria")
            .where({ prefeitura_id: firstTenant, id: rollbackSecretariatId })
            .first(),
        ),
        null,
      );
      const publicHostDirectoryEntry = await prismaModel(
        client,
        "tenant_host_directory",
      )
        .where({ prefeitura_id: firstTenant })
        .first();
      assert.equal(publicHostDirectoryEntry?.app_url, firstAppUrl);
      assert.equal(publicHostDirectoryEntry?.prefeitura_id, firstTenant);

      await assert.rejects(
        withPrismaTransaction(async () => {
          await withPrismaTenant(firstTenant, async () => undefined);
          await withPrismaTenant(secondTenant, async () => undefined);
        }),
        /Uma transação não pode atravessar prefeituras/,
      );

      await withPrismaTenant(firstTenant, (tenantClient) =>
        prismaModel(tenantClient, "bairro").create({
          id: neighborhoodId,
          prefeitura_id: firstTenant,
          municipio_id: cityId,
          codigo: "CONTRATO",
          nome: "Bairro de contrato",
        }),
      );

      assert.equal(
        await prismaModel(client, "bairro")
          .where({ id: neighborhoodId })
          .first(),
        null,
      );
      assert.equal(
        await withPrismaTenant(secondTenant, (tenantClient) =>
          prismaModel(tenantClient, "bairro")
            .where({ id: neighborhoodId })
            .first(),
        ),
        null,
      );

      await assert.rejects(
        withPrismaTenant(secondTenant, (tenantClient) =>
          prismaModel(tenantClient, "bairro").create({
            id: randomUUID(),
            prefeitura_id: firstTenant,
            municipio_id: cityId,
            codigo: "FORA-DO-ESCOPO",
            nome: "Não deve ser inserido",
          }),
        ),
      );
      await assert.rejects(
        withPrismaTenant(secondTenant, (tenantClient) =>
          prismaModel(tenantClient, "tenant_host_directory").upsert({
            create: {
              prefeitura_id: firstTenant,
              app_url: `https://${randomUUID()}.example.test`,
            },
            update: { app_url: `https://${randomUUID()}.example.test` },
            conflictOn: ["prefeitura_id"],
          }),
        ),
      );
    } finally {
      try {
        for (const linkId of [identityLinkId, failedIdentityLinkId]) {
          await withPrismaTenant(firstTenant, (tenantClient) =>
            prismaModel(tenantClient, "alocacao_usuario")
              .where({ prefeitura_id: firstTenant, vinculo_usuario_id: linkId })
              .deleteAndCount(),
          );
          await withPrismaTenant(firstTenant, (tenantClient) =>
            prismaModel(tenantClient, "vinculo_usuario")
              .where({ prefeitura_id: firstTenant, id: linkId })
              .deleteAndCount(),
          );
        }
        for (const userId of [identityUserId, failedIdentityUserId])
          await prismaModel(client, "usuario")
            .where({ id: userId })
            .deleteAndCount();
        await withPrismaTenant(firstTenant, (tenantClient) =>
          prismaModel(tenantClient, "secretaria")
            .where({ prefeitura_id: firstTenant, id: rollbackSecretariatId })
            .deleteAndCount(),
        );
        await withPrismaTenant(firstTenant, (tenantClient) =>
          prismaModel(tenantClient, "unidade_organizacional")
            .where({ prefeitura_id: firstTenant, id: identityUnitId })
            .deleteAndCount(),
        );
        await withPrismaTenant(firstTenant, (tenantClient) =>
          prismaModel(tenantClient, "secretaria")
            .where({ prefeitura_id: firstTenant, id: identitySecretariatId })
            .deleteAndCount(),
        );
        await withPrismaTenant(firstTenant, (tenantClient) =>
          prismaModel(tenantClient, "tenant_host_directory")
            .where({ prefeitura_id: firstTenant })
            .deleteAndCount(),
        );
        await withPrismaTenant(secondTenant, (tenantClient) =>
          prismaModel(tenantClient, "tenant_host_directory")
            .where({ prefeitura_id: secondTenant })
            .deleteAndCount(),
        );
        await withPrismaTenant(firstTenant, (tenantClient) =>
          prismaModel(tenantClient, "bairro")
            .where({ id: neighborhoodId })
            .deleteAndCount(),
        );
        await prismaModel(client, "prefeitura")
          .where({ id: secondTenant })
          .deleteAndCount();
        await prismaModel(client, "prefeitura")
          .where({ id: firstTenant })
          .deleteAndCount();
        await prismaModel(client, "plataforma")
          .where({ id: secondPlatformId })
          .deleteAndCount();
        await prismaModel(client, "plataforma")
          .where({ id: firstPlatformId })
          .deleteAndCount();
        await prismaModel(client, "municipio")
          .where({ id: secondCityId })
          .deleteAndCount();
        await prismaModel(client, "municipio")
          .where({ id: cityId })
          .deleteAndCount();
      } finally {
        await closePrismaClient();
      }
    }
  },
);
