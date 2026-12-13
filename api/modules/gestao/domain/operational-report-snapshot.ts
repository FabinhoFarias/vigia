import type { Entity } from "../../../core/domain/entity";

/** Projeção territorial consumida somente pelos relatórios de gestão. */
export interface ReportProperty {
  id: string;
  municipalityId: string;
  secretariaId: string;
  unidadeId: string;
  number: string;
  street: string;
  neighborhood: string;
  sector: string;
  block: number;
  type:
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
  assignedAceId: string | null;
  latitude?: number;
  longitude?: number;
  pontoMapa?: { x: number; y: number };
  assignToAce(ace: {
    id: string;
    municipalityId: string;
    secretariaId?: string;
    unidadeId?: string;
  }): void;
  removeAceAssignment(): void;
  belongsToMunicipality(municipalityId: string): boolean;
  toRecord(): Omit<
    ReportProperty,
    | "assignToAce"
    | "removeAceAssignment"
    | "belongsToMunicipality"
    | "toRecord"
    | "equals"
  >;
  equals(other: Entity<string> | null | undefined): boolean;
}

export type OperationalVisitRecord = Record<string, unknown> & {
  id: string;
  imovelId: string;
  municipalityId: string;
  aceId: string;
  cicloId?: string;
};

export type OperationalReturnRecord = Record<string, unknown> & {
  id: string;
  imovelId: string;
  municipalityId: string;
  aceId: string;
  cicloId?: string;
};

export interface OperationalReportSnapshot {
  properties: ReportProperty[];
  visits: OperationalVisitRecord[];
  returns: OperationalReturnRecord[];
}
