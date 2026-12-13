import type { PropertyRepository } from "../../../application/ports/outbound/property-repository";
import {
  Property,
  type PropertyRecord,
} from "../../../domain/geography/property";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
  type PrismaExecutor,
} from "../../../../database/prisma/prisma-client";

type Row = Record<string, unknown>;
type Delegate = {
  findMany(args: Record<string, unknown>): Promise<Row[]>;
  findFirst(args: Record<string, unknown>): Promise<Row | null>;
};

function model(client: PrismaExecutor, name: string): Delegate {
  const delegateName = name.replace(/_([a-z])/g, (_match, letter: string) =>
    letter.toUpperCase(),
  );
  return (client as unknown as Record<string, Delegate>)[delegateName]!;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function number(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function queryProperties(
  client: PrismaExecutor,
  prefeituraId: string,
  publicMunicipalityId: string,
): Promise<PropertyRecord[]> {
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
    model(client, "imovel").findMany({
      where: { prefeitura_id: prefeituraId },
    }),
    model(client, "bairro").findMany({
      where: { prefeitura_id: prefeituraId },
    }),
    model(client, "quarteirao").findMany({
      where: { prefeitura_id: prefeituraId },
    }),
    model(client, "versao_cadastro_imovel").findMany({
      where: { prefeitura_id: prefeituraId },
      orderBy: { versao: "desc" },
    }),
    model(client, "unidade_territorial").findMany({
      where: { prefeitura_id: prefeituraId },
    }),
    model(client, "versao_unidade_territorial").findMany({
      where: { prefeitura_id: prefeituraId },
    }),
    model(client, "associacao_imovel_territorio").findMany({
      where: { prefeitura_id: prefeituraId },
    }),
    model(client, "ciclo").findMany({
      where: { prefeitura_id: prefeituraId },
      orderBy: { periodo_inicio: "desc" },
      take: 1,
    }),
  ]);

  const currentCycleId = cycles[0]?.id;
  const planning = currentCycleId
    ? await model(client, "planejamento").findMany({
        where: { prefeitura_id: prefeituraId, ciclo_id: currentCycleId },
      })
    : [];
  const planningIds = planning.map((item) => item.id);
  const [items, assignments, links, units] = await Promise.all([
    planningIds.length
      ? model(client, "item_planejamento").findMany({
          where: {
            prefeitura_id: prefeituraId,
            planejamento_id: { in: planningIds },
          },
        })
      : Promise.resolve([]),
    planningIds.length
      ? model(client, "atribuicao").findMany({
          where: {
            prefeitura_id: prefeituraId,
            planejamento_id: { in: planningIds },
          },
        })
      : Promise.resolve([]),
    model(client, "vinculo_usuario").findMany({
      where: { prefeitura_id: prefeituraId },
    }),
    model(client, "unidade_organizacional").findMany({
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
    const territoryVersion = territoryVersionById.get(
      String(association.territorio_versao_id),
    );
    const territory = territoryVersion
      ? territoryById.get(String(territoryVersion.territorio_id))
      : undefined;
    if (territory?.tipo === "SETOR")
      sectorByPropertyVersion.set(
        String(association.imovel_versao_id),
        text(
          territoryVersion?.nome,
          text(territory.codigo_local, "Setor não informado"),
        ),
      );
  }
  const planningById = new Map(planning.map((row) => [String(row.id), row]));
  const planningByProperty = new Map(
    items.map((row) => [String(row.imovel_id), String(row.planejamento_id)]),
  );
  const linkById = new Map(links.map((row) => [String(row.id), row]));
  const unitById = new Map(units.map((row) => [String(row.id), row]));
  const aceByPlanning = new Map<string, string>();
  for (const assignment of assignments) {
    const link = linkById.get(String(assignment.responsavel_id));
    if (link)
      aceByPlanning.set(
        String(assignment.planejamento_id),
        String(link.usuario_id),
      );
  }

  return properties.map((property) => {
    const version = versionByPropertyId.get(String(property.id));
    const neighborhood = neighborhoodById.get(String(property.bairro_id));
    const block = blockById.get(String(property.quarteirao_id));
    const planId = planningByProperty.get(String(property.id));
    const plan = planId ? planningById.get(planId) : undefined;
    const unit = plan
      ? unitById.get(String(plan.unidade_responsavel_id))
      : undefined;
    return {
      id: String(property.id),
      municipalityId: publicMunicipalityId,
      secretariaId: text(unit?.secretaria_id, ""),
      unidadeId: text(plan?.unidade_responsavel_id, ""),
      number: text(version?.numero),
      street: text(version?.logradouro),
      neighborhood: text(neighborhood?.nome),
      sector: version
        ? (sectorByPropertyVersion.get(String(version.id)) ??
          "Setor não informado")
        : "Setor não informado",
      block: number(block?.codigo_numero),
      type: text(version?.tipo, "OUTRO") as PropertyRecord["type"],
      assignedAceId: plan ? (aceByPlanning.get(String(plan.id)) ?? null) : null,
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
