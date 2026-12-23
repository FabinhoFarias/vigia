import type { Express, Request, Response } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import { isTaskStatus, TaskTransitionConflictError } from "../../domain/task";

export function registerTaskRoutes(app: Express, services: ApiRouteServices) {
  const {
    requirePermission,
    validateBody,
    createTaskBodySchema,
    taskReviewBodySchema,
    taskOperations,
    cycleBelongsToMunicipality,
    readCache,
  } = services;
  const base = "/v1/:municipalityId/tarefas";

  app.get(base, requirePermission("tasks:read"), async (request, response) => {
    const actor = request.user!;
    const allMunicipalTasks = await taskOperations.list(actor.municipalityId);
    const cycleId = String(request.query.cycleId ?? "").trim();
    if (!cycleId)
      return response
        .status(400)
        .json({ error: "Informe o ciclo das atividades." });
    if (!(await cycleBelongsToMunicipality(cycleId, actor.municipalityId)))
      return response.status(404).json({ error: "Ciclo não encontrado." });
    const canSeeMunicipalQueue =
      actor.role === "ADMIN" || actor.role === "GESTOR";
    const requestedAssignee = String(request.query.assigneeId ?? "").trim();
    const requestedStatus = request.query.status;
    if (requestedStatus !== undefined && !isTaskStatus(requestedStatus))
      return response
        .status(400)
        .json({ error: "Filtro de situação inválido." });
    const assigneeId = canSeeMunicipalQueue ? requestedAssignee : actor.id;
    return response.json({
      data: allMunicipalTasks.filter(
        (task) =>
          (!assigneeId || task.assigneeId === assigneeId) &&
          task.cycleId === cycleId &&
          (!requestedStatus || task.status === requestedStatus),
      ),
    });
  });

  app.post(
    base,
    requirePermission("tasks:manage"),
    validateBody(createTaskBodySchema, "Dados da atividade inválidos."),
    async (request: Request, response: Response, next) => {
      try {
        const task = await taskOperations.create(
          request.user!.municipalityId,
          request.user!.id,
          request.body,
        );
        await readCache?.invalidateTenant(request.user!.municipalityId);
        return response.status(201).json({ data: task });
      } catch (error) {
        if (
          error instanceof Error &&
          error.name === "PersistenceConstraintError"
        )
          return next(error);
        return response.status(400).json({
          error:
            error instanceof Error
              ? error.message
              : "Não foi possível criar a atividade.",
        });
      }
    },
  );

  app.patch(
    `${base}/:id/submit`,
    requirePermission("tasks:execute"),
    async (request, response) => {
      const actor = request.user!;
      const taskId = String(request.params.id);
      const task = (await taskOperations.list(actor.municipalityId)).find(
        (item) => item.id === taskId,
      );
      if (!task || task.assigneeId !== actor.id)
        return response
          .status(404)
          .json({ error: "Atividade não encontrada." });
      if (task.status !== "OPEN" && task.status !== "IN_PROGRESS")
        return response
          .status(409)
          .json({ error: "A atividade não pode ser enviada neste estado." });
      try {
        const updated = await taskOperations.transition({
          municipalityId: actor.municipalityId,
          taskId,
          actorId: actor.id,
          status: "AWAITING_APPROVAL",
        });
        if (updated) await readCache?.invalidateTenant(actor.municipalityId);
        return updated
          ? response.json({ data: updated })
          : response.status(404).json({ error: "Atividade não encontrada." });
      } catch (error) {
        if (error instanceof TaskTransitionConflictError)
          return response.status(409).json({ error: error.message });
        throw error;
      }
    },
  );

  app.patch(
    `${base}/:id/review`,
    requirePermission("tasks:review"),
    validateBody(taskReviewBodySchema, "Revisão da atividade inválida."),
    async (request: Request, response: Response) => {
      const actor = request.user!;
      const taskId = String(request.params.id);
      const task = (await taskOperations.list(actor.municipalityId)).find(
        (item) => item.id === taskId,
      );
      if (!task)
        return response
          .status(404)
          .json({ error: "Atividade não encontrada." });
      if (task.status !== "AWAITING_APPROVAL")
        return response.status(409).json({
          error: "Somente atividades aguardando aprovação podem ser revisadas.",
        });
      const { decision, note } = request.body as {
        decision: "APPROVE" | "RETURN";
        note?: string;
      };
      try {
        const updated = await taskOperations.transition({
          municipalityId: actor.municipalityId,
          taskId,
          actorId: actor.id,
          status: decision === "APPROVE" ? "APPROVED" : "IN_PROGRESS",
          note,
        });
        if (updated) await readCache?.invalidateTenant(actor.municipalityId);
        return updated
          ? response.json({ data: updated })
          : response.status(404).json({ error: "Atividade não encontrada." });
      } catch (error) {
        if (error instanceof TaskTransitionConflictError)
          return response.status(409).json({ error: error.message });
        throw error;
      }
    },
  );
}
