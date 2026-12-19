import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { IdempotentResult } from "../../../../core/application/ports/idempotency";
import type { OperationalRecord } from "../../../../core/domain/operational-record";
import type { LaboratorySample, SampleState } from "../../domain/sample";
import type { LaboratorySampleRepository } from "../../application/sample-repository";
import { RelationalMockLaboratorySampleRepository } from "./relational-laboratory-sample-repository";
import { RelationalOperationalWorkflowStore } from "../../../../database/mock/relational-operational-workflow-store";

export class RelationalMockSampleOperationsRepository
  implements LaboratorySampleRepository
{
  private readonly samples: RelationalMockLaboratorySampleRepository;
  private readonly operations: RelationalOperationalWorkflowStore;
  constructor(database: InMemoryMockDatabase) {
    this.samples = new RelationalMockLaboratorySampleRepository(database);
    this.operations = new RelationalOperationalWorkflowStore(database);
  }
  async list(municipalityId: string): Promise<readonly OperationalRecord[]> {
    return this.operations.samples(municipalityId);
  }
  get(
    municipalityId: string,
    sampleId: string,
  ): Promise<LaboratorySample | null> {
    return this.samples.get(municipalityId, sampleId);
  }
  save(
    sample: LaboratorySample,
    operationUuid: string,
    actorLinkId: string,
  ): Promise<void> {
    return this.samples.save(sample, operationUuid, actorLinkId);
  }
  changeState(
    municipalityId: string,
    sampleId: string,
    state: SampleState,
    actorId: string,
  ): Promise<LaboratorySample | null> {
    return this.samples.changeState(municipalityId, sampleId, state, actorId);
  }
  async createExternalSample(
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
    values: Record<string, unknown>,
  ): Promise<IdempotentResult<OperationalRecord>> {
    const result = await this.operations.createExternalSample(
      values,
      municipalityId,
      actorId,
      clientId,
      operationUuid,
    );
    return { outcome: result.outcome, record: result.sample };
  }
  async receiveSample(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    return this.operations.receiveSample(
      sampleId,
      municipalityId,
      actorId,
      values,
    );
  }
  async startAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
  ) {
    return this.operations.startSampleAnalysis(
      sampleId,
      municipalityId,
      actorId,
    );
  }
  async completeAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    return this.operations.completeSampleAnalysis(
      sampleId,
      municipalityId,
      actorId,
      values,
    );
  }
}
