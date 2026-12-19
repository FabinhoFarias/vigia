import type { IdempotentResult } from "../../../core/application/ports/idempotency";
import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { LaboratorySample } from "../domain/sample";
import type { LaboratorySampleRepository } from "./sample-repository";

export class LaboratoryOperationsUseCases {
  constructor(private readonly repository: LaboratorySampleRepository) {}

  createExternalSample(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
  ): Promise<IdempotentResult<OperationalRecord>> {
    return this.repository.createExternalSample(
      municipalityId,
      actorId,
      clientId,
      operationUuid,
      values,
    );
  }

  async samples(municipalityId: string): Promise<OperationalRecord[]> {
    return [...(await this.repository.list(municipalityId))];
  }

  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Promise<OperationalRecord | null> {
    return this.repository.receiveSample(
      municipalityId,
      sampleId,
      actorId,
      values,
    );
  }

  startSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
  ): Promise<OperationalRecord | null> {
    return this.repository.startAnalysis(municipalityId, sampleId, actorId);
  }

  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Promise<OperationalRecord | null> {
    return this.repository.completeAnalysis(
      municipalityId,
      sampleId,
      actorId,
      values,
    );
  }

  get(
    municipalityId: string,
    sampleId: string,
  ): Promise<LaboratorySample | null> {
    return this.repository.get(municipalityId, sampleId);
  }
}
