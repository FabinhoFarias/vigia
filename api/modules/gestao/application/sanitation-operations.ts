import type { SanitationRepository } from "./sanitation-repository";
import type {
  CreateSanitationOccurrenceInput,
  SanitationOccurrenceRecord,
  SanitationStatus,
  SanitationTerritoryRef,
} from "./sanitation-contracts";

export class SanitationOperationsUseCases {
  constructor(private readonly repository: SanitationRepository) {}

  createSanitationOccurrence(
    values: CreateSanitationOccurrenceInput,
    municipalityId: string,
    actorId: string,
    territory: SanitationTerritoryRef,
  ): Promise<SanitationOccurrenceRecord> {
    return this.repository.createOccurrence(
      municipalityId,
      actorId,
      values,
      territory,
    );
  }

  async sanitationRows(
    municipalityId: string,
  ): Promise<SanitationOccurrenceRecord[]> {
    return [...(await this.repository.listOccurrences(municipalityId))];
  }

  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: SanitationStatus,
    actorId: string,
    observation?: string,
  ): Promise<SanitationOccurrenceRecord | null> {
    return this.repository.updateStatus(
      municipalityId,
      occurrenceId,
      status,
      actorId,
      observation,
    );
  }
}
