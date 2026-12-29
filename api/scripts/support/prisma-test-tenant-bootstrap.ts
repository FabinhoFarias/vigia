import crypto from "node:crypto";
import {
  configuredDatabaseTenantMappings,
  currentPrismaTransaction,
  resolveDatabasePrefeituraId,
  withPrismaTenant,
  withPrismaTransaction,
} from "../../database/prisma/prisma-client";
import { PrismaPersistenceError } from "../../database/prisma/prisma-errors";
import {
  prismaFindMany,
  prismaModel,
} from "../../database/prisma/prisma-operations";
import {
  platformModuleCodes,
  type PlatformModuleCode,
} from "../../core/domain/module-entitlement";

const moduleNames: Record<PlatformModuleCode, string> = {
  TERRITORIOS: "Territórios",
  CAMPO: "Campo",
  LABORATORIO: "Laboratório",
  ESTOQUE: "Estoque",
  GESTAO: "Gestão",
};

/** CLI-only operation for the explicitly confirmed test database. */
export async function enableTestTenantModules(municipalityId: string) {
  const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
  return withPrismaTenant(municipalityId, async (client) => {
    for (const moduleCode of platformModuleCodes) {
      let moduleRecord = (
        await prismaFindMany(client, "modulo", {
          where: { codigo: moduleCode },
          take: 1,
        })
      )[0];
      if (!moduleRecord) {
        moduleRecord = await prismaModel(client, "modulo").create({
          id: crypto.randomUUID(),
          codigo: moduleCode,
          nome: moduleNames[moduleCode],
          versao_contrato: "v1",
        });
      }
      const entitlement = (
        await prismaFindMany(client, "prefeitura_modulo", {
          where: {
            prefeitura_id: prefeituraId,
            modulo_id: moduleRecord.id,
            status: "ATIVO",
          },
          take: 1,
        })
      )[0];
      if (!entitlement) {
        await prismaModel(client, "prefeitura_modulo").create({
          id: crypto.randomUUID(),
          prefeitura_id: prefeituraId,
          modulo_id: moduleRecord.id,
          status: "ATIVO",
          inicio: new Date(),
        });
      }
    }
    return [...platformModuleCodes];
  });
}

/** Test-only tenant creation used by the guarded platform-admin bootstrap CLI. */
export async function bootstrapInitialTestTenant(input: {
  municipalityId: string;
  municipalityName: string;
  unitName: string;
}) {
  const { municipalityId, municipalityName, unitName } = input;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(municipalityId))
    throw new PrismaPersistenceError(
      "O identificador da prefeitura é inválido.",
      "PERSISTENCE_CHECK_CONFLICT",
      400,
    );
  if (!municipalityName.trim() || !unitName.trim())
    throw new PrismaPersistenceError(
      "Nome da prefeitura e da unidade são obrigatórios.",
      "PERSISTENCE_CHECK_CONFLICT",
      400,
    );

  const institutionCode = `VIGIA-TEST-${municipalityId.toUpperCase()}`;
  const configuredMap = configuredDatabaseTenantMappings();
  return withPrismaTransaction(async () => {
    const transaction = currentPrismaTransaction();
    if (!transaction)
      throw new PrismaPersistenceError(
        "Não foi possível abrir a transação de bootstrap.",
        "PERSISTENCE_UNAVAILABLE",
        503,
      );
    const existingPrefeitura = (
      await prismaFindMany(transaction, "prefeitura", {
        where: { identificador_institucional: institutionCode },
        take: 1,
      })
    )[0];
    const existingMapping = configuredMap[municipalityId];
    let prefeituraId: string;
    let platformId: string;
    let municipalityRecordId: string;
    if (existingPrefeitura) {
      prefeituraId = String(existingPrefeitura.id);
      platformId = String(existingPrefeitura.plataforma_id);
      municipalityRecordId = String(existingPrefeitura.municipio_id);
      if (existingMapping && existingMapping !== prefeituraId)
        throw new PrismaPersistenceError(
          "O mapeamento configurado não corresponde à prefeitura existente.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
    } else {
      if (existingMapping)
        throw new PrismaPersistenceError(
          "O mapeamento aponta para uma prefeitura que não existe.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      prefeituraId = crypto.randomUUID();
      platformId = crypto.randomUUID();
      municipalityRecordId = crypto.randomUUID();
      await prismaModel(transaction, "plataforma").create({
        id: platformId,
        codigo: institutionCode,
        nome: municipalityName,
        status: "ATIVO",
        criado_em: new Date(),
      });
      await prismaModel(transaction, "municipio").create({
        id: municipalityRecordId,
        nome: municipalityName,
      });
      await prismaModel(transaction, "prefeitura").create({
        id: prefeituraId,
        plataforma_id: platformId,
        municipio_id: municipalityRecordId,
        nome_oficial: municipalityName,
        identificador_institucional: institutionCode,
        status: "ATIVO",
        fuso_horario: "America/Recife",
        criado_em: new Date(),
      });
    }
    process.env.API_DATABASE_TENANT_IDS_JSON = JSON.stringify({
      ...configuredMap,
      [municipalityId]: prefeituraId,
    });
    const tenant = await withPrismaTenant(municipalityId, async (client) => {
      let secretaria = (
        await prismaFindMany(client, "secretaria", {
          where: { prefeitura_id: prefeituraId, codigo: "BOOTSTRAP-ADMIN" },
          take: 1,
        })
      )[0];
      if (!secretaria) {
        secretaria = await prismaModel(client, "secretaria").create({
          id: crypto.randomUUID(),
          prefeitura_id: prefeituraId,
          nome: unitName,
          identificador_institucional: institutionCode,
          codigo: "BOOTSTRAP-ADMIN",
          status: "ATIVO",
          criado_em: new Date(),
        });
      }
      let unit = (
        await prismaFindMany(client, "unidade_organizacional", {
          where: {
            prefeitura_id: prefeituraId,
            codigo: "BOOTSTRAP-ADMIN",
          },
          take: 1,
        })
      )[0];
      if (!unit) {
        unit = await prismaModel(client, "unidade_organizacional").create({
          id: crypto.randomUUID(),
          prefeitura_id: prefeituraId,
          secretaria_id: String(secretaria.id),
          codigo: "BOOTSTRAP-ADMIN",
          nome: unitName,
          tipo: "ADMINISTRATIVA",
          status: "ATIVO",
          inicio: new Date(),
        });
      }
      if (typeof unit.secretaria_id !== "string" || typeof unit.id !== "string")
        throw new PrismaPersistenceError(
          "A unidade administrativa criada está incompleta.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      return {
        prefeituraId,
        platformId,
        municipalityRecordId,
        secretariaId: unit.secretaria_id,
        unitId: unit.id,
      };
    });
    await enableTestTenantModules(municipalityId);
    return { municipalityId, ...tenant };
  });
}
