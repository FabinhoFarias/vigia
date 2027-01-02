"use client";

import { useMemo, useState, useTransition } from "react";
import type {
  Role,
  TaskDTO,
  TaskPriority,
  TaskOriginType,
} from "@/app/api/contracts";
import { municipalDateIso } from "@/app/shared/date-time";

type TaskActionResult =
  | { ok: true; data: TaskDTO }
  | { ok: false; message: string };
type AceOption = { id: string; name: string };
type CycleActionView = {
  id: string;
  title: string;
  description: string;
  activity: string;
  territoryName?: string;
  assigneeId?: string;
};

const statusLabels: Record<TaskDTO["status"], string> = {
  OPEN: "Aberta",
  IN_PROGRESS: "Em ajuste",
  AWAITING_APPROVAL: "Aguardando aprovação",
  APPROVED: "Aprovada",
};
const priorityLabels: Record<TaskPriority, string> = {
  LOW: "Baixa",
  NORMAL: "Normal",
  HIGH: "Alta",
  URGENT: "Urgente",
};
const originLabels: Record<TaskOriginType, string> = {
  CYCLE_ACTION: "Ação deste ciclo",
  VISIT_RETURN: "Retorno de visita",
  REPORT_REVIEW: "Revisão de relatório",
  TERRITORY_DIVERGENCE: "Divergência territorial",
};
const originPaths: Record<TaskOriginType, string> = {
  CYCLE_ACTION: "/atividades-do-ciclo",
  VISIT_RETURN: "/visitas",
  REPORT_REVIEW: "/relatorios-conferencia",
  TERRITORY_DIVERGENCE: "/conferencia-territorial",
};

function currentLocalDate() {
  return municipalDateIso();
}

export function TasksWorkspace({
  cycleId,
  cycleOpen,
  role,
  actorId,
  tasks: initialTasks,
  cycleActions,
  aces,
  territoryAceMap,
  standardActivityCatalog,
  activityOptions,
  standardActivities,
  canSaveStandardActivities,
  toggleStandardActivity,
  saveStandardActivities,
  territories,
  addCycleAction,
  createTask,
  submitTask,
  reviewTask,
}: {
  cycleId: string;
  cycleOpen: boolean;
  role: Role;
  actorId: string;
  tasks: TaskDTO[];
  cycleActions: CycleActionView[];
  aces: AceOption[];
  territoryAceMap: Record<string, string[]>;
  standardActivityCatalog: string[];
  activityOptions: string[];
  standardActivities: string[];
  canSaveStandardActivities: boolean;
  toggleStandardActivity: (activity: string) => void;
  saveStandardActivities: () => Promise<void>;
  territories: Array<{ id: string; name: string }>;
  addCycleAction: (input: {
    titulo: string;
    descricao: string;
    tipo: string;
    territorioId?: string;
    aceId?: string;
  }) => Promise<{ ok: true; data: unknown } | { ok: false; message: string }>;
  createTask: (input: {
    cycleId: string;
    title: string;
    description: string;
    assigneeId: string;
    dueDate: string;
    priority: TaskPriority;
    originType?: TaskOriginType;
    originId?: string;
  }) => Promise<TaskActionResult>;
  submitTask: (taskId: string) => Promise<TaskActionResult>;
  reviewTask: (
    taskId: string,
    decision: "APPROVE" | "RETURN",
    note?: string,
  ) => Promise<TaskActionResult>;
}) {
  const isManager = role === "GESTOR" || role === "ADMIN";
  const isAce = role === "AGENTE_CAMPO";
  const [tasks, setTasks] = useState(initialTasks);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [assigneeFilter, setAssigneeFilter] = useState("ALL");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [selectedTerritoryId, setSelectedTerritoryId] = useState("");
  const [selectedAceIds, setSelectedAceIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const visibleTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          (statusFilter === "ALL" || task.status === statusFilter) &&
          (assigneeFilter === "ALL" || task.assigneeId === assigneeFilter) &&
          (!isAce || task.assigneeId === actorId),
      ),
    [actorId, assigneeFilter, isAce, statusFilter, tasks],
  );
  const linkedTasksFor = (action: CycleActionView) =>
    tasks.filter(
      (task) =>
        task.originType === "CYCLE_ACTION" && task.originId === action.id,
    );
  const visibleActions = cycleActions.filter((action) => {
    const linkedTasks = linkedTasksFor(action);
    const matchesStatus = linkedTasks.length
      ? linkedTasks.some(
          (task) => statusFilter === "ALL" || task.status === statusFilter,
        )
      : statusFilter === "ALL" || statusFilter === "OPEN";
    const matchesAssignee =
      assigneeFilter === "ALL" ||
      action.assigneeId === assigneeFilter ||
      linkedTasks.some((task) => task.assigneeId === assigneeFilter);
    return (
      (!isAce ||
        action.assigneeId === actorId ||
        linkedTasks.some((task) => task.assigneeId === actorId)) &&
      matchesStatus &&
      matchesAssignee
    );
  });
  const linkedTaskIds = new Set(
    cycleActions.flatMap(linkedTasksFor).map((task) => task.id),
  );
  const unlinkedTasks = visibleTasks.filter(
    (task) => !linkedTaskIds.has(task.id),
  );

  const applyResult = (result: TaskActionResult) => {
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setTasks((current) => {
      const exists = current.some((task) => task.id === result.data.id);
      return exists
        ? current.map((task) =>
            task.id === result.data.id ? result.data : task,
          )
        : [result.data, ...current];
    });
    setMessage("Atividade atualizada.");
  };

  const handleCreate = (formData: FormData) => {
    startTransition(async () => {
      const title = String(formData.get("title") ?? "").trim();
      const description = String(formData.get("description") ?? "").trim();
      const dueDate = String(formData.get("dueDate") ?? "");
      const minimumDueDate = currentLocalDate();
      if (!dueDate || dueDate < minimumDueDate) {
        setMessage("O prazo deve ser a data de hoje ou uma data futura.");
        return;
      }
      const territoryId = selectedTerritoryId;
      const assigneeIds = selectedAceIds;
      const planned = await addCycleAction({
        titulo: title,
        descricao: description,
        tipo: title,
        ...(territoryId ? { territorioId: territoryId } : {}),
        ...(assigneeIds.length === 1 ? { aceId: assigneeIds[0] } : {}),
      });
      if (!planned.ok) {
        setMessage(planned.message);
        return;
      }

      const plannedAction = planned.data as { id?: string };
      if (assigneeIds.length === 0) {
        setMessage("Selecione pelo menos um ACE para atribuir a atividade.");
        return;
      }

      const results = await Promise.all(
        assigneeIds.map((assigneeId) =>
          createTask({
            cycleId,
            title,
            description,
            assigneeId,
            dueDate,
            priority: String(
              formData.get("priority") ?? "NORMAL",
            ) as TaskPriority,
            originType: "CYCLE_ACTION",
            ...(plannedAction.id ? { originId: plannedAction.id } : {}),
          }),
        ),
      );
      const createdTasks = results.flatMap((result) =>
        result.ok ? [result.data] : [],
      );
      if (createdTasks.length) {
        setTasks((current) => [
          ...createdTasks.filter(
            (created) => !current.some((task) => task.id === created.id),
          ),
          ...current,
        ]);
      }
      const failures = results.filter((result) => !result.ok);
      if (failures.length) {
        setMessage(
          `${createdTasks.length} de ${assigneeIds.length} tarefas foram criadas. ${failures.length} falharam: ${failures.map((result) => (result.ok ? "" : result.message)).join("; ")}`,
        );
        return;
      }
      setMessage(
        assigneeIds.length === 1
          ? "Ação adicionada e atribuída ao ACE."
          : `Ação adicionada e atribuída a ${assigneeIds.length} ACEs.`,
      );
    });
  };

  const handleSubmit = (taskId: string) => {
    startTransition(async () => applyResult(await submitTask(taskId)));
  };

  const handleReview = (taskId: string, decision: "APPROVE" | "RETURN") => {
    startTransition(async () =>
      applyResult(await reviewTask(taskId, decision, notes[taskId]?.trim())),
    );
  };

  const assigneeName = (id: string) =>
    aces.find((ace) => ace.id === id)?.name ?? id;

  return (
    <section className="min-w-0 space-y-5" aria-labelledby="tasks-queue-title">
      {isManager && cycleOpen && (
        <form
          id="create-task-form"
          action={handleCreate}
          className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-xl font-semibold text-slate-900">
            Adicionar atividade ao ciclo
          </h2>
          <fieldset className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <legend className="px-1 text-sm font-semibold text-slate-800">
              Atividades padrão do ciclo
            </legend>
            <p className="mb-3 text-sm text-slate-600">
              Selecione as atividades que fazem parte da programação geral do
              ciclo.
            </p>
            {standardActivityCatalog.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {standardActivityCatalog.map((activity) => (
                  <label
                    key={activity}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={standardActivities.includes(activity)}
                      onChange={() => toggleStandardActivity(activity)}
                      className="h-4 w-4 accent-brand-primary"
                    />
                    {activity}
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                A prefeitura ainda não cadastrou atividades padrão.
              </p>
            )}
            <button
              type="button"
              disabled={isPending || !canSaveStandardActivities}
              onClick={() =>
                startTransition(async () => saveStandardActivities())
              }
              className="mt-3 rounded-lg bg-brand-primary px-3 py-2 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              Salvar atividades padrão
            </button>
          </fieldset>
          <div className="mt-4 border-t border-slate-200 pt-4">
            <h3 className="font-semibold text-slate-900">Ação específica</h3>
            <p className="mt-1 text-sm text-slate-600">
              Cadastre uma atividade pontual, como aplicação de larvicida, e
              atribua a execução a um ACE.
            </p>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Título
              <select
                name="title"
                required
                className="rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="" disabled>
                  Selecione uma atividade da instituição
                </option>
                {activityOptions.map((activity) => (
                  <option key={activity} value={activity}>
                    {activity}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid content-start gap-1 text-sm font-medium text-slate-700">
              Bairro ou território
              <select
                name="territoryId"
                required
                value={selectedTerritoryId}
                onChange={(event) => {
                  const territoryId = event.target.value;
                  const linkedAceIds = territoryAceMap[territoryId] ?? [];
                  setSelectedTerritoryId(territoryId);
                  setSelectedAceIds(linkedAceIds);
                }}
                className="rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="" disabled>
                  Selecione um bairro
                </option>
                {territories.map((territory) => (
                  <option key={territory.id} value={territory.id}>
                    {territory.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grid grid-cols-1 content-start gap-x-5 gap-y-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 md:col-span-2 xl:col-span-3">
              <legend className="px-1 text-sm font-semibold text-slate-700 sm:col-span-2">
                ACE responsável
              </legend>
              <p className="text-xs text-slate-500 sm:col-span-2">
                Ao escolher o bairro, os ACEs vinculados são marcados
                automaticamente. Você pode alterar a seleção ou incluir ACEs de
                outros bairros para esta atividade.
              </p>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={
                    aces.length > 0 && selectedAceIds.length === aces.length
                  }
                  onChange={(event) =>
                    setSelectedAceIds(
                      event.target.checked ? aces.map((ace) => ace.id) : [],
                    )
                  }
                  className="h-4 w-4 accent-brand-primary"
                />
                Todos
              </label>
              {aces.map((ace) => (
                <label
                  key={ace.id}
                  className="flex items-center gap-2 text-sm font-normal text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={selectedAceIds.includes(ace.id)}
                    onChange={(event) =>
                      setSelectedAceIds((current) =>
                        event.target.checked
                          ? [...new Set([...current, ace.id])]
                          : current.filter((id) => id !== ace.id),
                      )
                    }
                    className="h-4 w-4 accent-brand-primary"
                  />
                  {ace.name}
                </label>
              ))}
            </fieldset>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Prazo
              <input
                type="date"
                name="dueDate"
                required
                defaultValue={currentLocalDate()}
                min={currentLocalDate()}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Prioridade
              <select
                name="priority"
                defaultValue="NORMAL"
                className="rounded-lg border border-slate-300 px-3 py-2"
              >
                {Object.entries(priorityLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700 md:col-span-2 xl:col-span-3">
              Descrição
              <textarea
                name="description"
                required
                maxLength={2000}
                rows={3}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
          </div>
          <button
            disabled={isPending || selectedAceIds.length === 0}
            className="mt-4 rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            {isPending ? "Salvando…" : "Adicionar ação e atribuir ao ACE"}
          </button>
        </form>
      )}

      <section
        className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
        aria-labelledby="tasks-queue-title"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              id="tasks-queue-title"
              className="text-xl font-semibold text-slate-900"
            >
              Ações e tarefas do ciclo
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isManager
                ? "Fila municipal com revisão das atividades concluídas."
                : isAce
                  ? "Atividades atribuídas a você."
                  : "Atividades vinculadas ao seu usuário."}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="grid gap-1 text-xs font-semibold text-slate-600">
              Status
              <select
                aria-label="Filtrar tarefas por status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ALL">Todos</option>
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {isManager && (
              <label className="grid gap-1 text-xs font-semibold text-slate-600">
                Responsável
                <select
                  aria-label="Filtrar tarefas por responsável"
                  value={assigneeFilter}
                  onChange={(event) => setAssigneeFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="ALL">Todos os ACEs</option>
                  {aces.map((ace) => (
                    <option key={ace.id} value={ace.id}>
                      {ace.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>

        {message && (
          <p
            role="status"
            className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"
          >
            {message}
          </p>
        )}
        {visibleActions.length === 0 && unlinkedTasks.length === 0 ? (
          <p className="mt-5 rounded-lg bg-slate-50 p-4 text-slate-600">
            Nenhuma atividade corresponde aos filtros.
          </p>
        ) : (
          <ul className="mt-5 grid gap-4">
            {visibleActions.map((action) => {
              const linkedTasks = linkedTasksFor(action).filter(
                (task) =>
                  (!isAce || task.assigneeId === actorId) &&
                  (statusFilter === "ALL" || task.status === statusFilter) &&
                  (assigneeFilter === "ALL" ||
                    task.assigneeId === assigneeFilter),
              );
              return (
                <li
                  key={`acao-${action.id}`}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-slate-900">
                        {action.title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-700">
                        {action.description}
                      </p>
                    </div>
                    {linkedTasks.length === 0 && (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
                        Planejada
                      </span>
                    )}
                  </div>
                  <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
                    <div>
                      <dt className="inline font-semibold">Atividade: </dt>
                      <dd className="inline">{action.activity}</dd>
                    </div>
                    {action.territoryName && (
                      <div>
                        <dt className="inline font-semibold">Território: </dt>
                        <dd className="inline">{action.territoryName}</dd>
                      </div>
                    )}
                    {action.assigneeId && linkedTasks.length === 0 && (
                      <div>
                        <dt className="inline font-semibold">Responsável: </dt>
                        <dd className="inline">
                          {assigneeName(action.assigneeId)}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {linkedTasks.length > 0 && (
                    <ul className="mt-4 grid gap-3">
                      {linkedTasks.map((task) => (
                        <li
                          key={task.id}
                          className="rounded-lg bg-slate-50 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong>{assigneeName(task.assigneeId)}</strong>
                            <span className="rounded-full bg-white px-3 py-1 text-sm font-medium text-slate-700">
                              {statusLabels[task.status]}
                            </span>
                          </div>
                          <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
                            <div>
                              <dt className="inline font-semibold">Prazo: </dt>
                              <dd className="inline">{task.dueDate}</dd>
                            </div>
                            <div>
                              <dt className="inline font-semibold">
                                Prioridade:{" "}
                              </dt>
                              <dd className="inline">
                                {priorityLabels[task.priority]}
                              </dd>
                            </div>
                          </dl>
                          {task.reviewNote && (
                            <p className="mt-2 text-sm text-amber-950">
                              <strong>Ajuste solicitado:</strong>{" "}
                              {task.reviewNote}
                            </p>
                          )}
                          {isAce &&
                            task.assigneeId === actorId &&
                            (task.status === "OPEN" ||
                              task.status === "IN_PROGRESS") && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleSubmit(task.id)}
                                className="mt-3 rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                              >
                                Marcar como feita (aguardando aprovação)
                              </button>
                            )}
                          {isManager && task.status === "AWAITING_APPROVAL" && (
                            <div className="mt-3 flex flex-wrap items-end gap-3">
                              <label className="grid min-w-56 flex-1 gap-1 text-sm font-medium text-slate-700">
                                Motivo se devolver para ajuste
                                <input
                                  value={notes[task.id] ?? ""}
                                  onChange={(event) =>
                                    setNotes((current) => ({
                                      ...current,
                                      [task.id]: event.target.value,
                                    }))
                                  }
                                  className="rounded-lg border border-slate-300 px-3 py-2"
                                />
                              </label>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleReview(task.id, "RETURN")}
                                className="rounded-lg border border-amber-700 px-4 py-2 font-semibold text-amber-900 disabled:opacity-60"
                              >
                                Devolver para ajuste
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleReview(task.id, "APPROVE")}
                                className="rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                              >
                                Aprovar atividade
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {linkedTasks.length === 0 &&
                    action.assigneeId &&
                    isAce &&
                    action.assigneeId === actorId && (
                      <button
                        type="button"
                        disabled
                        className="mt-4 rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                      >
                        Tarefa ainda não sincronizada
                      </button>
                    )}
                </li>
              );
            })}
            {unlinkedTasks.map((task) => (
              <li
                key={task.id}
                className="rounded-lg border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      {task.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-700">
                      {task.description}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
                    {statusLabels[task.status]}
                  </span>
                </div>
                <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
                  <div>
                    <dt className="inline font-semibold">Responsável: </dt>
                    <dd className="inline">{assigneeName(task.assigneeId)}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Prazo: </dt>
                    <dd className="inline">{task.dueDate}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Prioridade: </dt>
                    <dd className="inline">{priorityLabels[task.priority]}</dd>
                  </div>
                  {task.originType && (
                    <div>
                      <dt className="inline font-semibold">Origem: </dt>
                      <dd className="inline">
                        <a
                          className="text-brand-primary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                          href={
                            task.originType === "CYCLE_ACTION"
                              ? `${originPaths[task.originType]}?ciclo=${encodeURIComponent(cycleId)}`
                              : originPaths[task.originType]
                          }
                        >
                          {originLabels[task.originType]}
                          {task.originId ? ` · ${task.originId}` : ""}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
                {task.reviewNote && (
                  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                    <strong>Ajuste solicitado:</strong> {task.reviewNote}
                  </p>
                )}
                {isAce &&
                  task.assigneeId === actorId &&
                  (task.status === "OPEN" || task.status === "IN_PROGRESS") && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSubmit(task.id)}
                      className="mt-4 rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                    >
                      Marcar como feita (aguardando aprovação)
                    </button>
                  )}
                {isManager && task.status === "AWAITING_APPROVAL" && (
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <label className="grid min-w-56 flex-1 gap-1 text-sm font-medium text-slate-700">
                      Motivo se devolver para ajuste
                      <input
                        value={notes[task.id] ?? ""}
                        onChange={(event) =>
                          setNotes((current) => ({
                            ...current,
                            [task.id]: event.target.value,
                          }))
                        }
                        className="rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleReview(task.id, "RETURN")}
                      className="rounded-lg border border-amber-700 px-4 py-2 font-semibold text-amber-900 disabled:opacity-60"
                    >
                      Devolver para ajuste
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleReview(task.id, "APPROVE")}
                      className="rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                    >
                      Aprovar atividade
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
