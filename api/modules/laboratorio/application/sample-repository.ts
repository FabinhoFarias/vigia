import type { LaboratorySample, SampleState } from "../domain/sample";
import type { IdempotentResult } from "../../../core/application/ports/idempotency";
import type {
  CompleteSampleAnalysisInput,
  CreateExternalSampleInput,
  LaboratoryMutationRecord,
  LaboratorySampleRecord,
  ReceiveSampleInput,
} from "./laboratory-contracts";

export interface LaboratorySampleRepository {
  list(municipalityId: string): Promise<readonly LaboratorySampleRecord[]>;
  save(
    sample: LaboratorySample,
    operationUuid: string,
    actorLinkId: string,
  ): Promise<void>;
  get(
    municipalityId: string,
    sampleId: string,
  ): Promise<LaboratorySample | null>;
  changeState(
    municipalityId: string,
    sampleId: string,
    state: SampleState,
    actorId: string,
  ): Promise<LaboratorySample | null>;
  createExternalSample(
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
    values: CreateExternalSampleInput,
  ): Promise<IdempotentResult<LaboratorySampleRecord>>;
  receiveSample(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: ReceiveSampleInput,
  ): Promise<LaboratoryMutationRecord | null>;
  startAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
  ): Promise<LaboratoryMutationRecord | null>;
  completeAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: CompleteSampleAnalysisInput,
  ): Promise<LaboratoryMutationRecord | null>;
}
