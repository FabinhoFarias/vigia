import type { OperationalRecord } from "../../../core/domain/operational-record";

export interface SanitationRepository {
  listOccurrences(
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]>;
  createOccurrence(
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
    territory: Record<string, unknown>,
  ): Promise<OperationalRecord>;
  updateStatus(
    municipalityId: string,
    occurrenceId: string,
    status: string,
    actorId: string,
    observation?: string,
  ): Promise<OperationalRecord | null>;
}
