/** Projeção comum de imóvel usada pelas leituras operacionais. */
export interface PropertyProjection {
  id: string;
  municipalityId: string;
  secretariaId: string | null;
  unidadeId: string | null;
  number: string;
  street: string;
  neighborhood: string;
  sector: string | null;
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
  toRecord(): PropertyProjectionRecord;
  equals(other: unknown): boolean;
}

export interface PropertyProjectionRecord {
  id: string;
  municipalityId: string;
  secretariaId: string | null;
  unidadeId: string | null;
  number: string;
  street: string;
  neighborhood: string;
  sector: string | null;
  block: number;
  type: PropertyProjection["type"];
  assignedAceId: string | null;
  latitude?: number;
  longitude?: number;
  pontoMapa?: { x: number; y: number };
}
