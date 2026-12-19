import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { SanitationRepository } from "../../application/sanitation-repository";
import type {
  CreateSanitationOccurrenceInput,
  SanitationOccurrenceRecord,
  SanitationStatus,
  SanitationTerritoryRef,
} from "../../application/sanitation-contracts";
import { RelationalOperationalWorkflowStore } from "../../../../database/mock/relational-operational-workflow-store";

export class RelationalMockSanitationRepository
  implements SanitationRepository
{
  private readonly operations: RelationalOperationalWorkflowStore;
  constructor(database: InMemoryMockDatabase) {
    this.operations = new RelationalOperationalWorkflowStore(database);
  }
  async listOccurrences(
    municipalityId: string,
  ): Promise<readonly SanitationOccurrenceRecord[]> {
    return this.operations.sanitationRows(
      municipalityId,
    ) as unknown as SanitationOccurrenceRecord[];
  }
  async createOccurrence(
    municipalityId: string,
    actorId: string,
    values: CreateSanitationOccurrenceInput,
    territory: SanitationTerritoryRef,
  ) {
    return this.operations.createSanitationOccurrence(
      { ...values, bairro: territory.nome },
      municipalityId,
      actorId,
      { ...territory },
    ) as unknown as SanitationOccurrenceRecord;
  }
  async updateStatus(
    municipalityId: string,
    occurrenceId: string,
    status: SanitationStatus,
    actorId: string,
    observation?: string,
  ) {
    return this.operations.updateSanitationStatus(
      occurrenceId,
      municipalityId,
      status,
      actorId,
      observation,
    ) as unknown as SanitationOccurrenceRecord | null;
  }
}
