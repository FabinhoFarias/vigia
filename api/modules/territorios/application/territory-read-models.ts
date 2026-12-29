import { calculateCoverage } from "./calculate-coverage";
import type { PropertyProjection } from "../../../core/domain/property-projection";

export interface TerritoryActor {
  municipalityId: string;
  role?: string;
  userId?: string;
}
export type TerritoryProperty = PropertyProjection;
export interface TerritoryRecordView {
  id: string;
  municipalityId: string;
  nome: string;
  zona?: string;
  suspectedCases?: number;
  vectorFoci?: number;
  secretariaId?: string;
  unidadeId?: string;
}
export interface TerritoryVisitRecord {
  id: string;
  imovelId?: string;
  aceId?: string;
  cicloId?: string;
  acesso?: string;
  visitadoEm?: string;
  dataAtividade?: string;
  createdAt?: string;
  situacao?: string;
}
export interface TerritoryAssignmentRecord {
  id: string;
  quarteiraoId?: string;
  aceId?: string | null;
  cicloId?: string | null;
}
export interface TerritoryCoverageRecord {
  municipalityId: string;
  cicloId: string;
  atribuidos: number;
  visitados: number;
  pendentes: number;
  percentual: number;
  totalImoveisMunicipais: number;
  visitadosMunicipais: number;
  pendentesMunicipais: number;
  semAtribuicao: number;
  percentualMunicipal: number;
}
export interface TerritoryPrioritizationRecord {
  id: string;
  municipalityId: string;
  nome: string;
  distrito: string;
  notificacoesRecentes: number;
  notificacoesAnteriores: number;
  focosInformados: number;
  imoveisPendentes: number;
  imoveisTotal: number;
  origem: string;
}
export interface TerritoryBlockRecord {
  id: string;
  numero: number;
  bairro: string;
  aceId: string | null;
  cicloId: string | null;
  municipalityId: string;
  secretariaId: string | null;
  unidadeId: string | null;
  imoveisTotal: number;
  visitados: number;
  pendentes: number;
  cobertura: number;
}
export interface TerritoryReadModelPorts {
  properties: {
    list: {
      execute(query: {
        municipalityId: string;
        assignedAceId?: string;
      }): Promise<TerritoryProperty[]>;
    };
    get: {
      execute(
        id: string,
        municipalityId: string,
      ): Promise<TerritoryProperty | null>;
    };
  };
  territories(municipalityId: string): Promise<readonly TerritoryRecordView[]>;
}

/** Projeções e filtros territoriais autorizados, independentes de HTTP. */
export class TerritoryReadModels {
  constructor(private readonly ports: TerritoryReadModelPorts) {}

  prioritization(input: {
    municipalityId: string;
    territories: readonly TerritoryRecordView[];
    properties: readonly TerritoryProperty[];
    visits: readonly TerritoryVisitRecord[];
  }): TerritoryPrioritizationRecord[] {
    return input.territories.map((territory) => {
      const properties = input.properties.filter(
        (property) => property.neighborhood === territory.nome,
      );
      const propertyIds = new Set(properties.map((property) => property.id));
      const visitedPropertyIds = new Set(
        input.visits
          .filter((visit) => visit.acesso === "REALIZADO")
          .map((visit) => String(visit.imovelId ?? ""))
          .filter((propertyId) => propertyIds.has(propertyId)),
      );
      const suspectedCases = Number(territory.suspectedCases ?? 0);
      return {
        id: territory.id,
        municipalityId: input.municipalityId,
        nome: territory.nome,
        distrito: territory.zona === "Rural" ? "Área Rural" : "Área Urbana",
        notificacoesRecentes: suspectedCases,
        notificacoesAnteriores: Math.max(0, suspectedCases - 6),
        focosInformados: Number(territory.vectorFoci ?? 0),
        imoveisPendentes: Math.max(
          0,
          properties.length - visitedPropertyIds.size,
        ),
        imoveisTotal: properties.length,
        origem: "MOCK_API",
      };
    });
  }

  async scopedProperties(
    actor: TerritoryActor,
    inScope: (resource: TerritoryProperty) => boolean,
  ) {
    const properties = await this.ports.properties.list.execute({
      municipalityId: actor.municipalityId,
      ...(actor.role === "AGENTE_CAMPO" && actor.userId
        ? { assignedAceId: actor.userId }
        : {}),
    });
    return properties.filter(
      (property) =>
        property.municipalityId === actor.municipalityId && inScope(property),
    );
  }

  async scopedPropertyIds(
    actor: TerritoryActor,
    inScope: (resource: TerritoryProperty) => boolean,
  ) {
    return new Set(
      (await this.scopedProperties(actor, inScope)).map(
        (property) => property.id,
      ),
    );
  }

  async scopedTerritories(
    actor: TerritoryActor,
    inScope: (resource: TerritoryRecordView) => boolean,
  ) {
    const territories = (
      await this.ports.territories(actor.municipalityId)
    ).filter(
      (territory) =>
        territory.municipalityId === actor.municipalityId && inScope(territory),
    );
    if (actor.role !== "AGENTE_CAMPO") return territories;
    const neighborhoods = new Set(
      (await this.scopedProperties(actor, () => true)).map(
        (property) => property.neighborhood,
      ),
    );
    return territories.filter((territory) => neighborhoods.has(territory.nome));
  }

  async propertyInScope(
    propertyId: unknown,
    actor: TerritoryActor,
    inScope: (resource: TerritoryProperty) => boolean,
  ) {
    if (typeof propertyId !== "string" || !propertyId) return null;
    const property = await this.ports.properties.get.execute(
      propertyId,
      actor.municipalityId,
    );
    if (
      !property ||
      property.municipalityId !== actor.municipalityId ||
      !inScope(property)
    )
      return null;
    if (
      actor.role === "AGENTE_CAMPO" &&
      property.assignedAceId !== actor.userId
    )
      return null;
    return property;
  }

  coverage(input: {
    municipalityId: string;
    cycleId: string;
    properties: readonly TerritoryProperty[];
    assignedProperties: readonly TerritoryProperty[];
    visitedPropertyIds: ReadonlySet<string>;
  }): TerritoryCoverageRecord {
    const assigned = calculateCoverage(
      input.assignedProperties.map((property) => property.id),
      input.visitedPropertyIds,
    );
    const municipal = calculateCoverage(
      input.properties.map((property) => property.id),
      input.visitedPropertyIds,
    );
    return {
      municipalityId: input.municipalityId,
      cicloId: input.cycleId,
      atribuidos: assigned.total,
      visitados: assigned.visited,
      pendentes: assigned.pending,
      percentual: assigned.percentage,
      totalImoveisMunicipais: input.properties.length,
      visitadosMunicipais: municipal.visited,
      pendentesMunicipais: municipal.pending,
      semAtribuicao: Math.max(0, input.properties.length - assigned.total),
      percentualMunicipal: municipal.percentage,
    };
  }

  blocks(input: {
    municipalityId: string;
    role?: string;
    userId?: string;
    properties: readonly TerritoryProperty[];
    territories: readonly TerritoryRecordView[];
    assignments: readonly TerritoryAssignmentRecord[];
    visits: readonly TerritoryVisitRecord[];
  }): TerritoryBlockRecord[] {
    const blockGroups = new Map<string, TerritoryProperty[]>();
    for (const property of input.properties) {
      const number = Number(property.block);
      if (!Number.isInteger(number) || number < 1) continue;
      const key = `${property.neighborhood}\u0000${number}`;
      const group = blockGroups.get(key) ?? [];
      group.push(property);
      blockGroups.set(key, group);
    }
    return [...blockGroups.entries()]
      .sort(([left], [right]) => left.localeCompare(right, "pt-BR"))
      .map(([groupKey, properties]) => {
        const [neighborhood, rawNumber] = groupKey.split("\u0000");
        const number = Number(rawNumber);
        const assignment = input.assignments.find(
          (item) =>
            String(item.quarteiraoId).endsWith(`${neighborhood}:${number}`) &&
            (input.role !== "AGENTE_CAMPO" || item.aceId === input.userId),
        );
        const territory = input.territories.find(
          (item) => item.nome === neighborhood,
        );
        const assignedProperties = properties.filter(
          (item) => item.assignedAceId === assignment?.aceId,
        );
        const oneValue = (values: readonly (string | null | undefined)[]) => {
          const distinct = [
            ...new Set(
              values.filter((value): value is string => Boolean(value)),
            ),
          ];
          return distinct.length === 1 ? distinct[0]! : null;
        };
        const coverage = calculateCoverage(
          assignedProperties.map((item) => item.id),
          input.visits
            .filter(
              (visit) =>
                visit.aceId === assignment?.aceId &&
                visit.acesso === "REALIZADO",
            )
            .map((visit) => String(visit.imovelId ?? "")),
        );
        return {
          id:
            assignment?.quarteiraoId ??
            `quarteirao-${input.municipalityId}:territorio:quarteirao:${neighborhood}:${number}`,
          numero: number,
          bairro: territory?.nome ?? neighborhood,
          aceId: assignment?.aceId ?? null,
          cicloId: assignment?.cicloId ?? null,
          municipalityId: input.municipalityId,
          secretariaId: oneValue(properties.map((item) => item.secretariaId)),
          unidadeId: oneValue(properties.map((item) => item.unidadeId)),
          imoveisTotal: coverage.total,
          visitados: coverage.visited,
          pendentes: coverage.pending,
          cobertura: coverage.percentage,
        };
      });
  }

  projectProperty(
    property: TerritoryProperty,
    input: {
      zone?: string;
      visitsByCycle?: Record<
        string,
        { id: string; acesso: string; dataAtividade?: string } | null
      >;
      latestVisit?: TerritoryVisitRecord | null;
      demoCoordinates?: boolean;
      semVisita?: boolean;
    } = {},
  ) {
    const latitude = input.demoCoordinates ? -7.94 : property.latitude;
    const longitude = input.demoCoordinates ? -35.29 : property.longitude;
    return {
      ...property,
      numero: property.number,
      tipo: property.type,
      logradouro: property.street,
      quarteirao: String(property.block),
      codigoLocal: property.id,
      imovelVersaoId: property.id,
      territorioId: property.neighborhood,
      ...(!input.demoCoordinates ? { territorioVersaoId: "mock-v1" } : {}),
      situacaoCadastral: "ATIVO",
      ...(input.zone !== undefined
        ? { zona: input.zone === "Rural" ? "RURAL" : "URBANA" }
        : { zona: "URBANA" }),
      lado: "NORTE",
      sequenciaPercurso: Number(property.number),
      coordenadas: {
        latitude,
        longitude,
        origem: input.demoCoordinates ? "CADASTRO_DEMO" : "CADASTRO",
      },
      pontoMapa: input.demoCoordinates ? { x: 0, y: 0 } : property.pontoMapa,
      visitasPorCiclo: input.visitsByCycle ?? {},
      ...(input.semVisita !== undefined ? { semVisita: input.semVisita } : {}),
      ultimaVisita: input.latestVisit ?? null,
    };
  }
}
