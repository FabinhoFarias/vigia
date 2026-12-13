import { mockLocationEvents, mockMapBounds } from "./data/hotspots";
import {
  mockOrganizations,
  mockOrganizationScopesByUser,
} from "./data/organization";
import { properties } from "./data/properties";
import { mockSanitation, mockRecifeSanitation } from "./data/sanitation";
import { mockApiData } from ".";
import {
  RelationalMemoryDatabase,
  type RelationalSeed,
} from "./relational-memory-database";

export interface InMemoryMockDatabase {
  api: typeof mockApiData;
  properties: typeof properties;
  organizations: typeof mockOrganizations;
  userScopes: typeof mockOrganizationScopesByUser;
  locationEvents: typeof mockLocationEvents;
  mapBounds: typeof mockMapBounds;
  sanitation: Array<Record<string, unknown>>;
  relational: RelationalMemoryDatabase;
}

export type InMemoryMockDatabaseSeed = Partial<
  Omit<InMemoryMockDatabase, "relational">
>;

function relationalSeed(
  database: Omit<InMemoryMockDatabase, "relational">,
): RelationalSeed {
  const municipalityIds = [
    ...new Set(database.properties.map((property) => property.municipalityId)),
  ];
  const neighborhoods = new Map<string, Record<string, unknown>>();
  const blocks = new Map<string, Record<string, unknown>>();
  const territories = new Map<string, Record<string, unknown>>();
  const propertyReferences = new Map<
    string,
    {
      neighborhoodId: string;
      blockId: string;
      blockTerritoryId: string;
      sectorTerritoryId: string;
    }
  >();

  for (const property of database.properties) {
    const neighborhoodId = `${property.municipalityId}:bairro:${property.neighborhood}`;
    neighborhoods.set(neighborhoodId, {
      id: neighborhoodId,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      codigo: property.neighborhood,
      nome: property.neighborhood,
      status: "ATIVO",
    });

    const blockId = `${property.municipalityId}:quarteirao:${property.neighborhood}:${property.block}`;
    blocks.set(blockId, {
      id: blockId,
      prefeitura_id: property.municipalityId,
      bairro_id: neighborhoodId,
      codigo_numero: property.block,
      status: "ATIVO",
    });

    const blockTerritoryId = `${property.municipalityId}:territorio:quarteirao:${property.neighborhood}:${property.block}`;
    territories.set(blockTerritoryId, {
      id: blockTerritoryId,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      tipo: "QUARTEIRAO",
      codigo_local: `${property.neighborhood}:${property.block}`,
    });

    const sectorTerritoryId = `${property.municipalityId}:territorio:setor:${property.sector}`;
    territories.set(sectorTerritoryId, {
      id: sectorTerritoryId,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      tipo: "SETOR",
      codigo_local: property.sector,
    });
    propertyReferences.set(property.id, {
      neighborhoodId,
      blockId,
      blockTerritoryId,
      sectorTerritoryId,
    });
  }

  const territoryVersions = [...territories.values()].map((territory) => ({
    id: `${String(territory.id)}:versao:1`,
    prefeitura_id: territory.prefeitura_id as string,
    territorio_id: territory.id as string,
    versao: 1,
    nome:
      territory.tipo === "SETOR"
        ? String(territory.codigo_local)
        : `Quarteirão ${String(territory.codigo_local).split(":").at(-1)}`,
  }));
  const territoryVersionId = new Map(
    territoryVersions.map((version) => [version.territorio_id, version.id]),
  );

  const currentCycleByMunicipality = new Map<string, string>();
  for (const municipalityId of municipalityIds) {
    const cycles = database.api.ciclos.filter(
      (cycle) => cycle.municipalityId === municipalityId,
    );
    const currentCycle =
      cycles.find((cycle) => cycle.id.endsWith("-6")) ?? cycles.at(-1);
    if (currentCycle)
      currentCycleByMunicipality.set(municipalityId, currentCycle.id);
  }

  const planningRows = new Map<string, Record<string, unknown>>();
  const assignmentRows = new Map<string, Record<string, unknown>>();
  const planningItemRows: Record<string, unknown>[] = [];
  for (const property of database.properties) {
    const reference = propertyReferences.get(property.id);
    const cycleId = currentCycleByMunicipality.get(property.municipalityId);
    if (!reference || !cycleId) continue;
    const planningId = `planejamento:${reference.blockTerritoryId}:${property.unidadeId}:${cycleId}`;
    const modalityId = `modalidade:${property.municipalityId}:levantamento-indice`;
    planningRows.set(planningId, {
      id: planningId,
      prefeitura_id: property.municipalityId,
      unidade_responsavel_id: property.unidadeId,
      ciclo_id: cycleId,
      modalidade_versao_id: modalityId,
      territorio_id: reference.blockTerritoryId,
      status: "PUBLICADO",
    });
    planningItemRows.push({
      id: `item-planejamento:${planningId}:${property.id}`,
      prefeitura_id: property.municipalityId,
      planejamento_id: planningId,
      imovel_id: property.id,
      sequencia_percurso: Number(property.number) || 0,
    });

    if (property.assignedAceId) {
      const assignmentId = `atribuicao:${planningId}:${property.assignedAceId}`;
      assignmentRows.set(assignmentId, {
        id: assignmentId,
        prefeitura_id: property.municipalityId,
        planejamento_id: planningId,
        responsavel_id: `vinculo:${property.assignedAceId}`,
      });
    }
  }

  const relational: RelationalSeed = {
    plataforma: municipalityIds.map((prefeituraId) => ({
      id: `plataforma-demo:${prefeituraId}`,
      prefeitura_id: prefeituraId,
      codigo: "vigia-demo",
      nome: "VIGIA+",
    })),
    municipio: municipalityIds.map((prefeituraId) => ({
      id: prefeituraId,
      prefeitura_id: prefeituraId,
      nome: prefeituraId === "recife" ? "Recife" : "Lagoa de Itaenga",
    })),
    prefeitura: municipalityIds.map((prefeituraId) => ({
      id: prefeituraId,
      prefeitura_id: prefeituraId,
      plataforma_id: `plataforma-demo:${prefeituraId}`,
      municipio_id: prefeituraId,
      nome_oficial:
        prefeituraId === "recife"
          ? "Prefeitura do Recife"
          : "Prefeitura de Lagoa de Itaenga",
    })),
    secretaria: database.organizations.flatMap((organization) =>
      organization.secretarias.map((secretaria) => ({
        id: secretaria.id,
        prefeitura_id: organization.municipalityId,
        nome: secretaria.nome,
        codigo: secretaria.id,
      })),
    ),
    unidade_organizacional: database.organizations.flatMap((organization) =>
      organization.unidades.map((unidade) => ({
        id: unidade.id,
        prefeitura_id: organization.municipalityId,
        secretaria_id: unidade.secretariaId,
        nome: unidade.id,
        codigo: unidade.id,
      })),
    ),
    usuario: database.api.usuarios.map((user) => ({
      id: user.id,
      prefeitura_id: user.municipalityId,
      nome: user.name,
      identidade_externa: user.email,
      ativo: user.status === "ATIVO",
    })),
    vinculo_usuario: database.api.usuarios.map((user) => ({
      id: `vinculo:${user.id}`,
      prefeitura_id: user.municipalityId,
      usuario_id: user.id,
      status: user.status,
      vinculo_institucional: user.funcao,
    })),
    bairro: [...neighborhoods.values()] as RelationalSeed["bairro"],
    quarteirao: [...blocks.values()] as RelationalSeed["quarteirao"],
    unidade_territorial: [
      ...territories.values(),
    ] as RelationalSeed["unidade_territorial"],
    versao_unidade_territorial: territoryVersions,
    imovel: database.properties.map((property) => ({
      id: property.id,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      bairro_id: propertyReferences.get(property.id)!.neighborhoodId,
      quarteirao_id: propertyReferences.get(property.id)!.blockId,
      codigo_local: property.id,
      origem_cadastro: "MOCK",
    })),
    versao_cadastro_imovel: database.properties.map((property) => ({
      id: `versao-imovel:${property.id}:1`,
      prefeitura_id: property.municipalityId,
      imovel_id: property.id,
      versao: 1,
      logradouro: property.street,
      numero: property.number,
      tipo: property.type,
      municipio_id: property.municipalityId,
    })),
    associacao_imovel_territorio: database.properties.flatMap((property) => {
      const references = propertyReferences.get(property.id)!;
      const propertyVersionId = `versao-imovel:${property.id}:1`;
      return [references.blockTerritoryId, references.sectorTerritoryId].map(
        (territoryId) => ({
          id: `associacao:${propertyVersionId}:${territoryId}`,
          prefeitura_id: property.municipalityId,
          imovel_versao_id: propertyVersionId,
          territorio_versao_id: territoryVersionId.get(territoryId)!,
          tipo_vinculo:
            territoryId === references.blockTerritoryId
              ? "QUARTEIRAO"
              : "SETOR",
        }),
      );
    }),
    modalidade_versao: municipalityIds.map((prefeituraId) => ({
      id: `modalidade:${prefeituraId}:levantamento-indice`,
      prefeitura_id: prefeituraId,
      codigo: "LEVANTAMENTO_INDICE",
      versao: 1,
    })),
    ciclo: database.api.ciclos.map((cycle) => ({
      id: cycle.id,
      prefeitura_id: cycle.municipalityId,
      periodo_inicio: cycle.inicio,
      periodo_fim: cycle.fim,
    })),
    planejamento: [...planningRows.values()] as RelationalSeed["planejamento"],
    atribuicao: [...assignmentRows.values()] as RelationalSeed["atribuicao"],
    item_planejamento: planningItemRows as RelationalSeed["item_planejamento"],
  };
  return relational;
}

/** Cria um conjunto de dados mutável e isolado para uma instância da API. */
export function createMockDatabase(
  seed: InMemoryMockDatabaseSeed = {},
): InMemoryMockDatabase {
  const database = {
    api: structuredClone(seed.api ?? mockApiData),
    properties: structuredClone(seed.properties ?? properties),
    organizations: structuredClone(seed.organizations ?? mockOrganizations),
    userScopes: structuredClone(
      seed.userScopes ?? mockOrganizationScopesByUser,
    ),
    locationEvents: structuredClone(seed.locationEvents ?? mockLocationEvents),
    mapBounds: structuredClone(seed.mapBounds ?? mockMapBounds),
    sanitation: structuredClone(
      seed.sanitation ?? [...mockSanitation, ...mockRecifeSanitation],
    ),
  };
  return {
    ...database,
    relational: new RelationalMemoryDatabase(relationalSeed(database)),
  };
}
