import { randomUUID } from "node:crypto";
import type { TaskRepository } from "../../modules/gestao/application/task-repository";
import {
  isTaskStatus,
  TaskTransitionConflictError,
  type CreateTaskInput,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
} from "../../modules/gestao/domain/task";
import { PrismaPersistenceError } from "../prisma/prisma-errors";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";

type Row = Record<string, unknown>;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const priorities: readonly TaskPriority[] = ["LOW", "NORMAL", "HIGH", "URGENT"];
const invalid = (message: string): never => {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
};
const dateOnly = (value: unknown, label: string): string => {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime()))
    return invalid(`A data persistida ${label} é inválida.`);
  return value.toISOString().slice(0, 10);
};
function dateInput(value: string): Date {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  )
    return invalid("O prazo da tarefa deve ser uma data ISO válida.");
  return parsed;
}
function text(row: Row, field: string): string {
  const value = row[field];
  if (typeof value !== "string" || !value.trim())
    return invalid(`A tarefa persistida possui ${field} inválido.`);
  return value;
}
function mapTask(
  row: Row,
  municipalityId: string,
  userByLink: Map<string, string>,
  assignmentById: Map<string, Row>,
): TaskRecord {
  const id = text(row, "id");
  const status = row.estado;
  const priority = row.prioridade;
  if (!isTaskStatus(status) || !priorities.includes(priority as TaskPriority))
    return invalid("A tarefa possui estado ou prioridade não reconhecidos.");
  const assignment = assignmentById.get(text(row, "atribuicao_id"));
  if (!assignment)
    return invalid(
      "A tarefa referencia uma atribuição inexistente nesta prefeitura.",
    );
  const assignee = userByLink.get(text(assignment, "responsavel_id"));
  const author = userByLink.get(text(row, "autor_id"));
  if (!assignee || !author)
    return invalid(
      "A tarefa referencia usuário sem vínculo institucional válido.",
    );
  const createdAt = row.criada_em;
  const updatedAt = row.atualizada_em;
  if (!(createdAt instanceof Date) || !(updatedAt instanceof Date))
    return invalid("A tarefa possui datas de auditoria inválidas.");
  const result: TaskRecord = {
    id,
    municipalityId,
    cycleId: text(row, "ciclo_id"),
    title: text(row, "titulo"),
    description:
      typeof row.descricao === "string"
        ? row.descricao
        : invalid("A descrição persistida da tarefa é inválida."),
    assigneeId: assignee,
    createdById: author,
    dueDate: dateOnly(row.prazo, "prazo"),
    priority: priority as TaskPriority,
    status,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
  if (typeof row.tipo_origem === "string")
    result.originType = row.tipo_origem as TaskRecord["originType"];
  if (typeof row.origem_id === "string") result.originId = row.origem_id;
  if (row.concluida_em instanceof Date)
    result.completedAt = row.concluida_em.toISOString();
  if (row.aprovada_em instanceof Date)
    result.approvedAt = row.aprovada_em.toISOString();
  if (typeof row.aprovada_por_id === "string") {
    const approver = userByLink.get(row.aprovada_por_id);
    if (!approver)
      return invalid(
        "O aprovador da tarefa não possui vínculo institucional válido.",
      );
    result.approvedById = approver;
  }
  if (typeof row.nota_revisao === "string")
    result.reviewNote = row.nota_revisao;
  return result;
}
function allowed(from: TaskStatus, to: TaskStatus): boolean {
  return (
    (from === "OPEN" && to === "IN_PROGRESS") ||
    (from === "IN_PROGRESS" && (to === "OPEN" || to === "AWAITING_APPROVAL")) ||
    (from === "AWAITING_APPROVAL" &&
      (to === "IN_PROGRESS" || to === "APPROVED"))
  );
}

/** Repositório de tarefas com vínculos e atribuições validados dentro do tenant RLS. */
export class PrismaTaskRepository implements TaskRepository {
  async list(municipalityId: string): Promise<TaskRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const [tasks, assignments, links] = await Promise.all([
        prismaFindMany(client, "tarefa", {
          where: { prefeitura_id: prefeituraId },
          orderBy: { criada_em: "desc" },
        }),
        prismaFindMany(client, "atribuicao", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "vinculo_usuario", {
          where: { prefeitura_id: prefeituraId },
        }),
      ]);
      const byLink = new Map(
        links.map((row) => [String(row.id), String(row.usuario_id)]),
      );
      const byAssignment = new Map(
        assignments.map((row) => [String(row.id), row]),
      );
      return tasks.map((row) =>
        mapTask(row, municipalityId, byLink, byAssignment),
      );
    });
  }

  async create(
    municipalityId: string,
    actorId: string,
    input: CreateTaskInput,
  ): Promise<TaskRecord> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    if (
      ![actorId, input.assigneeId, input.cycleId].every((value) =>
        uuidPattern.test(value),
      )
    )
      return invalid("A tarefa contém identificador inválido.");
    if (input.originId && !uuidPattern.test(input.originId))
      return invalid("A origem da tarefa possui identificador inválido.");
    if (
      input.originType &&
      ![
        "CYCLE_ACTION",
        "VISIT_RETURN",
        "REPORT_REVIEW",
        "TERRITORY_DIVERGENCE",
      ].includes(input.originType)
    )
      return invalid("A origem da tarefa não é reconhecida.");
    if (!priorities.includes(input.priority))
      return invalid("A prioridade da tarefa não é reconhecida.");
    const dueDate = dateInput(input.dueDate);
    return withPrismaTenant(municipalityId, async (client) => {
      const [cycle, actors, assignees, plans] = await Promise.all([
        prismaFindMany(client, "ciclo", {
          where: { prefeitura_id: prefeituraId, id: input.cycleId },
          take: 1,
        }),
        prismaFindMany(client, "vinculo_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            usuario_id: actorId,
            status: "ATIVO",
          },
          take: 2,
        }),
        prismaFindMany(client, "vinculo_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            usuario_id: input.assigneeId,
            status: "ATIVO",
          },
          take: 2,
        }),
        prismaFindMany(client, "planejamento", {
          where: { prefeitura_id: prefeituraId, ciclo_id: input.cycleId },
        }),
      ]);
      if (!cycle.length)
        throw new PrismaPersistenceError(
          "O ciclo informado não existe nesta prefeitura.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      if (actors.length !== 1 || assignees.length !== 1)
        throw new PrismaPersistenceError(
          "Autor e responsável precisam ter vínculo ativo único nesta prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      if (!plans.length)
        throw new PrismaPersistenceError(
          "Não existe planejamento para o ciclo e não é possível criar a atribuição da tarefa.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      const planIds = plans.map((plan) => plan.id);
      const assignments = await prismaFindMany(client, "atribuicao", {
        where: {
          prefeitura_id: prefeituraId,
          planejamento_id: { in: planIds },
          responsavel_id: assignees[0]!.id,
        },
      });
      if (assignments.length !== 1)
        throw new PrismaPersistenceError(
          "O responsável precisa ter uma atribuição única no planejamento do ciclo.",
          assignments.length
            ? "PERSISTENCE_UNIQUE_CONFLICT"
            : "PERSISTENCE_FK_CONFLICT",
          409,
        );
      const id = randomUUID();
      const task = await prismaModel(client, "tarefa").create({
        id,
        prefeitura_id: prefeituraId,
        decisao_id: null,
        ocorrencia_id: null,
        visita_origem_id:
          input.originType === "VISIT_RETURN" ? (input.originId ?? null) : null,
        atribuicao_id: assignments[0]!.id,
        modalidade: null,
        prazo: dueDate,
        recursos: null,
        prioridade: input.priority,
        estado: "OPEN",
        ciclo_id: input.cycleId,
        titulo: input.title,
        descricao: input.description,
        autor_id: actors[0]!.id,
        tipo_origem: input.originType ?? null,
        origem_id: input.originId ?? null,
        concluida_em: null,
        aprovada_em: null,
        aprovada_por_id: null,
        nota_revisao: null,
      });
      await prismaModel(client, "evento_tarefa").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        tarefa_id: id,
        autor_id: actors[0]!.id,
        tipo: "OPEN",
        ocorrido_em: new Date(),
        motivo: null,
        visita_executada_id: null,
      });
      return mapTask(
        task,
        municipalityId,
        new Map([
          [String(actors[0]!.id), actorId],
          [String(assignees[0]!.id), input.assigneeId],
        ]),
        new Map([[String(assignments[0]!.id), assignments[0]!]]),
      );
    });
  }

  async transition(input: {
    municipalityId: string;
    taskId: string;
    actorId: string;
    status: TaskStatus;
    note?: string;
  }): Promise<TaskRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(input.municipalityId);
    if (
      ![input.taskId, input.actorId].every((value) =>
        uuidPattern.test(value),
      ) ||
      !isTaskStatus(input.status)
    )
      return invalid("A transição contém identificador ou estado inválido.");
    return withPrismaTenant(input.municipalityId, async (client) => {
      const [row] = await prismaFindMany(client, "tarefa", {
        where: { prefeitura_id: prefeituraId, id: input.taskId },
        take: 1,
      });
      if (!row) return null;
      const actors = await prismaFindMany(client, "vinculo_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          usuario_id: input.actorId,
          status: "ATIVO",
        },
        take: 2,
      });
      if (actors.length !== 1)
        throw new PrismaPersistenceError(
          "O ator não possui vínculo ativo único nesta prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      if (!isTaskStatus(row.estado) || !allowed(row.estado, input.status))
        throw new TaskTransitionConflictError();
      const now = new Date();
      const updated = (await prismaModel(client, "tarefa").upsert({
        create: {
          ...row,
          estado: input.status,
          ...(input.status === "APPROVED"
            ? { aprovada_em: now, aprovada_por_id: actors[0]!.id }
            : {}),
          ...(input.note === undefined ? {} : { nota_revisao: input.note }),
        },
        update: {
          estado: input.status,
          ...(input.status === "APPROVED"
            ? { aprovada_em: now, aprovada_por_id: actors[0]!.id }
            : {}),
          ...(input.note === undefined ? {} : { nota_revisao: input.note }),
        },
        conflictOn: ["prefeitura_id", "id"],
      })) as Row;
      await prismaModel(client, "evento_tarefa").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        tarefa_id: input.taskId,
        autor_id: actors[0]!.id,
        tipo: input.status,
        ocorrido_em: now,
        motivo: input.note ?? null,
        visita_executada_id: null,
      });
      const [assignment] = await prismaFindMany(client, "atribuicao", {
        where: { prefeitura_id: prefeituraId, id: updated.atribuicao_id },
        take: 1,
      });
      const links = await prismaFindMany(client, "vinculo_usuario", {
        where: { prefeitura_id: prefeituraId },
      });
      return mapTask(
        updated,
        input.municipalityId,
        new Map(
          links.map((link) => [String(link.id), String(link.usuario_id)]),
        ),
        new Map(assignment ? [[String(assignment.id), assignment]] : []),
      );
    });
  }
}
