import type { CycleRecord } from "../domain/cycle";
import type {
  CreateCycleActionInput,
  CreateCycleInput,
  CycleActionRecord,
  UpdateCycleInput,
} from "./planning-contracts";

export interface PlanningCycleRepository {
  listCycles(municipalityId: string): Promise<readonly CycleRecord[]>;
  ensureCyclesForYear(
    municipalityId: string,
    year: number,
  ): Promise<readonly CycleRecord[]>;
  findCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null>;
  createCycle(
    municipalityId: string,
    actorId: string,
    values: CreateCycleInput,
  ): Promise<CycleRecord>;
  updateCycle(
    municipalityId: string,
    cycleId: string,
    values: UpdateCycleInput,
  ): Promise<CycleRecord | null>;
  publishCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null>;
  addCycleAction(
    municipalityId: string,
    cycleId: string,
    actorId: string,
    values: CreateCycleActionInput,
  ): Promise<CycleActionRecord>;
  listCycleActions(
    municipalityId: string,
    cycleId: string,
  ): Promise<readonly CycleActionRecord[]>;
}
