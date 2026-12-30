import crypto from "node:crypto";
import type {
  MunicipalAdminConfigurationWriteModel,
  MunicipalAdminConfigurationWriter,
} from "../../core/application/ports/municipal-admin-configuration-reader";
import {
  PrismaPersistenceError,
  translatePrismaError,
} from "../prisma/prisma-errors";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";

type Row = Record<string, unknown>;

function fail(
  message: string,
  code: ConstructorParameters<typeof PrismaPersistenceError>[1],
  status: ConstructorParameters<typeof PrismaPersistenceError>[2],
): never {
  throw new PrismaPersistenceError(message, code, status);
}

function requireRow(rows: Row[], message: string): Row {
  const row = rows[0];
  if (!row) return fail(message, "PERSISTENCE_NOT_FOUND", 404);
  return row;
}

function ensureUniqueIds(ids: string[], label: string) {
  if (new Set(ids).size !== ids.length)
    fail(
      `A configuração contém ${label} duplicados.`,
      "PERSISTENCE_UNIQUE_CONFLICT",
      409,
    );
}

export class PrismaMunicipalAdminConfigurationWriter
  implements MunicipalAdminConfigurationWriter
{
  async save(
    municipalityId: string,
    actor: { id: string; isPlatformAdmin: boolean },
    configuration: MunicipalAdminConfigurationWriteModel,
  ): Promise<void> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    try {
      await withPrismaTenant(municipalityId, async (client) => {
        const prefeitura = requireRow(
          await prismaFindMany(client, "prefeitura", {
            where: { id: prefeituraId },
            take: 1,
          }),
          "A prefeitura não existe no escopo autenticado.",
        );
        await prismaModel(client, "prefeitura").upsert({
          create: prefeitura,
          update: { nome_oficial: configuration.municipio.trim() },
          conflictOn: ["id"],
        });

        if (configuration.branding) {
          const emailConfiguration = requireRow(
            await prismaFindMany(
              client,
              "configuracao_institucional_prefeitura",
              {
                where: { prefeitura_id: prefeituraId },
                take: 1,
              },
            ),
            "Configure primeiro os dados de e-mail institucional para editar a marca.",
          );
          await prismaModel(
            client,
            "configuracao_institucional_prefeitura",
          ).upsert({
            create: emailConfiguration,
            update: {
              brand_name: configuration.branding.shortName.trim(),
              brand_color: configuration.branding.primaryColor,
              updated_at: new Date(),
            },
            conflictOn: ["configuracao_email_id"],
          });
        }

        const existingSecretariats = await prismaFindMany(
          client,
          "secretaria",
          {
            where: { prefeitura_id: prefeituraId },
          },
        );
        const secretariatIds = new Set(
          existingSecretariats.map((row) => String(row.id)),
        );
        const submittedSecretariatIds = configuration.secretariats.flatMap(
          (item) => (item.id ? [item.id] : []),
        );
        ensureUniqueIds(
          submittedSecretariatIds,
          "identificadores de secretaria",
        );
        for (const item of configuration.secretariats) {
          const id = item.id ?? crypto.randomUUID();
          if (item.id && !secretariatIds.has(id))
            fail(
              "A secretaria não existe nesta prefeitura.",
              "PERSISTENCE_TENANT_MISMATCH",
              409,
            );
          await prismaModel(client, "secretaria").upsert({
            create: {
              id,
              prefeitura_id: prefeituraId,
              nome: item.name.trim(),
              status: item.active ? "ATIVO" : "INATIVO",
              criado_em: new Date(),
            },
            update: {
              nome: item.name.trim(),
              status: item.active ? "ATIVO" : "INATIVO",
            },
            conflictOn: ["id"],
          });
          secretariatIds.add(id);
        }

        const existingUnits = await prismaFindMany(
          client,
          "unidade_organizacional",
          {
            where: { prefeitura_id: prefeituraId },
          },
        );
        const unitIds = new Set(existingUnits.map((row) => String(row.id)));
        ensureUniqueIds(
          configuration.units.flatMap((item) => (item.id ? [item.id] : [])),
          "identificadores de unidade",
        );
        for (const item of configuration.units) {
          if (!secretariatIds.has(item.secretariaId))
            fail(
              "A unidade referencia uma secretaria de outra prefeitura ou inexistente.",
              "PERSISTENCE_FK_CONFLICT",
              409,
            );
          const id = item.id ?? crypto.randomUUID();
          if (item.id && !unitIds.has(id))
            fail(
              "A unidade não existe nesta prefeitura.",
              "PERSISTENCE_TENANT_MISMATCH",
              409,
            );
          await prismaModel(client, "unidade_organizacional").upsert({
            create: {
              id,
              prefeitura_id: prefeituraId,
              secretaria_id: item.secretariaId,
              nome: item.name.trim(),
              tipo: item.type,
              status: item.active ? "ATIVO" : "INATIVO",
              inicio: new Date(),
            },
            update: {
              secretaria_id: item.secretariaId,
              nome: item.name.trim(),
              tipo: item.type,
              status: item.active ? "ATIVO" : "INATIVO",
            },
            conflictOn: ["id"],
          });
          unitIds.add(id);
        }

        const moduleRows = await prismaFindMany(client, "modulo");
        const knownModules = new Map(
          moduleRows.map((row) => [String(row.id), row]),
        );
        const submittedModuleIds = configuration.modules.map((item) => item.id);
        ensureUniqueIds(submittedModuleIds, "módulos");
        if (
          submittedModuleIds.length !== knownModules.size ||
          [...knownModules.keys()].some(
            (id) => !submittedModuleIds.includes(id),
          )
        )
          fail(
            "A configuração deve informar o estado de todos os módulos cadastrados.",
            "PERSISTENCE_CHECK_CONFLICT",
            409,
          );
        for (const item of configuration.modules) {
          if (!knownModules.has(item.id))
            fail(
              "O módulo informado não existe no catálogo da plataforma.",
              "PERSISTENCE_NOT_FOUND",
              404,
            );
          const existing = (
            await prismaFindMany(client, "prefeitura_modulo", {
              where: { prefeitura_id: prefeituraId, modulo_id: item.id },
              orderBy: { inicio: "desc" },
              take: 1,
            })
          )[0];
          const status = item.enabled ? "ATIVO" : "INATIVO";
          if (existing) {
            await prismaModel(client, "prefeitura_modulo").upsert({
              create: existing,
              update: { status },
              conflictOn: ["id"],
            });
          } else {
            await prismaModel(client, "prefeitura_modulo").create({
              id: crypto.randomUUID(),
              prefeitura_id: prefeituraId,
              modulo_id: item.id,
              status,
              inicio: new Date(),
            });
          }
        }

        if (configuration.parameters) {
          const actorLink = (
            await prismaFindMany(client, "vinculo_usuario", {
              where: {
                prefeitura_id: prefeituraId,
                usuario_id: actor.id,
                status: "ATIVO",
                vinculo_institucional: "ADMIN",
              },
              take: 1,
            })
          )[0];
          const globalUser = actor.isPlatformAdmin
            ? (
                await prismaFindMany(client, "usuario", {
                  where: { id: actor.id, is_platform_admin: true, ativo: true },
                  take: 1,
                })
              )[0]
            : undefined;
          if (!actorLink && !globalUser)
            fail(
              actor.isPlatformAdmin
                ? "A conta global não foi confirmada como administradora ativa na plataforma."
                : "O administrador não possui vínculo ativo nesta prefeitura.",
              "PERSISTENCE_TENANT_MISMATCH",
              409,
            );
          const managementModule = moduleRows.find(
            (row) => row.codigo === "GESTAO",
          );
          if (!managementModule)
            fail(
              "O módulo de gestão não existe no catálogo.",
              "PERSISTENCE_FK_CONFLICT",
              409,
            );
          const versions = await prismaFindMany(
            client,
            "versao_configuracao_municipal",
            {
              where: {
                prefeitura_id: prefeituraId,
                chave: "PARAMETROS_MUNICIPAIS",
              },
            },
          );
          const version =
            versions.reduce(
              (maximum, row) => Math.max(maximum, Number(row.versao) || 0),
              0,
            ) + 1;
          await prismaModel(client, "versao_configuracao_municipal").create({
            id: crypto.randomUUID(),
            prefeitura_id: prefeituraId,
            modulo_id: String(managementModule.id),
            chave: "PARAMETROS_MUNICIPAIS",
            versao: version,
            parametros: configuration.parameters,
            autor_id: actorLink ? String(actorLink.id) : null,
            aprovador_id: actorLink ? String(actorLink.id) : null,
            autor_usuario_id: globalUser ? actor.id : null,
            aprovador_usuario_id: globalUser ? actor.id : null,
          });
        }
      });
    } catch (error) {
      throw translatePrismaError(error);
    }
  }
}
