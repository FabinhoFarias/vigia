import type { SampleState } from "../domain/sample";
import type { IdempotentResult } from "../../../core/application/ports/idempotency";

export interface CreateExternalSampleInput {
  codigo: string;
  visitaId?: string;
  imovelId?: string;
  coletadaEm?: string;
  origemSistema?: string;
  observacao?: string;
  operationUuid?: string;
}

export interface ReceiveSampleInput {
  recebidaEm?: string;
  observacao?: string;
}

export interface CompleteSampleAnalysisInput {
  resultado: "POSITIVO" | "NEGATIVO" | "INCONCLUSIVO";
  observacao?: string;
}

export interface LaboratorySampleRecord {
  id: string;
  municipalityId: string;
  prefeitura_id?: string;
  imovelId: string;
  imovel_id?: string | null;
  imovel?: Record<string, unknown> | null;
  estado?: string;
  visitId?: string;
  visita_id?: string | null;
  unidadeId?: string;
  unidade_responsavel_id?: string | null;
  secretariaId?: string;
  secretaria_id?: string | null;
  origem_externa?: boolean;
  origemExterna?: boolean;
  origem_cliente_id?: string | null;
  coletor_nome?: string;
  coletor_id?: string;
  numero_amostra?: string;
  quantidadeTubitos?: number;
  deposito_origem?: string;
  recebida_em?: string | null;
  recebida_por?: string | null;
  analise_iniciada_em?: string | null;
  analista_id?: string;
  analisada_em?: string;
  analisadaEm?: string;
  observacaoResultado?: string;
  origemSistema?: string;
  origemClienteId?: string;
  coletadaEm?: string;
  coletadaPor?: string;
  collectedBy?: string;
  collectedAt?: string;
  tubeCount?: number;
  sourceDeposit?: string;
  receivedAt?: string | null;
  receivedBy?: string | null;
  analysisStartedAt?: string | null;
  status: SampleState | "ANALISADA" | "INCONCLUSIVA" | "CONCLUIDA" | "PENDENTE";
  resultado: string | Record<string, unknown> | null;
  codigo: string;
  resultadoDetalhe?: Record<string, unknown> | null;
  coletada_em?: string;
  recebidaEm?: string | null;
  recebidaPor?: string | null;
  analistaId?: string | null;
  observacao?: string;
}

export type LaboratoryMutationRecord = LaboratorySampleRecord;

export interface LaboratoryOperations {
  createExternalSample(
    values: CreateExternalSampleInput,
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
  ): Promise<IdempotentResult<LaboratorySampleRecord>>;
  samples(municipalityId: string): Promise<LaboratorySampleRecord[]>;
  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: ReceiveSampleInput,
  ): Promise<LaboratoryMutationRecord | null>;
  startSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
  ): Promise<LaboratoryMutationRecord | null>;
  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: CompleteSampleAnalysisInput,
  ): Promise<LaboratoryMutationRecord | null>;
}
