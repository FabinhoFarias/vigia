import type {
  CreateSanitationOccurrenceInput,
  SanitationOccurrenceRecord,
  SanitationStatus,
  SanitationTerritoryRef,
} from "./sanitation-contracts";

export interface SanitationRepository {
  listOccurrences(
    municipalityId: string,
  ): Promise<readonly SanitationOccurrenceRecord[]>;
  createOccurrence(
    municipalityId: string,
    actorId: string,
    values: CreateSanitationOccurrenceInput,
    territory: SanitationTerritoryRef,
  ): Promise<SanitationOccurrenceRecord>;
  updateStatus(
    municipalityId: string,
    occurrenceId: string,
    status: SanitationStatus,
    actorId: string,
    observation?: string,
  ): Promise<SanitationOccurrenceRecord | null>;
}
