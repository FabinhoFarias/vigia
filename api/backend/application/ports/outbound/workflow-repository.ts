import type { OperationalRecord } from "../../../domain/shared/operational-record";
import type { CycleRecord } from "../../../domain/planning/cycle";

/** Porta para operações de planejamento, saneamento, estoque e laboratório. */
export interface WorkflowRepository {
  findCycle(cycleId: string, municipalityId: string): CycleRecord | null;
  createCycle(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): Record<string, unknown>;
  updateCycle(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
  ): Record<string, unknown> | null;
  publishCycle(
    cycleId: string,
    municipalityId: string,
  ): Record<string, unknown> | null;
  addCycleAction(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): OperationalRecord;
  cycleActions(cycleId: string, municipalityId: string): OperationalRecord[];
  createExternalSample(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
  ): {
    outcome: "created" | "replayed" | "conflict";
    sample: OperationalRecord;
  };
  samples(municipalityId: string): OperationalRecord[];
  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Record<string, unknown> | null;
  startSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
  ): Record<string, unknown> | null;
  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Record<string, unknown> | null;
  recordStockMovement(
    product: Record<string, unknown>,
    input: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): OperationalRecord | null;
  stockMovements(municipalityId: string): OperationalRecord[];
  createSanitationOccurrence(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    territory: Record<string, unknown>,
  ): OperationalRecord;
  sanitationRows(municipalityId: string): OperationalRecord[];
  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: string,
    actorId: string,
    observation?: string,
  ): OperationalRecord | null;
}
