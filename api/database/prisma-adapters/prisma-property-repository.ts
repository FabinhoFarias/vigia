import type { PropertyRepository } from "../../modules/territorios/application/property-repository";
import {
  Property,
  type PropertyRecord,
} from "../../modules/territorios/domain/property";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
  type PrismaExecutor,
} from "../prisma/prisma-client";
import { prismaFindMany } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;
function requiredText(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new PrismaPersistenceError(
      `O campo persistido ${label} está ausente ou inválido.`,
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  return value;
}

function nullableText(value: unknown, label: string): string | null {
  if (value === null || typeof value === "undefined") return null;
  if (typeof value !== "string")
    throw new PrismaPersistenceError(
      `O campo persistido ${label} é inválido.`,
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  return value;
}

const propertyTypes = new Set([
  "RESIDENCIAL",
  "PREDIO",
  "COMERCIAL",
  "TERRENO",
  "ESCOLA",
  "UBS",
  "IGREJA",
  "INDUSTRIAL",
  "PONTO_ESTRATEGICO",
  "OUTRO",
]);

async function queryProperties(
  client: PrismaExecutor,
  prefeituraId: string,
  publicMunicipalityId: string,
): Promise<PropertyRecord[]> {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const [
    properties,
    neighborhoods,
    blocks,
    versions,
    territories,
    territoryVersions,
    associations,
    cycles,
  ] = await Promise.all([
    prismaFindMany(client, "imovel", {
      where: { prefeitura_id: prefeituraId },
    }),
    prismaFindMany(client, "bairro", {
      where: { prefeitura_id: prefeituraId },
    }),
    prismaFindMany(client, "quarteirao", {
      where: { prefeitura_id: prefeituraId },
    }),
    prismaFindMany(client, "versao_cadastro_imovel", {
      where: { prefeitura_id: prefeituraId },
      orderBy: { versao: "desc" },
    }),
    prismaFindMany(client, "unidade_territorial", {
      where: { prefeitura_id: prefeituraId },
    }),
    prismaFindMany(client, "versao_unidade_territorial", {
      where: { prefeitura_id: prefeituraId },
    }),
    prismaFindMany(client, "associacao_imovel_territorio", {
      where: { prefeitura_id: prefeituraId },
    }),
    prismaFindMany(client, "ciclo", {
      where: {
        prefeitura_id: prefeituraId,
        periodo_inicio: { lte: today },
        periodo_fim: { gte: today },
      },
      take: 2,
    }),
  ]);

  if (cycles.length > 1)
    throw new PrismaPersistenceError(
      "Há mais de um ciclo vigente para a prefeitura na data atual.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  const currentCycleId = cycles[0]?.id;
  const planning = currentCycleId
    ? await prismaFindMany(client, "planejamento", {
        where: { prefeitura_id: prefeituraId, ciclo_id: currentCycleId },
      })
    : [];
  const planningIds = planning.map((item) => item.id);
  const [items, assignments, links, units] = await Promise.all([
    planningIds.length
      ? prismaFindMany(client, "item_planejamento", {
          where: {
            prefeitura_id: prefeituraId,
            planejamento_id: { in: planningIds },
          },
        })
      : Promise.resolve([]),
    planningIds.length
      ? prismaFindMany(client, "atribuicao", {
          where: {
            prefeitura_id: prefeituraId,
            planejamento_id: { in: planningIds },
          },
        })
      : Promise.resolve([]),
    prismaFindMany(client, "vinculo_usuario", {
      where: { prefeitura_id: prefeituraId },
    }),
    prismaFindMany(client, "unidade_organizacional", {
      where: { prefeitura_id: prefeituraId },
    }),
  ]);

  const neighborhoodById = new Map(
    neighborhoods.map((row) => [String(row.id), row]),
  );
  const blockById = new Map(blocks.map((row) => [String(row.id), row]));
  const versionByPropertyId = new Map<string, Row>();
  for (const version of versions) {
    const propertyId = String(version.imovel_id);
    if (!versionByPropertyId.has(propertyId))
      versionByPropertyId.set(propertyId, version);
  }
  const territoryById = new Map(
    territories.map((row) => [String(row.id), row]),
  );
  const territoryVersionById = new Map(
    territoryVersions.map((row) => [String(row.id), row]),
  );
  const sectorByPropertyVersion = new Map<string, string>();
  for (const association of associations) {
    const propertyVersionId = requiredText(
      association.imovel_versao_id,
      "versão do imóvel associada ao território",
    );
    const territoryVersion = territoryVersionById.get(
      String(association.territorio_versao_id),
    );
    if (!territoryVersion)
      throw new PrismaPersistenceError(
        "Uma associação territorial referencia uma versão inexistente.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const propertyVersionExists = versions.some(
      (version) => String(version.id) === propertyVersionId,
    );
    if (!propertyVersionExists)
      throw new PrismaPersistenceError(
        "Uma associação territorial referencia uma versão de imóvel inexistente.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const territory = territoryVersion
      ? territoryById.get(String(territoryVersion.territorio_id))
      : undefined;
    if (!territory)
      throw new PrismaPersistenceError(
        "Uma versão territorial referencia um território inexistente.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    if (territory.tipo === "SETOR") {
      const sectorName =
        nullableText(territoryVersion.nome, "nome da versão territorial") ??
        nullableText(territory.codigo_local, "código local do setor");
      if (!sectorName?.trim())
        throw new PrismaPersistenceError(
          "Um setor associado ao imóvel não possui nome ou código persistido.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      if (sectorByPropertyVersion.has(propertyVersionId))
        throw new PrismaPersistenceError(
          "Uma versão de imóvel está associada a mais de um setor.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      sectorByPropertyVersion.set(propertyVersionId, sectorName);
    }
  }
  const planningById = new Map(planning.map((row) => [String(row.id), row]));
  const planningByProperty = new Map<string, string>();
  for (const item of items) {
    const propertyId = requiredText(item.imovel_id, "imóvel planejado");
    const planningId = requiredText(
      item.planejamento_id,
      "planejamento do imóvel",
    );
    if (!planningById.has(planningId))
      throw new PrismaPersistenceError(
        "Um item de planejamento referencia um planejamento inexistente.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    if (planningByProperty.has(propertyId))
      throw new PrismaPersistenceError(
        "O imóvel aparece mais de uma vez no planejamento vigente.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    planningByProperty.set(propertyId, planningId);
  }
  const linkById = new Map(links.map((row) => [String(row.id), row]));
  const unitById = new Map(units.map((row) => [String(row.id), row]));
  const aceByPlanning = new Map<string, string>();
  for (const assignment of assignments) {
    const link = linkById.get(String(assignment.responsavel_id));
    const assignmentPlanId = requiredText(
      assignment.planejamento_id,
      "planejamento da atribuição",
    );
    if (!planningById.has(assignmentPlanId) || !link)
      throw new PrismaPersistenceError(
        "Uma atribuição referencia um planejamento ou vínculo de usuário inexistente.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    if (aceByPlanning.has(assignmentPlanId))
      throw new PrismaPersistenceError(
        "O planejamento vigente possui mais de um ACE responsável.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    aceByPlanning.set(
      assignmentPlanId,
      requiredText(link.usuario_id, "usuário do vínculo atribuído"),
    );
  }

  return properties.map((property) => {
    const version = versionByPropertyId.get(String(property.id));
    const neighborhood = neighborhoodById.get(String(property.bairro_id));
    const block = blockById.get(String(property.quarteirao_id));
    if (
      !neighborhood ||
      !block ||
      typeof block.codigo_numero !== "number" ||
      !Number.isInteger(block.codigo_numero) ||
      block.codigo_numero < 1 ||
      !version ||
      typeof version.tipo !== "string" ||
      !propertyTypes.has(version.tipo)
    )
      throw new PrismaPersistenceError(
        "O cadastro do imóvel está incompleto ou contém referência territorial inválida.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const planId = planningByProperty.get(String(property.id));
    const plan = planId ? planningById.get(planId) : undefined;
    if (planId && !plan)
      throw new PrismaPersistenceError(
        "O imóvel referencia um planejamento vigente inexistente.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const unit = plan
      ? unitById.get(String(plan.unidade_responsavel_id))
      : undefined;
    if (plan && !unit)
      throw new PrismaPersistenceError(
        "O planejamento do imóvel referencia uma unidade inexistente.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const assignedAceId = plan ? aceByPlanning.get(String(plan.id)) : undefined;
    if (
      plan &&
      assignments.some(
        (assignment) => assignment.planejamento_id === plan.id,
      ) &&
      !assignedAceId
    )
      throw new PrismaPersistenceError(
        "A atribuição do imóvel não possui ACE válido.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    return {
      id: String(property.id),
      municipalityId: publicMunicipalityId,
      secretariaId: unit
        ? requiredText(
            unit.secretaria_id,
            "secretaria da unidade do planejamento",
          )
        : null,
      unidadeId: plan
        ? requiredText(plan.unidade_responsavel_id, "unidade do planejamento")
        : null,
      number: requiredText(version?.numero, "número do imóvel"),
      street: requiredText(version?.logradouro, "logradouro do imóvel"),
      neighborhood: requiredText(neighborhood.nome, "nome do bairro"),
      sector: version
        ? (sectorByPropertyVersion.get(String(version.id)) ?? null)
        : null,
      block: block.codigo_numero,
      type: requiredText(
        version.tipo,
        "tipo do imóvel",
      ) as PropertyRecord["type"],
      assignedAceId: assignedAceId ?? null,
    };
  });
}

/** Repositório Prisma: toda consulta requer e filtra pelo UUID da prefeitura. */
export class PrismaPropertyRepository implements PropertyRepository {
  async list(filters: {
    search?: string;
    block?: number;
    assignedAceId?: string;
    municipalityId: string;
  }) {
    const prefeituraId = resolveDatabasePrefeituraId(filters.municipalityId);
    const records = await withPrismaTenant(filters.municipalityId, (client) =>
      queryProperties(client, prefeituraId, filters.municipalityId),
    );
    const query = filters.search?.trim().toLocaleLowerCase("pt-BR");
    return records
      .filter((property) => {
        if (filters.block !== undefined && property.block !== filters.block)
          return false;
        if (
          filters.assignedAceId &&
          property.assignedAceId !== filters.assignedAceId
        )
          return false;
        if (!query) return true;
        return [property.number, property.street, String(property.block)].some(
          (value) => value.toLocaleLowerCase("pt-BR").includes(query),
        );
      })
      .map((property) => Property.rehydrate(property));
  }

  async findById(id: string, municipalityId: string) {
    const properties = await this.list({ municipalityId });
    return properties.find((property) => property.id === id) ?? null;
  }
}
