export type SanitationStatus = "ABERTO" | "EM_TRATATIVA" | "RESOLVIDO";

export interface CreateSanitationOccurrenceInput {
  tipo: string;
  endereco: string;
  territorioId: string;
  responsavel: string;
  prazo: string;
  observacoes?: string;
  risco?: "BAIXO" | "MEDIO" | "ALTO";
}

export interface SanitationTerritoryRef {
  id: string;
  municipalityId: string;
  nome: string;
  secretariaId?: string;
  unidadeId?: string;
  zona?: string;
}

export interface SanitationOccurrenceRecord {
  id: string;
  municipalityId: string;
  tipo: string;
  endereco: string;
  bairro: string;
  responsavel: string;
  prazo: string;
  status: SanitationStatus;
  observacoes?: string;
  agravos?: string[];
  territorioId?: string;
  risco?: "BAIXO" | "MEDIO" | "ALTO";
  historico?: Array<{
    status: SanitationStatus;
    em: string;
    por?: string;
    observacao?: string;
  }>;
  createdAt?: string;
  updatedAt?: string;
  secretariaId?: string;
  unidadeId?: string;
}
