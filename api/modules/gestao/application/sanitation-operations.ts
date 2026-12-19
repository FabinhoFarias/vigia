import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { SanitationRepository } from "./sanitation-repository";

export class SanitationOperationsUseCases {
  constructor(private readonly repository: SanitationRepository) {}

  createSanitationOccurrence(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    territory: Record<string, unknown>,
  ): Promise<OperationalRecord> {
    return this.repository.createOccurrence(
      municipalityId,
      actorId,
      values,
      territory,
    );
  }

  async sanitationRows(municipalityId: string): Promise<OperationalRecord[]> {
    return [...(await this.repository.listOccurrences(municipalityId))];
  }

  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: string,
    actorId: string,
    observation?: string,
  ): Promise<OperationalRecord | null> {
    return this.repository.updateStatus(
      municipalityId,
      occurrenceId,
      status,
      actorId,
      observation,
    );
  }
}
