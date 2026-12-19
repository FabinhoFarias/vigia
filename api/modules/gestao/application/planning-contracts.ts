import type { CycleRecord } from "../domain/cycle";

export interface CreateCycleInput {
  nome: string;
  inicio: string;
  fim: string;
  modalidades?: string[];
  observacao?: string;
}

export type UpdateCycleInput = Partial<CreateCycleInput>;

export interface CreateCycleActionInput {
  titulo: string;
  descricao?: string;
  bairroId?: string;
  territorioId?: string;
  aceId?: string;
  tipo: string;
  dataInicio?: string;
  dataFim?: string;
}

export interface CycleActionRecord {
  id: string;
  municipalityId: string;
  cicloId: string;
  titulo: string;
  descricao?: string;
  bairroId?: string;
  territorioId?: string;
  aceId?: string;
  tipo: string;
  dataInicio?: string;
  dataFim?: string;
  criadoPor?: string;
  criadoEm?: string;
}

export type { CycleRecord };
