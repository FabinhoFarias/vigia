import type { PropertyRepository } from "../../../application/ports/outbound/property-repository";
import {
  Property,
  type PropertyRecord,
} from "../../../domain/geography/property";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";

function adicionarCoordenadasDemonstrativas(
  property: PropertyRecord,
): PropertyRecord {
  const number = Number(property.number.replace(/\D/g, "")) || 1;
  const recife = property.municipalityId === "recife";
  return {
    ...property,
    latitude: (recife ? -8.11 : -7.95) + ((number * 11) % 140) / 10000,
    longitude: (recife ? -34.96 : -35.31) + ((number * 7) % 190) / 10000,
    pontoMapa: {
      x: 8 + ((number * 37) % 840) / 10,
      y: 8 + ((number * 53) % 840) / 10,
    },
  };
}

/** Adaptador mock de imóveis ligado à base isolada da composição. */
export class MockPropertyRepository implements PropertyRepository {
  private readonly projections = new Map<
    string,
    { revision: number; records: PropertyRecord[] }
  >();

  constructor(private readonly database: InMemoryMockDatabase) {}

  private relationalProperties(municipalityId: string): PropertyRecord[] {
    const relational = this.database.relational;
    const cached = this.projections.get(municipalityId);
    if (cached?.revision === relational.revision)
      return structuredClone(cached.records);
    const properties = relational.findMany("imovel", municipalityId);
    const neighborhoods = new Map(
      relational
        .findMany("bairro", municipalityId)
        .map((row) => [row.id, String(row.nome ?? "")]),
    );
    const blocks = new Map(
      relational
        .findMany("quarteirao", municipalityId)
        .map((row) => [row.id, Number(row.codigo_numero)]),
    );
    const versions = new Map(
      relational
        .findMany("versao_cadastro_imovel", municipalityId)
        .map((row) => [String(row.imovel_id), row]),
    );
    const territoryVersions = new Map(
      relational
        .findMany("versao_unidade_territorial", municipalityId)
        .map((row) => [row.id, row]),
    );
    const sectorByPropertyVersion = new Map<string, string>();
    for (const association of relational.findMany(
      "associacao_imovel_territorio",
      municipalityId,
    )) {
      if (association.tipo_vinculo !== "SETOR") continue;
      const territoryVersion = territoryVersions.get(
        String(association.territorio_versao_id),
      );
      if (territoryVersion)
        sectorByPropertyVersion.set(
          String(association.imovel_versao_id),
          String(territoryVersion.nome ?? ""),
        );
    }

    const planningById = new Map(
      relational
        .findMany("planejamento", municipalityId)
        .map((row) => [row.id, row]),
    );
    const planningIdByProperty = new Map(
      relational
        .findMany("item_planejamento", municipalityId)
        .map((row) => [String(row.imovel_id), String(row.planejamento_id)]),
    );
    const assignedUserByPlanning = new Map<string, string>();
    const userIdByLink = new Map(
      relational
        .findMany("vinculo_usuario", municipalityId)
        .map((row) => [row.id, String(row.usuario_id)]),
    );
    for (const assignment of relational.findMany(
      "atribuicao",
      municipalityId,
    )) {
      const userId = userIdByLink.get(String(assignment.responsavel_id));
      if (userId)
        assignedUserByPlanning.set(String(assignment.planejamento_id), userId);
    }
    const secretariatByUnit = new Map(
      relational
        .findMany("unidade_organizacional", municipalityId)
        .map((row) => [row.id, String(row.secretaria_id ?? "")]),
    );

    const records = properties.flatMap((property) => {
      const version = versions.get(property.id);
      const planningId = planningIdByProperty.get(property.id);
      const planning = planningId ? planningById.get(planningId) : undefined;
      const unitId = String(planning?.unidade_responsavel_id ?? "");
      const neighborhood = neighborhoods.get(String(property.bairro_id));
      const block = blocks.get(String(property.quarteirao_id));
      const street = String(version?.logradouro ?? "");
      const number = String(version?.numero ?? "");
      const sector = version
        ? sectorByPropertyVersion.get(String(version.id))
        : undefined;
      const secretariaId = secretariatByUnit.get(unitId);
      if (
        !version ||
        !planning ||
        !neighborhood ||
        block === undefined ||
        !sector ||
        !secretariaId
      )
        return [];
      return [
        {
          id: property.id,
          municipalityId,
          secretariaId,
          unidadeId: unitId,
          number,
          street,
          neighborhood,
          sector,
          block,
          type: String(version.tipo) as PropertyRecord["type"],
          assignedAceId: assignedUserByPlanning.get(planning.id) ?? null,
        },
      ];
    });
    this.projections.set(municipalityId, {
      revision: relational.revision,
      records: structuredClone(records),
    });
    return records;
  }

  async list(filters: {
    search?: string;
    block?: number;
    assignedAceId?: string;
    municipalityId: string;
  }): Promise<Property[]> {
    const search = filters.search?.trim().toLocaleLowerCase("pt-BR");
    return this.relationalProperties(filters.municipalityId)
      .filter((property) => {
        if (filters.block !== undefined && property.block !== filters.block)
          return false;
        if (
          filters.assignedAceId &&
          property.assignedAceId !== filters.assignedAceId
        )
          return false;
        if (!search) return true;
        return [property.number, property.street, String(property.block)].some(
          (value) => value.toLocaleLowerCase("pt-BR").includes(search),
        );
      })
      .map((property) =>
        Property.rehydrate(adicionarCoordenadasDemonstrativas(property)),
      );
  }

  async findById(id: string, municipalityId: string) {
    const row = this.database.relational.findById("imovel", id, municipalityId);
    const property = row
      ? this.relationalProperties(municipalityId).find((item) => item.id === id)
      : undefined;
    return property
      ? Property.rehydrate(adicionarCoordenadasDemonstrativas(property))
      : null;
  }
}
