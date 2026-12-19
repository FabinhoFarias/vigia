import type { IdempotentResult } from "../../../core/application/ports/idempotency";

export type NumericVisitInput = number | string;

export interface CreateVisitInput {
  imovelId: string;
  cicloId: string;
  municipalityId?: string;
  aceId?: string;
  operationUuid?: string;
  registradoPorId?: string;
  origemRegistro?: "PAPEL" | "DIGITAL";
  atividade?: "LI" | "LI_T" | "PE" | "T" | "DF" | "PVE";
  dataAtividade?: string;
  /** Campo interno preenchido pelo caso de uso, nunca aceito diretamente pela rota. */
  datasTentativas?: string[];
  dataAtividadeBr?: string;
  horaEntrada?: string;
  acesso?: "REALIZADO" | "RECUSA" | "FECHADO";
  tipoVisita?: "N" | "R";
  supervisor?: string;
  quarteirao?: NumericVisitInput;
  sequenciaQuarteirao?: NumericVisitInput;
  lado?: string;
  logradouro?: string;
  numero?: string;
  sequenciaNumero?: NumericVisitInput;
  complemento?: string;
  deposito_A1?: NumericVisitInput;
  deposito_A2?: NumericVisitInput;
  deposito_B?: NumericVisitInput;
  deposito_C?: NumericVisitInput;
  deposito_D1?: NumericVisitInput;
  deposito_D2?: NumericVisitInput;
  deposito_E?: NumericVisitInput;
  imovelInspecionado?: "S" | "N";
  imovelDesocupado?: "S" | "N";
  amostraInicial?: NumericVisitInput;
  amostraFinal?: NumericVisitInput;
  quantidadeTubitos?: NumericVisitInput;
  depositosEliminados?: NumericVisitInput;
  imovelTratado?: "S" | "N";
  larvicida1Tipo?: string;
  larvicida1Quantidade?: NumericVisitInput;
  larvicida1Depositos?: NumericVisitInput;
  larvicida2Tipo?: string;
  larvicida2Quantidade?: NumericVisitInput;
  larvicida2Depositos?: NumericVisitInput;
  perifocalTipo?: string;
  perifocalCargas?: NumericVisitInput;
  observacoes?: string;
  versaoFormulario?: string;
  formulario?: Record<string, unknown>;
}

export interface FieldVisitRecord {
  id: string;
  municipalityId?: string;
  prefeitura_id?: string;
  imovelId?: string;
  imovel_id?: string;
  aceId?: string;
  usuarioId?: string;
  autor_id?: string;
  cicloId?: string;
  ciclo_id?: string;
  visitId?: string;
  visita_id?: string;
  quarteirao?: string | number;
  larvicida1Tipo?: string;
  larvicida1Quantidade?: number | string;
  larvicida2Tipo?: string;
  larvicida2Quantidade?: number | string;
  acesso?: "REALIZADO" | "RECUSA" | "FECHADO";
  dataAtividade?: string;
  visitadoEm?: string;
  situacao?: "TRABALHADO" | "FECHADA" | "RECUSADA" | "DESOCUPADO";
  createdAt?: string;
  formulario?: Record<string, unknown>;
  operationUuid?: string;
  statusConteudo?: string;
  status?: "PENDENTE" | "SINCRONIZADO" | "REJEITADO" | "CONFLITO";
  origemRegistro?: string;
  operacaoSync?: {
    operationUuid?: string;
    status?: string;
    recebidaEm?: string | null;
  };
}

export interface NormalizedFieldVisitRecord extends FieldVisitRecord {
  operacaoSync: {
    operationUuid: string;
    status: string;
    recebidaEm: string | null;
  };
}

export interface CreateVisitOccurrenceInput {
  tipo: string;
  municipalityId?: string;
  visitId?: string;
  descricao?: string;
  categoria?: string;
  local?: string;
  risco?: "BAIXO" | "MEDIO" | "ALTO";
}

export interface VisitOccurrenceRecord {
  id: string;
  visitId?: string;
  municipalityId?: string;
  tipo?: string;
  descricao?: string;
  categoria?: string;
  local?: string;
  risco?: "BAIXO" | "MEDIO" | "ALTO";
  createdAt?: string;
  prefeitura_id?: string;
  visita_id?: string;
  criado_em?: string;
}

export interface CreateVisitAttachmentInput {
  nome: string;
  municipalityId?: string;
  visitId?: string;
  tipoMime: "image/jpeg" | "image/png" | "image/webp";
  tamanhoBytes: number;
  descricao?: string;
  userId?: string;
  uploadedAt?: string;
  checksum?: string;
  storageKey?: string;
  storageUrl?: string;
}

export interface VisitAttachmentRecord {
  id: string;
  visitId?: string;
  municipalityId?: string;
  nome?: string;
  tipoMime?: string;
  tamanhoBytes?: number;
  descricao?: string;
  createdAt?: string;
  status?: string;
  storageKey?: string;
  storageUrl?: string;
  object_key?: string;
  autor_id?: string;
  checksumSha256?: string;
  storage?: {
    mode: string;
    objectKey?: string;
    url?: string;
    contentStored: boolean;
  };
  prefeitura_id?: string;
  visita_id?: string;
  criado_em?: string;
}

export interface CreateReturnInput {
  imovelId: string;
  cicloId: string;
  municipalityId?: string;
  aceId?: string;
  motivo: "RECUSA" | "FECHADO" | "RETORNO" | "OUTRO";
  observacao?: string;
  dataPrevista?: string;
  visitaId?: string;
}

export interface ReturnRecord {
  id: string;
  municipalityId?: string;
  imovelId?: string;
  cicloId?: string;
  aceId?: string;
  motivo: "RECUSA" | "FECHADO" | "RETORNO" | "OUTRO";
  observacao?: string;
  dataPrevista?: string;
  visitaId?: string;
  createdAt?: string;
  visita_id?: string;
  autor_id?: string;
}

export interface UpsertAssignmentInput {
  quarteiraoId: string;
  aceId: string | null;
  cicloId: string;
}

export interface AssignmentRecord {
  id: string;
  municipalityId?: string;
  quarteiraoId?: string;
  aceId?: string | null;
  cicloId?: string;
  planejamento_id?: string;
  responsavel_id?: string | null;
  updatedAt?: string;
}

export interface SynchronizeOperationInput {
  userId?: string;
  secretariaIds?: string[];
  unidadeIds?: string[];
  operationUuid?: string;
  tipo?: string;
  entidade?: string;
  registroId?: string;
  cicloId?: string;
  cycleId?: string;
  payload?: Record<string, unknown>;
  status?: "PENDENTE" | "ENVIANDO" | "SINCRONIZADO" | "CONFLITO" | "REJEITADO";
  operation_uuid?: string;
  registro_id?: string;
  estado?: string;
  autor_id?: string;
}

export interface SyncOperationRecord {
  id: string;
  municipalityId: string;
  operationUuid?: string;
  tipo?: string;
  entidade?: string;
  registroId?: string;
  cicloId?: string;
  cycleId?: string;
  payload?: Record<string, unknown>;
  status?: "PENDENTE" | "ENVIANDO" | "SINCRONIZADO" | "CONFLITO" | "REJEITADO";
  userId?: string;
  secretariaIds?: string[];
  unidadeIds?: string[];
  operation_uuid?: string;
  registro_id?: string;
  visita_id?: string;
  prefeitura_id?: string;
  autor_id?: string;
  estado?: string;
  synchronizedAt?: string;
}

export type CreateVisitResult = IdempotentResult<FieldVisitRecord>;

/** Compatibilidade temporária para consumidores com a nomenclatura anterior. */
export type CreateVisitReturnInput = CreateReturnInput;
export type FieldVisitReturnRecord = ReturnRecord;
export type AceAssignmentRecord = AssignmentRecord;
export type SynchronizationInput = SynchronizeOperationInput;
export type SynchronizationRecord = SyncOperationRecord;
