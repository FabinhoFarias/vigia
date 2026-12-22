import crypto from "node:crypto";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { TaskRepository } from "../../application/task-repository";
import {
  TaskTransitionConflictError,
  type CreateTaskInput,
  type TaskRecord,
  type TaskStatus,
} from "../../domain/task";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };
type TaskResources = {
  cycleId: string;
  title: string;
  description: string;
  originType?: TaskRecord["originType"];
  originId?: string;
};

export class RelationalMockTaskRepository implements TaskRepository {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async list(municipalityId: string): Promise<TaskRecord[]> {
    return this.database.relational
      .findMany<Row>("tarefa", municipalityId)
      .map((row) => this.toRecord(row, municipalityId))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async create(
    municipalityId: string,
    actorId: string,
    input: CreateTaskInput,
  ): Promise<TaskRecord> {
    const now = new Date().toISOString();
    const cycle = this.database.relational.findById<Row>(
      "ciclo",
      input.cycleId,
      municipalityId,
    );
    if (!cycle) throw new Error("O ciclo não pertence a esta prefeitura.");
    const assigneeLinkId = this.userLinkId(municipalityId, input.assigneeId);
    if (!assigneeLinkId || !this.isFieldAgent(municipalityId, input.assigneeId))
      throw new Error("O ACE responsável não pertence a esta prefeitura.");
    const creatorLinkId = this.userLinkId(municipalityId, actorId);
    if (!creatorLinkId) throw new Error("Usuário responsável não encontrado.");
    const assignment = this.database.relational.findMany<Row>(
      "atribuicao",
      municipalityId,
      { responsavel_id: assigneeLinkId },
    )[0];
    if (!assignment)
      throw new Error(
        "O ACE selecionado não tem atribuição territorial ativa.",
      );

    const task = await this.database.relational.execute(() => {
      const created = this.database.relational.insert<Row>(
        "tarefa",
        municipalityId,
        {
          id: `tarefa-${crypto.randomUUID()}`,
          prefeitura_id: municipalityId,
          atribuicao_id: assignment.id,
          modalidade: input.originType ?? "ATIVIDADE_GERENCIAL",
          prazo: input.dueDate,
          recursos: {
            cycleId: input.cycleId,
            title: input.title,
            description: input.description,
            ...(input.originType ? { originType: input.originType } : {}),
            ...(input.originId ? { originId: input.originId } : {}),
          } satisfies TaskResources,
          prioridade: input.priority,
          estado: "OPEN",
        },
      );
      this.recordEvent(
        municipalityId,
        created.id,
        creatorLinkId,
        "CREATED",
        now,
      );
      return created;
    });
    return this.toRecord(task, municipalityId);
  }

  async transition(input: {
    municipalityId: string;
    taskId: string;
    actorId: string;
    status: TaskStatus;
    note?: string;
  }): Promise<TaskRecord | null> {
    const actorLinkId = this.userLinkId(input.municipalityId, input.actorId);
    if (!actorLinkId) return null;
    const existing = this.database.relational.findById<Row>(
      "tarefa",
      input.taskId,
      input.municipalityId,
    );
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated = await this.database.relational.execute(() => {
      const current = this.database.relational.findById<Row>(
        "tarefa",
        input.taskId,
        input.municipalityId,
      );
      if (
        !current ||
        (input.status === "AWAITING_APPROVAL" &&
          current.estado !== "OPEN" &&
          current.estado !== "IN_PROGRESS") ||
        ((input.status === "APPROVED" || input.status === "IN_PROGRESS") &&
          current.estado !== "AWAITING_APPROVAL")
      ) {
        throw new TaskTransitionConflictError();
      }
      const task = this.database.relational.update<Row>(
        "tarefa",
        input.taskId,
        input.municipalityId,
        { estado: input.status },
      );
      const eventType =
        input.status === "AWAITING_APPROVAL"
          ? "SUBMITTED_FOR_APPROVAL"
          : input.status === "APPROVED"
            ? "APPROVED"
            : "RETURNED_FOR_ADJUSTMENT";
      this.recordEvent(
        input.municipalityId,
        input.taskId,
        actorLinkId,
        eventType,
        now,
        input.note,
      );
      return task;
    });
    return this.toRecord(updated, input.municipalityId);
  }

  private recordEvent(
    municipalityId: string,
    taskId: string,
    actorLinkId: string,
    type: string,
    occurredAt: string,
    note?: string,
  ) {
    this.database.relational.insert<Row>("evento_tarefa", municipalityId, {
      id: `evento-tarefa-${crypto.randomUUID()}`,
      prefeitura_id: municipalityId,
      tarefa_id: taskId,
      autor_id: actorLinkId,
      tipo: type,
      ocorrido_em: occurredAt,
      motivo: note ?? null,
    });
  }

  private toRecord(row: Row, municipalityId: string): TaskRecord {
    const links = this.database.relational.findMany<Row>(
      "vinculo_usuario",
      municipalityId,
    );
    const userIdFor = (linkId: unknown) =>
      links.find((link) => link.id === linkId)?.usuario_id;
    const assignment = this.database.relational.findById<Row>(
      "atribuicao",
      String(row.atribuicao_id ?? ""),
      municipalityId,
    );
    const assignmentLink = assignment?.responsavel_id;
    const resources =
      row.recursos && typeof row.recursos === "object"
        ? (row.recursos as Partial<TaskResources>)
        : {};
    const events = this.database.relational
      .findMany<Row>("evento_tarefa", municipalityId, { tarefa_id: row.id })
      .sort((left, right) =>
        String(left.ocorrido_em).localeCompare(String(right.ocorrido_em)),
      );
    const eventOf = (type: string) =>
      events.find((event) => event.tipo === type);
    const created = eventOf("CREATED");
    const completed = [...events]
      .reverse()
      .find((event) => event.tipo === "SUBMITTED_FOR_APPROVAL");
    const approved = eventOf("APPROVED");
    const returned = [...events]
      .reverse()
      .find((event) => event.tipo === "RETURNED_FOR_ADJUSTMENT");
    const lastEvent = events.at(-1);
    return {
      id: row.id,
      municipalityId,
      cycleId: String(resources.cycleId ?? ""),
      title: String(resources.title ?? "Atividade"),
      description: String(resources.description ?? ""),
      assigneeId: String(userIdFor(assignmentLink) ?? ""),
      createdById: String(userIdFor(created?.autor_id) ?? ""),
      dueDate: String(row.prazo ?? ""),
      priority: row.prioridade as TaskRecord["priority"],
      originType:
        (resources.originType as TaskRecord["originType"]) ?? undefined,
      originId:
        typeof resources.originId === "string" ? resources.originId : undefined,
      status: row.estado as TaskStatus,
      completedAt:
        typeof completed?.ocorrido_em === "string"
          ? completed.ocorrido_em
          : undefined,
      approvedAt:
        typeof approved?.ocorrido_em === "string"
          ? approved.ocorrido_em
          : undefined,
      approvedById:
        typeof userIdFor(approved?.autor_id) === "string"
          ? String(userIdFor(approved?.autor_id))
          : undefined,
      reviewNote:
        typeof returned?.motivo === "string" ? returned.motivo : undefined,
      createdAt: String(created?.ocorrido_em ?? row.prazo ?? ""),
      updatedAt: String(lastEvent?.ocorrido_em ?? row.prazo ?? ""),
    };
  }

  private userLinkId(municipalityId: string, userId: string) {
    return this.database.relational
      .findMany<Row>("vinculo_usuario", municipalityId)
      .find((link) => link.usuario_id === userId)?.id;
  }

  private isFieldAgent(municipalityId: string, userId: string) {
    return this.database.api.usuarios.some(
      (user) =>
        user.id === userId &&
        user.municipalityId === municipalityId &&
        user.role === "AGENTE_CAMPO",
    );
  }
}
