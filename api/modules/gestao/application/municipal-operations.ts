import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { IdempotentResult } from "../../../core/application/ports/idempotency";

/** Casos de uso expostos pelas rotas de planejamento. */
export interface PlanningOperations {
  createCycle(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): Promise<Record<string, unknown>>;
  updateCycle(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
  ): Promise<Record<string, unknown> | null>;
  publishCycle(
    cycleId: string,
    municipalityId: string,
  ): Promise<Record<string, unknown> | null>;
  addCycleAction(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): Promise<OperationalRecord>;
  cycleActions(
    cycleId: string,
    municipalityId: string,
  ): Promise<OperationalRecord[]>;
}

/** Casos de uso expostos pelas rotas do laboratório. */
export interface LaboratoryOperations {
  createExternalSample(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
  ): Promise<IdempotentResult<OperationalRecord>>;
  samples(municipalityId: string): Promise<OperationalRecord[]>;
  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null>;
  startSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
  ): Promise<Record<string, unknown> | null>;
  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null>;
}

/** Casos de uso expostos pelas rotas de estoque. */
export interface InventoryOperations {
  recordStockMovement(
    product: Record<string, unknown>,
    input: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): Promise<OperationalRecord | null>;
  stockMovements(municipalityId: string): Promise<OperationalRecord[]>;
}

/** Casos de uso expostos pelas rotas de saneamento. */
export interface SanitationOperations {
  createSanitationOccurrence(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    territory: Record<string, unknown>,
  ): Promise<OperationalRecord>;
  sanitationRows(municipalityId: string): Promise<OperationalRecord[]>;
  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: string,
    actorId: string,
    observation?: string,
  ): Promise<OperationalRecord | null>;
}
