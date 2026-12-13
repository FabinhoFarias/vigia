import type { OperationalRecord } from "../../../domain/shared/operational-record";
import type { WorkflowRepository } from "../outbound/workflow-repository";

/** Operações da aplicação chamadas pelos controllers municipais. */
export interface MunicipalCatalogOperations<
  TUser,
  TTerritory,
  TCycle extends { id: string; municipalityId: string; inicio: string },
  TSample,
  TStock,
  TOrganization,
  TLocationEvent,
  TMapBounds,
> {
  users(): readonly TUser[];
  territories(): readonly TTerritory[];
  cycles(): readonly TCycle[];
  samples(): readonly TSample[];
  stock(): readonly TStock[];
  organizations(): readonly TOrganization[];
  locationEvents(): readonly TLocationEvent[];
  mapBounds(municipalityId: string): TMapBounds | null;
  secretaryForUnit(unitId: string): string | undefined;
  unitScopeForTerritory(
    municipalityId: string,
    zone: string | undefined,
  ): string | null;
  ensureCyclesForYear(municipalityId: string, year: number): TCycle[];
}

/** Casos de uso de execução e consulta dos ACEs. */
export interface AceOperations {
  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ): {
    outcome: "created" | "replayed" | "conflict";
    record: OperationalRecord;
  };
  visit(id: string, municipalityId: string): OperationalRecord | null;
  visitsByProperty(
    propertyId: string,
    municipalityId: string,
  ): OperationalRecord[];
  visitsByAce(aceId: string, municipalityId: string): OperationalRecord[];
  visits(filters: {
    aceId?: string;
    propertyId?: string;
    municipalityId: string;
  }): OperationalRecord[];
  latestVisit(
    propertyId: string,
    municipalityId: string,
  ): OperationalRecord | null;
  createOccurrence(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): OperationalRecord | null;
  occurrences(
    visitId: string | undefined,
    municipalityId: string,
  ): OperationalRecord[];
  createAttachment(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): OperationalRecord | null;
  attachments(visitId: string, municipalityId: string): OperationalRecord[];
  createReturn(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
  ): OperationalRecord;
  returns(filters: {
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
    municipalityId: string;
  }): OperationalRecord[];
  upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ): OperationalRecord | Promise<OperationalRecord>;
  assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): OperationalRecord[];
  synchronize(
    operationUuid: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): {
    outcome: "created" | "replayed" | "conflict";
    record: OperationalRecord;
  };
  synchronization(
    operationUuid: string,
    municipalityId: string,
  ): OperationalRecord | null;
  synchronizations(municipalityId: string): OperationalRecord[];
}

/** Casos de uso de planejamento, estoque e saneamento. */
export interface WorkflowOperations {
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
  ): ReturnType<WorkflowRepository["createExternalSample"]>;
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

/** Portas menores para substituir cada módulo sem trocar os outros workflows. */
export type PlanningOperations = Pick<
  WorkflowOperations,
  | "createCycle"
  | "updateCycle"
  | "publishCycle"
  | "addCycleAction"
  | "cycleActions"
>;

export type LaboratoryOperations = Pick<
  WorkflowOperations,
  | "createExternalSample"
  | "samples"
  | "receiveSample"
  | "startSampleAnalysis"
  | "completeSampleAnalysis"
>;

export type InventoryOperations = Pick<
  WorkflowOperations,
  "recordStockMovement" | "stockMovements"
>;

export type SanitationOperations = Pick<
  WorkflowOperations,
  "createSanitationOccurrence" | "sanitationRows" | "updateSanitationStatus"
>;
