import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  prismaClient,
  withPrismaTenant,
  withPrismaTransaction,
} from "./prisma-client";
import { translatePrismaError } from "./prisma-errors";

test("traduz conflitos Prisma para códigos estáveis de persistência", () => {
  const unique = translatePrismaError({ code: "P2002" });
  assert.equal(unique.name, "PersistenceConstraintError");
  assert.equal(
    (unique as Error & { code: string }).code,
    "PERSISTENCE_UNIQUE_CONFLICT",
  );
  assert.equal((unique as Error & { statusCode: number }).statusCode, 409);

  const foreignKey = translatePrismaError({ code: "P2003" });
  assert.equal(
    (foreignKey as Error & { code: string }).code,
    "PERSISTENCE_FK_CONFLICT",
  );
});

test(
  "RLS PostgreSQL nega leitura sem tenant e impede acesso cruzado entre prefeituras",
  { skip: !process.env.DATABASE_URL && "DATABASE_URL não configurada" },
  async () => {
    const firstTenant = randomUUID();
    const secondTenant = randomUUID();
    const cityId = randomUUID();
    const secondCityId = randomUUID();
    const firstPlatformId = randomUUID();
    const secondPlatformId = randomUUID();
    const neighborhoodId = randomUUID();
    const city = prismaClient as unknown as {
      municipio: {
        create(args: { data: Record<string, unknown> }): Promise<unknown>;
        deleteMany(args: { where: { id: string } }): Promise<unknown>;
      };
      plataforma: {
        create(args: { data: Record<string, unknown> }): Promise<unknown>;
        deleteMany(args: { where: { id: string } }): Promise<unknown>;
      };
      prefeitura: {
        create(args: { data: Record<string, unknown> }): Promise<unknown>;
        deleteMany(args: { where: { id: string } }): Promise<unknown>;
      };
      bairro: {
        create(args: { data: Record<string, unknown> }): Promise<unknown>;
        findUnique(args: { where: { id: string } }): Promise<unknown>;
        deleteMany(args: { where: { id: string } }): Promise<unknown>;
      };
    };

    try {
      await city.municipio.create({
        data: {
          id: cityId,
          codigo_ibge: `TEST-${cityId}`,
          nome: "Município de contrato",
        },
      });
      await city.municipio.create({
        data: {
          id: secondCityId,
          codigo_ibge: `TEST-${secondCityId}`,
          nome: "Outro município",
        },
      });
      await city.plataforma.create({
        data: { id: firstPlatformId, codigo: `TEST-${firstPlatformId}` },
      });
      await city.plataforma.create({
        data: { id: secondPlatformId, codigo: `TEST-${secondPlatformId}` },
      });
      await city.prefeitura.create({
        data: {
          id: firstTenant,
          plataforma_id: firstPlatformId,
          municipio_id: cityId,
        },
      });
      await city.prefeitura.create({
        data: {
          id: secondTenant,
          plataforma_id: secondPlatformId,
          municipio_id: secondCityId,
        },
      });

      await assert.rejects(
        withPrismaTransaction(async () => {
          await withPrismaTenant(firstTenant, async () => undefined);
          await withPrismaTenant(secondTenant, async () => undefined);
        }),
        /Uma transação não pode atravessar prefeituras/,
      );

      await withPrismaTenant(firstTenant, async (client) => {
        await (client as unknown as typeof city).bairro.create({
          data: {
            id: neighborhoodId,
            prefeitura_id: firstTenant,
            municipio_id: cityId,
            codigo: "CONTRATO",
            nome: "Bairro de contrato",
          },
        });
      });

      const hiddenWithoutTenant = await city.bairro.findUnique({
        where: { id: neighborhoodId },
      });
      assert.equal(hiddenWithoutTenant, null);

      const hiddenFromOtherTenant = await withPrismaTenant(
        secondTenant,
        (client) =>
          (client as unknown as typeof city).bairro.findUnique({
            where: { id: neighborhoodId },
          }),
      );
      assert.equal(hiddenFromOtherTenant, null);

      await assert.rejects(
        withPrismaTenant(secondTenant, (client) =>
          (client as unknown as typeof city).bairro.create({
            data: {
              id: randomUUID(),
              prefeitura_id: firstTenant,
              municipio_id: cityId,
              codigo: "FORA-DO-ESCOPO",
              nome: "Não deve ser inserido",
            },
          }),
        ),
      );
    } finally {
      await withPrismaTenant(firstTenant, (client) =>
        (client as unknown as typeof city).bairro.deleteMany({
          where: { id: neighborhoodId },
        }),
      );
      await city.prefeitura.deleteMany({ where: { id: secondTenant } });
      await city.prefeitura.deleteMany({ where: { id: firstTenant } });
      await city.plataforma.deleteMany({ where: { id: secondPlatformId } });
      await city.plataforma.deleteMany({ where: { id: firstPlatformId } });
      await city.municipio.deleteMany({ where: { id: secondCityId } });
      await city.municipio.deleteMany({ where: { id: cityId } });
    }
  },
);
