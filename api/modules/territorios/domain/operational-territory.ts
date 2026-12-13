import { AggregateRoot } from "../../../core/domain/entity";
import { DomainError } from "../../../core/domain/domain-error";

export interface MunicipalityConfiguration {
  name: string;
  state: string;
  prefeitura: string;
  district: string;
}

export type RiskLevel = "Baixo" | "Médio" | "Alto" | "Crítico";

export interface NeighborhoodRecord {
  id: string;
  name: string;
  city: string;
  district: string;
  population: number;
  suspectedCases: number;
  forecastCases: number;
  ratePer100k: number;
  incidenceProbability: number;
  risk: RiskLevel;
  density: number;
  vectorFoci: number;
  apsVisits: number;
  apsCases: number;
  apsStatus: string;
  trigger: boolean;
}

/** Projeção tipada usada pelas fixtures e consultas do contexto geográfico. */
export type Neighborhood = NeighborhoodRecord;

export interface TerritoryRecord extends Record<string, unknown> {
  id: string;
  municipalityId: string;
  nome: string;
  zona?: string;
  secretariaId?: string;
  unidadeId?: string;
  population?: number;
  suspectedCases?: number;
  vectorFoci?: number;
  ratePer100k?: number;
  risk?: string;
  apsVisits?: number;
  apsCases?: number;
  trigger?: boolean;
}

/** Bairro com sinalização de atenção definida pela gestão territorial. */
export class NeighborhoodAggregate extends AggregateRoot<string> {
  readonly name: string;
  readonly city: string;
  private attentionRequired: boolean;

  private constructor(record: NeighborhoodRecord) {
    super(record.id);
    if (!record.name.trim() || !record.city.trim())
      throw new DomainError(
        "Bairro e município são obrigatórios.",
        "NEIGHBORHOOD_FIELDS_REQUIRED",
      );
    this.name = record.name;
    this.city = record.city;
    this.attentionRequired = record.trigger;
  }

  static rehydrate(record: NeighborhoodRecord): NeighborhoodAggregate {
    return new NeighborhoodAggregate(record);
  }

  setAttentionRequired(required: boolean): void {
    this.attentionRequired = required;
  }

  get requiresAttention(): boolean {
    return this.attentionRequired;
  }
}
