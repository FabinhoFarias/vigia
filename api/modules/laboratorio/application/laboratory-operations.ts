import type { LaboratorySample } from "../domain/sample";
import type { LaboratorySampleRepository } from "./sample-repository";
import type {
  CompleteSampleAnalysisInput,
  CreateExternalSampleInput,
  LaboratoryOperations,
  LaboratorySampleRecord,
  ReceiveSampleInput,
} from "./laboratory-contracts";

export class LaboratoryOperationsUseCases implements LaboratoryOperations {
  constructor(private readonly repository: LaboratorySampleRepository) {}

  createExternalSample(
    values: CreateExternalSampleInput,
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
  ) {
    return this.repository.createExternalSample(
      municipalityId,
      actorId,
      clientId,
      operationUuid,
      values,
    );
  }

  async samples(municipalityId: string): Promise<LaboratorySampleRecord[]> {
    return [...(await this.repository.list(municipalityId))];
  }

  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: ReceiveSampleInput,
  ) {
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
  ) {
    return this.repository.startAnalysis(municipalityId, sampleId, actorId);
  }

  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: CompleteSampleAnalysisInput,
  ) {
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
