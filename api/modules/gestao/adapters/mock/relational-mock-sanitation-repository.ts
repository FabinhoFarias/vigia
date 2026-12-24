import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { SanitationRepository } from "../../application/sanitation-repository";
import type {
  CreateSanitationOccurrenceInput,
  SanitationOccurrenceRecord,
  SanitationStatus,
  SanitationTerritoryRef,
} from "../../application/sanitation-contracts";
import { RelationalOperationalWorkflowStore } from "../../../../database/mock/relational-operational-workflow-store";
import {
  PersistenceConstraintError,
  requireMunicipalityScope,
} from "../../../../database/mock/relational-memory-database";

function requireOccurrenceId(occurrenceId: string) {
  if (typeof occurrenceId !== "string" || !occurrenceId.trim())
    throw new PersistenceConstraintError(
      "O identificador da ocorrência é obrigatório.",
      "PERSISTENCE_CHECK_CONFLICT",
      400,
    );
  return occurrenceId;
}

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
      requireMunicipalityScope(municipalityId),
    ) as unknown as SanitationOccurrenceRecord[];
  }
  async createOccurrence(
    municipalityId: string,
    actorId: string,
    values: CreateSanitationOccurrenceInput,
    territory: SanitationTerritoryRef,
  ) {
    requireMunicipalityScope(municipalityId);
    if (typeof actorId !== "string" || !actorId.trim())
      throw new PersistenceConstraintError(
        "O autor da ocorrência é obrigatório.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    if (!territory?.id?.trim())
      throw new PersistenceConstraintError(
        "O território da ocorrência é obrigatório.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    if (territory.municipalityId !== municipalityId)
      throw new PersistenceConstraintError(
        "O território não pertence à prefeitura da ocorrência.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    if (values.territorioId && values.territorioId !== territory.id)
      throw new PersistenceConstraintError(
        "O território informado diverge do território resolvido.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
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
    requireMunicipalityScope(municipalityId);
    requireOccurrenceId(occurrenceId);
    if (typeof actorId !== "string" || !actorId.trim())
      throw new PersistenceConstraintError(
        "O autor da atualização é obrigatório.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    return this.operations.updateSanitationStatus(
      occurrenceId,
      municipalityId,
      status,
      actorId,
      observation,
    ) as unknown as SanitationOccurrenceRecord | null;
  }
}
