import { DomainError } from "../../../core/domain/domain-error";
import { Cycle, type CycleRecord } from "../domain/cycle";
import type { PlanningCycleRepository } from "./planning-cycle-repository";
import type {
  CreateCycleActionInput,
  CreateCycleInput,
  CycleActionRecord,
  UpdateCycleInput,
} from "./planning-contracts";

export class PlanningCycleUseCases {
  constructor(private readonly repository: PlanningCycleRepository) {}

  createCycle(
    values: CreateCycleInput,
    municipalityId: string,
    actorId: string,
  ): Promise<CycleRecord> {
    Cycle.rehydrate({
      id: "rascunho",
      municipalityId,
      nome: String(values.nome ?? ""),
      inicio: String(values.inicio ?? ""),
      fim: String(values.fim ?? ""),
      status: "PLANEJADO",
      atividades: Array.isArray(values.modalidades)
        ? values.modalidades.map(String)
        : [],
    });
    return this.repository.createCycle(municipalityId, actorId, values);
  }

  async updateCycle(
    cycleId: string,
    values: UpdateCycleInput,
    municipalityId: string,
  ): Promise<CycleRecord | null> {
    const stored = await this.repository.findCycle(municipalityId, cycleId);
    if (!stored) return null;
    try {
      const cycle = Cycle.rehydrate(
        normalizeCycleRecord(stored, municipalityId),
      );
      cycle.update({
        ...(typeof values.nome === "string" ? { nome: values.nome } : {}),
        ...(typeof values.inicio === "string" ? { inicio: values.inicio } : {}),
        ...(typeof values.fim === "string" ? { fim: values.fim } : {}),
        ...(Array.isArray(values.modalidades)
          ? { atividades: values.modalidades.map(String) }
          : {}),
      });
      return this.repository.updateCycle(municipalityId, cycleId, {
        ...values,
        ...cycle.toRecord(),
        modalidades: cycle.atividades,
      });
    } catch (error) {
      if (error instanceof DomainError) return null;
      throw error;
    }
  }

  async publishCycle(
    cycleId: string,
    municipalityId: string,
  ): Promise<CycleRecord | null> {
    const stored = await this.repository.findCycle(municipalityId, cycleId);
    if (!stored) return null;
    try {
      Cycle.rehydrate(normalizeCycleRecord(stored, municipalityId)).publish();
      return this.repository.publishCycle(municipalityId, cycleId);
    } catch (error) {
      if (error instanceof DomainError) return null;
      throw error;
    }
  }

  addCycleAction(
    cycleId: string,
    values: CreateCycleActionInput,
    municipalityId: string,
    actorId: string,
  ): Promise<CycleActionRecord> {
    return this.repository.addCycleAction(
      municipalityId,
      cycleId,
      actorId,
      values,
    );
  }

  async cycleActions(
    cycleId: string,
    municipalityId: string,
  ): Promise<CycleActionRecord[]> {
    return [
      ...(await this.repository.listCycleActions(municipalityId, cycleId)),
    ];
  }
}

function normalizeCycleRecord(
  record: CycleRecord,
  municipalityId: string,
): CycleRecord {
  const activities = Array.isArray(record.atividades)
    ? record.atividades.map(String)
    : Array.isArray(record.modalidades)
      ? record.modalidades.map(String)
      : [];
  return {
    ...record,
    id: String(record.id),
    municipalityId,
    nome: String(record.nome ?? ""),
    inicio: String(record.inicio ?? ""),
    fim: String(record.fim ?? ""),
    status:
      record.status === "ATIVO" || record.status === "ENCERRADO"
        ? record.status
        : "PLANEJADO",
    atividades: activities,
  };
}
