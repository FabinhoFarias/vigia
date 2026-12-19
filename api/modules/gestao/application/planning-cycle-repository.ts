import type { CycleRecord } from "../domain/cycle";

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
    values: Record<string, unknown>,
  ): Promise<CycleRecord>;
  updateCycle(
    municipalityId: string,
    cycleId: string,
    values: Record<string, unknown>,
  ): Promise<CycleRecord | null>;
  publishCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null>;
  addCycleAction(
    municipalityId: string,
    cycleId: string,
    actorId: string,
    values: Record<string, unknown>,
  ): Promise<
    import("../../../core/domain/operational-record").OperationalRecord
  >;
  listCycleActions(
    municipalityId: string,
    cycleId: string,
  ): Promise<
    readonly import("../../../core/domain/operational-record").OperationalRecord[]
  >;
}
