import type { LaboratorySample, SampleState } from "../domain/sample";
import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { IdempotentResult } from "../../../core/application/ports/idempotency";

export interface LaboratorySampleRepository {
  list(municipalityId: string): Promise<readonly OperationalRecord[]>;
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
    values: Record<string, unknown>,
  ): Promise<IdempotentResult<OperationalRecord>>;
  receiveSample(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Promise<OperationalRecord | null>;
  startAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
  ): Promise<OperationalRecord | null>;
  completeAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Promise<OperationalRecord | null>;
}
