import { AggregateRoot } from "../../../core/domain/entity";
import { DomainError } from "../../../core/domain/domain-error";

export type PropertyType =
  | "RESIDENCIAL"
  | "PREDIO"
  | "COMERCIAL"
  | "TERRENO"
  | "ESCOLA"
  | "UBS"
  | "IGREJA"
  | "INDUSTRIAL"
  | "PONTO_ESTRATEGICO"
  | "OUTRO";

/** Normaliza a referência pública numérica para a chave canônica do imóvel. */
export function normalizePropertyReference(rawId: string): string {
  const value = rawId.trim();
  if (/^\d+$/.test(value)) return `property-${value}`;
  const propertyId = value.match(/^property-(\d+)$/);
  return propertyId ? `property-${propertyId[1]}` : value;
}

export interface PropertyRecord {
  id: string;
  municipalityId: string;
  secretariaId: string | null;
  unidadeId: string | null;
  number: string;
  street: string;
  neighborhood: string;
  sector: string | null;
  block: number;
  type: PropertyType;
  assignedAceId: string | null;
  latitude?: number;
  longitude?: number;
  pontoMapa?: { x: number; y: number };
}

export interface AceAssignmentTarget {
  id: string;
  municipalityId: string;
  secretariaId?: string;
  unidadeId?: string;
}

/** Imóvel cadastral; visitas e atribuições são outros agregados. */
export class Property extends AggregateRoot<string> implements PropertyRecord {
  readonly id: string;
  readonly municipalityId: string;
  readonly secretariaId: string | null;
  readonly unidadeId: string | null;
  readonly number: string;
  readonly street: string;
  readonly neighborhood: string;
  readonly sector: string | null;
  readonly block: number;
  readonly type: PropertyType;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly pontoMapa?: { x: number; y: number };
  assignedAceId: string | null;

  private constructor(record: PropertyRecord) {
    super(record.id);
    if (!record.municipalityId.trim())
      throw new DomainError(
        "O imóvel precisa pertencer a uma prefeitura.",
        "PROPERTY_MUNICIPALITY_REQUIRED",
      );
    if (!Number.isInteger(record.block) || record.block < 1)
      throw new DomainError(
        "O quarteirão deve ser um inteiro positivo.",
        "PROPERTY_BLOCK_INVALID",
      );
    if (!record.number.trim() || !record.street.trim())
      throw new DomainError(
        "Número e logradouro são obrigatórios.",
        "PROPERTY_ADDRESS_REQUIRED",
      );

    this.id = record.id;
    this.municipalityId = record.municipalityId;
    this.secretariaId = record.secretariaId;
    this.unidadeId = record.unidadeId;
    this.number = record.number;
    this.street = record.street;
    this.neighborhood = record.neighborhood;
    this.sector = record.sector;
    this.block = record.block;
    this.type = record.type;
    this.assignedAceId = record.assignedAceId;
    this.latitude = record.latitude;
    this.longitude = record.longitude;
    this.pontoMapa = record.pontoMapa;
  }

  static rehydrate(record: PropertyRecord): Property {
    return new Property(record);
  }

  assignToAce(ace: AceAssignmentTarget): void {
    if (!ace.id.trim())
      throw new DomainError(
        "O ACE precisa ter um identificador.",
        "ACE_ID_REQUIRED",
      );
    if (ace.municipalityId !== this.municipalityId)
      throw new DomainError(
        "O ACE e o imóvel devem pertencer à mesma prefeitura.",
        "CROSS_MUNICIPALITY_ASSIGNMENT",
      );
    if (
      ace.secretariaId &&
      (!this.secretariaId || ace.secretariaId !== this.secretariaId)
    )
      throw new DomainError(
        "O ACE não pertence à secretaria responsável pelo imóvel.",
        "CROSS_SECRETARIAT_ASSIGNMENT",
      );
    if (ace.unidadeId && (!this.unidadeId || ace.unidadeId !== this.unidadeId))
      throw new DomainError(
        "O ACE não pertence à unidade responsável pelo imóvel.",
        "CROSS_UNIT_ASSIGNMENT",
      );
    this.assignedAceId = ace.id;
  }

  removeAceAssignment(): void {
    this.assignedAceId = null;
  }

  belongsToMunicipality(municipalityId: string): boolean {
    return this.municipalityId === municipalityId;
  }

  toRecord(): PropertyRecord {
    return {
      id: this.id,
      municipalityId: this.municipalityId,
      secretariaId: this.secretariaId,
      unidadeId: this.unidadeId,
      number: this.number,
      street: this.street,
      neighborhood: this.neighborhood,
      sector: this.sector,
      block: this.block,
      type: this.type,
      assignedAceId: this.assignedAceId,
      ...(this.latitude === undefined ? {} : { latitude: this.latitude }),
      ...(this.longitude === undefined ? {} : { longitude: this.longitude }),
      ...(this.pontoMapa === undefined ? {} : { pontoMapa: this.pontoMapa }),
    };
  }
}
