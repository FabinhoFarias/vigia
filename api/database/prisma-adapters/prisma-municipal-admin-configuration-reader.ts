import type {
  MunicipalAdminConfigurationReadModel,
  MunicipalAdminConfigurationReader,
} from "../../core/application/ports/municipal-admin-configuration-reader";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany } from "../prisma/prisma-operations";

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

function active(row: Row) {
  return row.status === "ATIVO";
}

function municipalParameters(rows: Row[]) {
  const latest = [...rows]
    .filter((row) => row.chave === "PARAMETROS_MUNICIPAIS")
    .sort(
      (left, right) => Number(right.versao ?? 0) - Number(left.versao ?? 0),
    )[0];
  const value = latest?.parametros;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const parameters = value as Record<string, unknown>;
  if (
    typeof parameters.cycleDays !== "number" ||
    typeof parameters.strategicInspectionDays !== "number" ||
    typeof parameters.defaultZone !== "string" ||
    typeof parameters.epidemiologicalWeekStart !== "string"
  )
    return null;
  return {
    cycleDays: parameters.cycleDays,
    strategicInspectionDays: parameters.strategicInspectionDays,
    defaultZone: parameters.defaultZone,
    epidemiologicalWeekStart: parameters.epidemiologicalWeekStart,
  };
}

export class PrismaMunicipalAdminConfigurationReader
  implements MunicipalAdminConfigurationReader
{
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
        await prismaFindMany(client, "configuracao_email_institucional", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        })
      )[0];
      const color = String(emailConfig?.brand_color ?? "#006B4F");
      return {
        primaryColor: /^#[\da-f]{6}$/i.test(color) ? color : "#006B4F",
      };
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
      const municipio = (
        await prismaFindMany(client, "municipio", {
          where: { id: prefeitura.municipio_id },
          take: 1,
        })
      )[0];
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
        prismaFindMany(client, "configuracao_email_institucional", {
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
        entitlementRows.filter(active).map((row) => String(row.modulo_id)),
      );
      const brand = emailConfig[0];
      const brandName = String(
        brand?.brand_name ?? prefeitura.nome_oficial ?? "VIGIA+",
      );
      const rawColor = String(brand?.brand_color ?? "#006B4F");
      const primaryColor = /^#[\da-f]{6}$/i.test(rawColor)
        ? rawColor
        : "#006B4F";
      const catalogVersion = (rows: Row[], field: string) => {
        const versions = rows
          .map((row) => Number(row[field]))
          .filter(Number.isFinite);
        return versions.length ? String(Math.max(...versions)) : "Sem versão";
      };
      return {
        municipalityId,
        municipio: String(
          prefeitura.nome_oficial ?? municipio?.nome ?? "Prefeitura",
        ),
        ibgeCode: String(municipio?.codigo_ibge ?? ""),
        state: "Não informado",
        status: String(prefeitura.status ?? "INDEFINIDO"),
        secretariats: secretariatRows.map((row) => ({
          id: String(row.id),
          name: String(row.nome ?? ""),
        })),
        units: unitRows.map((row) => ({
          id: String(row.id),
          name: String(row.nome ?? ""),
          type: String(row.tipo ?? "UNIDADE"),
          active: active(row),
          secretariaId: String(row.secretaria_id ?? ""),
        })),
        modules: moduleRows.flatMap((row) => {
          const code = String(row.codigo ?? "");
          const presentation = modules[code];
          return presentation
            ? [
                {
                  id: String(row.id),
                  label: String(row.nome ?? code),
                  ...presentation,
                  enabled: entitlements.has(String(row.id)),
                },
              ]
            : [];
        }),
        branding: {
          shortName: brandName,
          primaryColor,
          secondaryColor: "#FFFFFF",
          logoLabel: `Identidade visual de ${brandName}`,
        },
        parameters: municipalParameters(parameterVersions),
        territoryCount: territories.length,
        productCount: products.length,
        catalogs: [
          {
            name: "Ações de controle",
            version: "Persistido",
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
