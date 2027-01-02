"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Settings2, X } from "lucide-react";
import { PageHeading, Panel } from "@/components/plataforma/dashboard-ui";
import type { PlanningResult } from "@/app/(dashboard)/atividades-do-ciclo/actions";
import type { CreateTaskDTO, Role, TaskDTO } from "@/app/api/contracts";
import { TasksWorkspace } from "@/components/tarefas/tasks-workspace";
import { municipalYear } from "@/app/shared/date-time";

type CycleInput = {
  nome: string;
  inicio: string;
  fim: string;
  modalidades: string[];
};
type CycleActionInput = {
  titulo: string;
  descricao?: string;
  tipo: string;
  territorioId?: string;
  aceId?: string;
};

export function CyclePlanning({
  apiData,
  updateCycle,
  publishCycle,
  addAction: saveAction,
  role,
  actorId,
  tasks,
  aces,
  createTask,
  submitTask,
  reviewTask,
}: {
  apiData?: unknown;
  updateCycle: (
    id: string,
    input: CycleInput,
  ) => Promise<PlanningResult<unknown>>;
  publishCycle: (id: string) => Promise<PlanningResult<unknown>>;
  addAction: (
    id: string,
    input: CycleActionInput,
  ) => Promise<PlanningResult<unknown>>;
  role: Role;
  actorId: string;
  tasks: TaskDTO[];
  aces: Array<{ id: string; name: string }>;
  createTask: (input: CreateTaskDTO) => Promise<PlanningResult<TaskDTO>>;
  submitTask: (taskId: string) => Promise<PlanningResult<TaskDTO>>;
  reviewTask: (
    taskId: string,
    decision: "APPROVE" | "RETURN",
    note?: string,
  ) => Promise<PlanningResult<TaskDTO>>;
}) {
  const router = useRouter();
  const data =
    apiData && typeof apiData === "object"
      ? (apiData as {
          cycles?: Array<{
            id: string;
            nome: string;
            status: string;
            inicio?: string;
            fim?: string;
            atividades?: string[];
          }>;
          selectedCycleId?: string;
          year?: number;
          territories?: Array<{ id: string; name?: string; nome?: string }>;
          actions?: Array<{
            id?: string;
            nome?: string;
            name?: string;
            descricao?: string;
            atividade?: string;
            activity?: string;
            aceId?: string;
            assigneeId?: string;
            territorioId?: string;
            territories?: string[];
            territoryIds?: string[];
            bairroId?: string;
          }>;
          activityCatalog?: string[];
          specificActivityCatalog?: string[];
          territoryAceMap?: Record<string, string[]>;
          municipality?: string;
        })
      : {};
  const options = Array.isArray(data.activityCatalog)
    ? data.activityCatalog
    : [];
  const apiCycles = Array.isArray(data.cycles) ? data.cycles : [];
  const currentCycle =
    apiCycles.find((cycle) => cycle.id === data.selectedCycleId) ??
    apiCycles.find((cycle) => cycle.status === "ATIVO") ??
    apiCycles[0];
  const year = data.year ?? municipalYear();
  const cycleIsOpen =
    currentCycle?.status === "ATIVO" || currentCycle?.status === "ABERTO";
  const municipalityName = data.municipality ?? "Prefeitura";
  const mappedTerritories = (data.territories ?? []).map((item) => ({
    id: item.id,
    name: item.name ?? item.nome ?? item.id,
  }));
  const initialActivities = currentCycle?.atividades?.length
    ? currentCycle.atividades
    : options;
  const [activities, setActivities] = useState(initialActivities);
  const hasActivityChanges =
    activities.length !== initialActivities.length ||
    activities.some((activity) => !initialActivities.includes(activity));
  const [openCycleOptionsId, setOpenCycleOptionsId] = useState<string | null>(
    null,
  );
  const [editingCycleNameId, setEditingCycleNameId] = useState<string | null>(
    null,
  );
  const [editingCyclePeriodId, setEditingCyclePeriodId] = useState<
    string | null
  >(null);
  const [editedCycleName, setEditedCycleName] = useState("");
  const [editedCycleStart, setEditedCycleStart] = useState("");
  const [editedCycleEnd, setEditedCycleEnd] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const isManager = role === "GESTOR" || role === "ADMIN";
  const [actions] = useState(() =>
    (data.actions ?? []).map((action, index) => {
      const territoryId = action.territorioId ?? action.bairroId;
      return {
        id: action.id ?? `cycle-action-${index}`,
        title: action.nome ?? action.name ?? "Ação do ciclo",
        description: action.descricao ?? "",
        activity:
          action.atividade ?? action.activity ?? "Atividade não informada",
        territoryName:
          (
            action.territories ??
            action.territoryIds ??
            (territoryId ? [territoryId] : [])
          )
            .map(
              (id) =>
                mappedTerritories.find((item) => item.id === id)?.name ?? id,
            )
            .join(", ") || undefined,
        assigneeId: action.aceId ?? action.assigneeId,
      };
    }),
  );
  const toggle = (activity: string) =>
    setActivities((current) =>
      current.includes(activity)
        ? current.filter((item) => item !== activity)
        : [...current, activity],
    );
  const showResult = (result: PlanningResult<unknown>) => {
    setPending(false);
    setError(!result.ok);
    setFeedback(result.ok ? "Alteração salva na API." : result.message);
    if (result.ok) router.refresh();
  };
  const publish = async (cycleId: string) => {
    setPending(true);
    setFeedback("");
    showResult(await publishCycle(cycleId));
  };
  const saveCycleName = async (cycle: (typeof apiCycles)[number]) => {
    if (!editedCycleName.trim()) return;
    setPending(true);
    setFeedback("");
    const result = await updateCycle(cycle.id, {
      nome: editedCycleName.trim(),
      inicio: cycle.inicio ?? "",
      fim: cycle.fim ?? "",
      modalidades: cycle.atividades ?? [],
    });
    showResult(result);
    if (result.ok) {
      setEditingCycleNameId(null);
      setOpenCycleOptionsId(null);
    }
  };
  const saveCyclePeriod = async (cycle: (typeof apiCycles)[number]) => {
    if (!editedCycleStart || !editedCycleEnd) return;
    setPending(true);
    setFeedback("");
    const result = await updateCycle(cycle.id, {
      nome: cycle.nome,
      inicio: editedCycleStart,
      fim: editedCycleEnd,
      modalidades: cycle.atividades ?? [],
    });
    showResult(result);
    if (result.ok) setEditingCyclePeriodId(null);
  };
  useEffect(() => {
    if (!editingCycleNameId && !editingCyclePeriodId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditingCycleNameId(null);
        setEditingCyclePeriodId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editingCycleNameId, editingCyclePeriodId]);
  return (
    <div>
      <PageHeading
        eyebrow={`${municipalityName} · gestão operacional`}
        title="Atividades do ciclo"
        description="Selecione um ciclo para organizar o que será feito e acompanhar tarefas, responsáveis e aprovações no mesmo recorte."
      />
      <Panel
        title={`Ciclos de ${year}`}
        description="Selecione um ciclo para consultar suas atividades, territórios e ações."
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {apiCycles.map((cycle) => {
            const isOpen =
              cycle.status === "ATIVO" || cycle.status === "ABERTO";
            const isSelected = cycle.id === currentCycle?.id;
            const cycleNumber = cycle.inicio
              ? Math.floor((Number(cycle.inicio.slice(5, 7)) - 1) / 2) + 1
              : apiCycles.indexOf(cycle) + 1;
            const href = `/atividades-do-ciclo?ano=${year}&ciclo=${encodeURIComponent(cycle.id)}`;
            return (
              <article
                key={cycle.id}
                className={`flex min-h-32 items-start justify-between gap-3 rounded-lg border p-4 transition-colors ${
                  isSelected
                    ? "border-brand-primary bg-brand-primary-soft shadow-sm"
                    : "border-slate-200 bg-white hover:border-brand-primary hover:shadow-sm"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Ciclo {cycleNumber}
                  </span>
                  <span className="block font-semibold text-slate-900">
                    {cycle.nome}
                  </span>
                  <span className="mt-3 flex flex-wrap gap-1.5">
                    {(cycle.atividades ?? []).map((activity) => (
                      <span
                        key={`${cycle.id}-${activity}`}
                        className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
                      >
                        {activity}
                      </span>
                    ))}
                  </span>
                  {openCycleOptionsId === cycle.id && (
                    <div
                      id={`cycle-options-${cycle.id}`}
                      className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3"
                    >
                      <Link
                        href={href}
                        aria-current={isSelected ? "page" : undefined}
                        className="rounded-lg bg-brand-primary px-3 py-2 text-sm font-semibold text-brand-primary-contrast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                      >
                        Abrir ciclo
                      </Link>
                      {isManager && isOpen && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditedCycleName(cycle.nome);
                              setEditingCycleNameId(cycle.id);
                              setOpenCycleOptionsId(null);
                            }}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                          >
                            Editar nome
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditedCycleStart(cycle.inicio ?? "");
                              setEditedCycleEnd(cycle.fim ?? "");
                              setEditingCyclePeriodId(cycle.id);
                              setOpenCycleOptionsId(null);
                            }}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                          >
                            Editar período
                          </button>
                          {cycle.status === "ABERTO" && (
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => void publish(cycle.id)}
                              className="rounded-lg border border-brand-primary px-3 py-2 text-sm font-semibold text-brand-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                            >
                              Publicar para os ACEs
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    isOpen
                      ? "bg-brand-primary-soft text-brand-primary-ink"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {isOpen ? "Aberto" : "Fechado"}
                </span>
                <button
                  type="button"
                  aria-label={`${openCycleOptionsId === cycle.id ? "Fechar opções do ciclo" : "Abrir opções do ciclo"} ${cycle.nome}`}
                  aria-expanded={openCycleOptionsId === cycle.id}
                  aria-controls={`cycle-options-${cycle.id}`}
                  onClick={() =>
                    setOpenCycleOptionsId((openId) =>
                      openId === cycle.id ? null : cycle.id,
                    )
                  }
                  className="shrink-0 rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-slate-50"
                >
                  {openCycleOptionsId === cycle.id ? (
                    <X className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Settings2 className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </article>
            );
          })}
        </div>
      </Panel>
      {editingCycleNameId && isManager && (
        <div
          className="fixed inset-0 z-[10000] grid place-items-center bg-slate-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setEditingCycleNameId(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="cycle-rename-title"
            className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h2
              id="cycle-rename-title"
              className="text-xl font-bold text-slate-950"
            >
              Editar nome do ciclo
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              O período e as atividades do ciclo serão preservados.
            </p>
            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                const cycle = apiCycles.find(
                  (item) => item.id === editingCycleNameId,
                );
                if (cycle) void saveCycleName(cycle);
              }}
            >
              <label className="grid gap-1 text-sm font-semibold text-slate-700">
                Nome do ciclo
                <input
                  autoFocus
                  value={editedCycleName}
                  onChange={(event) => setEditedCycleName(event.target.value)}
                  maxLength={120}
                  required
                  className="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCycleNameId(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pending || !editedCycleName.trim()}
                  className="rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                >
                  {pending ? "Salvando…" : "Salvar nome"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {editingCyclePeriodId && isManager && (
        <div
          className="fixed inset-0 z-[10000] grid place-items-center bg-slate-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setEditingCyclePeriodId(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="cycle-period-title"
            className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h2
              id="cycle-period-title"
              className="text-xl font-bold text-slate-950"
            >
              Editar período do ciclo
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Ajuste as datas de início e fim. O nome e as atividades serão
              preservados.
            </p>
            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                const cycle = apiCycles.find(
                  (item) => item.id === editingCyclePeriodId,
                );
                if (cycle) void saveCyclePeriod(cycle);
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold text-slate-700">
                  Início
                  <input
                    autoFocus
                    type="date"
                    value={editedCycleStart}
                    onChange={(event) =>
                      setEditedCycleStart(event.target.value)
                    }
                    required
                    className="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold text-slate-700">
                  Fim
                  <input
                    type="date"
                    value={editedCycleEnd}
                    onChange={(event) => setEditedCycleEnd(event.target.value)}
                    required
                    className="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCyclePeriodId(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pending || editedCycleEnd < editedCycleStart}
                  className="rounded-lg bg-brand-primary px-4 py-2 font-semibold text-brand-primary-contrast disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                >
                  {pending ? "Salvando…" : "Salvar período"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {feedback && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-3 border p-3 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-brand-primary bg-brand-primary-soft text-brand-primary-ink"}`}
        >
          {feedback}
        </p>
      )}
      {currentCycle ? (
        <div className="mt-5">
          <TasksWorkspace
            key={currentCycle.id}
            cycleId={currentCycle.id}
            cycleOpen={cycleIsOpen}
            role={role}
            actorId={actorId}
            tasks={tasks}
            cycleActions={actions}
            aces={aces}
            territoryAceMap={data.territoryAceMap ?? {}}
            standardActivityCatalog={options}
            activityOptions={data.specificActivityCatalog ?? []}
            standardActivities={activities}
            canSaveStandardActivities={hasActivityChanges}
            toggleStandardActivity={toggle}
            saveStandardActivities={async () => {
              if (!currentCycle || !hasActivityChanges) return;
              setPending(true);
              setFeedback("");
              showResult(
                await updateCycle(currentCycle.id, {
                  nome: currentCycle.nome,
                  inicio: currentCycle.inicio ?? "",
                  fim: currentCycle.fim ?? "",
                  modalidades: activities,
                }),
              );
            }}
            territories={mappedTerritories}
            addCycleAction={(input) => saveAction(currentCycle.id, input)}
            createTask={createTask}
            submitTask={submitTask}
            reviewTask={reviewTask}
          />
        </div>
      ) : null}
    </div>
  );
}
