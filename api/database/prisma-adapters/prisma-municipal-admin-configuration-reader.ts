import type {
  MunicipalAdminConfigurationReadModel,
  MunicipalAdminConfigurationReader,
} from "../../core/application/ports/municipal-admin-configuration-reader";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { PrismaPersistenceError } from "../prisma/prisma-errors";
import { prismaFindMany } from "../prisma/prisma-operations";
import { resolveMunicipalTimeZone } from "../../core/domain/brazil-date-time";

type Row = Record<string, unknown>;

const modules: Record<string, { route: string; description: string }> = {
  TERRITORIOS: {
    route: "/conferencia-territorial",
    description: "Territórios e imóveis municipais.",
  },
  CAMPO: {
    route: "/visitas",
    description: "Imóveis, visitas e produção de campo.",
  },
  LABORATORIO: {
    route: "/laboratorio",
    description: "Amostras e análises laboratoriais.",
  },
  ESTOQUE: {
    route: "/estoque",
    description: "Produtos e movimentações de estoque.",
  },
  GESTAO: {
    route: "/atividades-do-ciclo",
    description: "Planejamento e acompanhamento do ciclo.",
  },
};

function checkConflict(message: string): never {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
}

function requiredString(row: Row, field: string, label: string): string {
  const value = row[field];
  if (typeof value !== "string" || !value.trim())
    return checkConflict(
      `O campo persistido ${label} está ausente ou inválido.`,
    );
  return value;
}

function nullableString(row: Row, field: string, label: string): string | null {
  const value = row[field];
  if (value === null || typeof value === "undefined") return null;
  if (typeof value !== "string")
    return checkConflict(`O campo persistido ${label} é inválido.`);
  return value;
}

function primaryBrandColorFrom(row: Row | undefined): string | null {
  if (!row) return null;
  const primaryColor = row.brand_color;
  if (typeof primaryColor !== "string" || !/^#[0-9a-f]{6}$/i.test(primaryColor))
    return checkConflict("A cor principal persistida da marca é inválida.");
  return primaryColor;
}

function operationalStatus(row: Row, label: string): string {
  const value = requiredString(row, "status", label);
  if (
    !["PENDENTE", "ATIVO", "SUSPENSO", "INATIVO", "ENCERRADO"].includes(value)
  )
    return checkConflict(`O status persistido de ${label} é inválido.`);
  return value;
}

function municipalParameters(rows: Row[]) {
  const matching = rows.filter((row) => row.chave === "PARAMETROS_MUNICIPAIS");
  if (!matching.length) return null;
  const latest = matching.reduce((current, candidate) => {
    if (
      !Number.isSafeInteger(current.versao) ||
      !Number.isSafeInteger(candidate.versao)
    )
      return checkConflict("A versão dos parâmetros municipais é inválida.");
    return Number(candidate.versao) > Number(current.versao)
      ? candidate
      : current;
  });
  const value = latest.parametros;
  if (!value || typeof value !== "object" || Array.isArray(value))
    return checkConflict("Os parâmetros municipais persistidos são inválidos.");
  const parameters = value as Record<string, unknown>;
  if (
    typeof parameters.cycleDays !== "number" ||
    !Number.isFinite(parameters.cycleDays) ||
    typeof parameters.strategicInspectionDays !== "number" ||
    !Number.isFinite(parameters.strategicInspectionDays) ||
    typeof parameters.defaultZone !== "string" ||
    !parameters.defaultZone.trim() ||
    typeof parameters.epidemiologicalWeekStart !== "string" ||
    !parameters.epidemiologicalWeekStart.trim()
  )
    return checkConflict(
      "Os parâmetros municipais persistidos estão incompletos.",
    );
  return {
    cycleDays: parameters.cycleDays,
    strategicInspectionDays: parameters.strategicInspectionDays,
    defaultZone: parameters.defaultZone,
    epidemiologicalWeekStart: parameters.epidemiologicalWeekStart,
    timeZone: resolveMunicipalTimeZone(
      parameters.timeZone ??
        parameters.timezone ??
        parameters.fusoHorario ??
        parameters.defaultZone,
    ),
  };
}

function catalogVersion(rows: Row[], field: string): string | null {
  if (!rows.length) return null;
  const versions = rows.map((row) => row[field]);
  if (versions.some((value) => !Number.isSafeInteger(value)))
    return checkConflict("Um catálogo municipal possui versão inválida.");
  return String(Math.max(...versions.map(Number)));
}

function brandingFrom(row: Row | undefined) {
  if (!row) return null;
  const shortName = requiredString(row, "brand_name", "nome curto da marca");
  const primaryColor = primaryBrandColorFrom(row);
  if (!primaryColor)
    return checkConflict("A cor principal persistida da marca está ausente.");
  return { shortName, primaryColor };
}

export class PrismaMunicipalAdminConfigurationReader
  implements MunicipalAdminConfigurationReader
{
  async readMunicipalityIdentity(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const prefeitura = (
        await prismaFindMany(client, "prefeitura", {
          where: { id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!prefeitura) return null;
      const municipioId = requiredString(
        prefeitura,
        "municipio_id",
        "referência ao município",
      );
      const municipio = (
        await prismaFindMany(client, "municipio", {
          where: { id: municipioId },
          take: 1,
        })
      )[0];
      if (!municipio)
        throw new PrismaPersistenceError(
          "A prefeitura referencia um município inexistente.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      const name =
        nullableString(
          prefeitura,
          "nome_oficial",
          "nome oficial da prefeitura",
        ) ?? nullableString(municipio, "nome", "nome do município");
      if (!name?.trim())
        return checkConflict(
          "A prefeitura não possui nome oficial persistido.",
        );
      return { municipalityId, municipio: name, state: null };
    });
  }

  async readBranding(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const prefeitura = (
        await prismaFindMany(client, "prefeitura", {
          where: { id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!prefeitura) return null;
      const emailConfig = (
        await prismaFindMany(client, "configuracao_institucional_prefeitura", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        })
      )[0];
      const primaryColor = primaryBrandColorFrom(emailConfig);
      return primaryColor ? { primaryColor } : null;
    });
  }

  async read(
    municipalityId: string,
  ): Promise<MunicipalAdminConfigurationReadModel | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const prefeitura = (
        await prismaFindMany(client, "prefeitura", {
          where: { id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!prefeitura) return null;
      const municipalityRecordId = requiredString(
        prefeitura,
        "municipio_id",
        "referência ao município",
      );
      const municipio = (
        await prismaFindMany(client, "municipio", {
          where: { id: municipalityRecordId },
          take: 1,
        })
      )[0];
      if (!municipio)
        throw new PrismaPersistenceError(
          "A prefeitura referencia um município inexistente.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      const [
        secretariatRows,
        unitRows,
        moduleRows,
        entitlementRows,
        territories,
        products,
        actions,
        modalities,
        emailConfig,
        parameterVersions,
      ] = await Promise.all([
        prismaFindMany(client, "secretaria", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "unidade_organizacional", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "modulo", {}),
        prismaFindMany(client, "prefeitura_modulo", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "unidade_territorial", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "produto_insumo", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "catalogo_acoes_controle", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "modalidade_versao", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "configuracao_institucional_prefeitura", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        }),
        prismaFindMany(client, "versao_configuracao_municipal", {
          where: {
            prefeitura_id: prefeituraId,
            chave: "PARAMETROS_MUNICIPAIS",
          },
        }),
      ]);
      const entitlements = new Set(
        entitlementRows
          .filter(
            (row) =>
              operationalStatus(row, "licenciamento municipal") === "ATIVO",
          )
          .map((row) => requiredString(row, "modulo_id", "módulo licenciado")),
      );
      const branding = brandingFrom(emailConfig[0]);
      const municipalityName =
        nullableString(
          prefeitura,
          "nome_oficial",
          "nome oficial da prefeitura",
        ) ?? nullableString(municipio, "nome", "nome do município");
      if (!municipalityName?.trim())
        return checkConflict(
          "A prefeitura não possui nome oficial persistido.",
        );
      const prefeituraStatus = operationalStatus(prefeitura, "prefeitura");
      const secretariats = secretariatRows.map((row) => ({
        id: requiredString(row, "id", "identificador da secretaria"),
        name: requiredString(row, "nome", "nome da secretaria"),
        active: operationalStatus(row, "secretaria") === "ATIVO",
      }));
      const units = unitRows.map((row) => {
        const status = operationalStatus(row, "unidade organizacional");
        return {
          id: requiredString(row, "id", "identificador da unidade"),
          name: requiredString(row, "nome", "nome da unidade"),
          type: nullableString(row, "tipo", "tipo da unidade"),
          active: status === "ATIVO",
          secretariaId: requiredString(
            row,
            "secretaria_id",
            "secretaria da unidade",
          ),
        };
      });
      const modulesReadModel = moduleRows.map((row) => {
        const id = requiredString(row, "id", "identificador do módulo");
        const code = requiredString(row, "codigo", "código do módulo");
        const presentation = modules[code];
        if (!presentation)
          return checkConflict(
            "O banco contém um módulo sem apresentação cadastrada.",
          );
        return {
          id,
          label: requiredString(row, "nome", "nome do módulo"),
          ...presentation,
          enabled: entitlements.has(id),
        };
      });
      return {
        municipalityId,
        municipio: municipalityName,
        ibgeCode: nullableString(municipio, "codigo_ibge", "código IBGE"),
        state: null,
        status: prefeituraStatus,
        secretariats,
        units,
        modules: modulesReadModel,
        branding,
        parameters: municipalParameters(parameterVersions),
        territoryCount: territories.length,
        productCount: products.length,
        catalogs: [
          {
            name: "Ações de controle",
            version: null,
            items: actions.length,
          },
          {
            name: "Modalidades de visita",
            version: catalogVersion(modalities, "versao"),
            items: modalities.length,
          },
        ],
      };
    });
  }
}
