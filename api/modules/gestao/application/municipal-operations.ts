import type {
  CycleActionRecord,
  CreateCycleActionInput,
  CreateCycleInput,
  UpdateCycleInput,
} from "./planning-contracts";
import type { CycleRecord } from "../domain/cycle";
import type {
  CreateSanitationOccurrenceInput,
  SanitationOccurrenceRecord,
  SanitationStatus,
  SanitationTerritoryRef,
} from "./sanitation-contracts";

/** Casos de uso expostos pelas rotas de planejamento. */
export interface PlanningOperations {
  createCycle(
    values: CreateCycleInput,
    municipalityId: string,
    actorId: string,
  ): Promise<CycleRecord>;
  updateCycle(
    cycleId: string,
    values: UpdateCycleInput,
    municipalityId: string,
  ): Promise<CycleRecord | null>;
  publishCycle(
    cycleId: string,
    municipalityId: string,
  ): Promise<CycleRecord | null>;
  addCycleAction(
    cycleId: string,
    values: CreateCycleActionInput,
    municipalityId: string,
    actorId: string,
  ): Promise<CycleActionRecord>;
  cycleActions(
    cycleId: string,
    municipalityId: string,
  ): Promise<CycleActionRecord[]>;
}

/** Casos de uso expostos pelas rotas de saneamento. */
export interface SanitationOperations {
  createSanitationOccurrence(
    values: CreateSanitationOccurrenceInput,
    municipalityId: string,
    actorId: string,
    territory: SanitationTerritoryRef,
  ): Promise<SanitationOccurrenceRecord>;
  sanitationRows(municipalityId: string): Promise<SanitationOccurrenceRecord[]>;
  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: SanitationStatus,
    actorId: string,
    observation?: string,
  ): Promise<SanitationOccurrenceRecord | null>;
}
