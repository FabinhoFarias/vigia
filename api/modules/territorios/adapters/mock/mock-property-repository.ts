import type { PropertyRepository } from "../../application/property-repository";
import { Property, type PropertyRecord } from "../../domain/property";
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
    {
      revision: number;
      records: PropertyRecord[];
      recordsById: Map<string, PropertyRecord>;
    }
  >();

  constructor(
    private readonly database: InMemoryMockDatabase,
    private readonly includeDemonstrativeCoordinates = process.env
      .API_DEMO_MODE === "true",
  ) {}

  private present(property: PropertyRecord) {
    return Property.rehydrate(
      this.includeDemonstrativeCoordinates
        ? adicionarCoordenadasDemonstrativas(property)
        : property,
    );
  }

  private relationalProjection(municipalityId: string) {
    const relational = this.database.relational;
    const cached = this.projections.get(municipalityId);
    if (cached?.revision === relational.propertyProjectionRevision)
      return cached;
    const properties = relational.findManySelected("imovel", municipalityId, [
      "bairro_id",
      "quarteirao_id",
    ]);
    const neighborhoods = new Map(
      relational
        .findManySelected("bairro", municipalityId, ["nome"])
        .map((row) => [row.id, String(row.nome ?? "")]),
    );
    const blocks = new Map(
      relational
        .findManySelected("quarteirao", municipalityId, ["codigo_numero"])
        .map((row) => [row.id, Number(row.codigo_numero)]),
    );
    const versions = new Map(
      relational
        .findManySelected("versao_cadastro_imovel", municipalityId, [
          "imovel_id",
          "logradouro",
          "numero",
          "tipo",
        ])
        .map((row) => [String(row.imovel_id), row]),
    );
    const territoryVersions = new Map(
      relational
        .findManySelected("versao_unidade_territorial", municipalityId, [
          "nome",
        ])
        .map((row) => [row.id, row]),
    );
    const sectorByPropertyVersion = new Map<string, string>();
    for (const association of relational.findManySelected(
      "associacao_imovel_territorio",
      municipalityId,
      ["tipo_vinculo", "territorio_versao_id", "imovel_versao_id"],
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
        .findManySelected("planejamento", municipalityId, [
          "unidade_responsavel_id",
        ])
        .map((row) => [row.id, row]),
    );
    const planningIdByProperty = new Map(
      relational
        .findManySelected("item_planejamento", municipalityId, [
          "imovel_id",
          "planejamento_id",
        ])
        .map((row) => [String(row.imovel_id), String(row.planejamento_id)]),
    );
    const assignedUserByPlanning = new Map<string, string>();
    const userIdByLink = new Map(
      relational
        .findManySelected("vinculo_usuario", municipalityId, ["usuario_id"])
        .map((row) => [row.id, String(row.usuario_id)]),
    );
    for (const assignment of relational.findManySelected(
      "atribuicao",
      municipalityId,
      ["planejamento_id", "responsavel_id"],
    )) {
      const userId = userIdByLink.get(String(assignment.responsavel_id));
      if (userId)
        assignedUserByPlanning.set(String(assignment.planejamento_id), userId);
    }
    const secretariatByUnit = new Map(
      relational
        .findManySelected("unidade_organizacional", municipalityId, [
          "secretaria_id",
        ])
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
      revision: relational.propertyProjectionRevision,
      records,
      recordsById: new Map(records.map((property) => [property.id, property])),
    });
    return this.projections.get(municipalityId)!;
  }

  async list(filters: {
    search?: string;
    block?: number;
    assignedAceId?: string;
    municipalityId: string;
  }): Promise<Property[]> {
    const search = filters.search?.trim().toLocaleLowerCase("pt-BR");
    return this.relationalProjection(filters.municipalityId)
      .records.filter((property) => {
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
      .map((property) => this.present(property));
  }

  async findById(id: string, municipalityId: string) {
    const row = this.database.relational.findById("imovel", id, municipalityId);
    const property = row
      ? this.relationalProjection(municipalityId).recordsById.get(id)
      : undefined;
    return property ? this.present(property) : null;
  }
}
