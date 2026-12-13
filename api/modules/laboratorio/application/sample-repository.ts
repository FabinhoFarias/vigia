import type { LaboratorySample, SampleState } from "../domain/sample";

export interface LaboratorySampleRepository {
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
}
