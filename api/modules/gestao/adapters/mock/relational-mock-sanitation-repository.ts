import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { OperationalRecord } from "../../../../core/domain/operational-record";
import type { SanitationRepository } from "../../application/sanitation-repository";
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
  ): Promise<readonly OperationalRecord[]> {
    return this.operations.sanitationRows(municipalityId);
  }
  async createOccurrence(
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
    territory: Record<string, unknown>,
  ) {
    return this.operations.createSanitationOccurrence(
      values,
      municipalityId,
      actorId,
      territory,
    );
  }
  async updateStatus(
    municipalityId: string,
    occurrenceId: string,
    status: string,
    actorId: string,
    observation?: string,
  ) {
    return this.operations.updateSanitationStatus(
      occurrenceId,
      municipalityId,
      status,
      actorId,
      observation,
    );
  }
}
