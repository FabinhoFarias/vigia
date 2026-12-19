"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageHeading, Panel } from "@/components/plataforma/dashboard-ui";
import type { PlanningResult } from "@/app/(dashboard)/planejamento/actions";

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
};

export function CyclePlanning({
  apiData,
  createCycle,
  updateCycle,
  publishCycle,
  addAction: saveAction,
}: {
  apiData?: unknown;
  createCycle: (input: CycleInput) => Promise<PlanningResult<unknown>>;
  updateCycle: (
    id: string,
    input: CycleInput,
  ) => Promise<PlanningResult<unknown>>;
  publishCycle: (id: string) => Promise<PlanningResult<unknown>>;
  addAction: (
    id: string,
    input: CycleActionInput,
  ) => Promise<PlanningResult<unknown>>;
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
            atividade?: string;
            activity?: string;
            territories?: string[];
            territoryIds?: string[];
            bairroId?: string;
          }>;
          activityCatalog?: string[];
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
  const year = data.year ?? new Date().getFullYear();
  const cycleIsOpen =
    currentCycle?.status === "ATIVO" || currentCycle?.status === "ABERTO";
  const municipalityName = data.municipality ?? "Prefeitura";
  const mappedTerritories = (data.territories ?? []).map((item) => ({
    id: item.id,
    name: item.name ?? item.nome ?? item.id,
  }));
  const [name, setName] = useState(currentCycle?.nome ?? "");
  const [start, setStart] = useState(currentCycle?.inicio ?? "");
  const [end, setEnd] = useState(currentCycle?.fim ?? "");
  const [activities, setActivities] = useState(currentCycle?.atividades ?? []);
  const [published, setPublished] = useState(currentCycle?.status === "ATIVO");
  const [actionName, setActionName] = useState("");
  const [actionActivity, setActionActivity] = useState(options[0] ?? "");
  const [actionTerritory, setActionTerritory] = useState("");
  const [newCycle, setNewCycle] = useState({ nome: "", inicio: "", fim: "" });
  const [newCycleActivities, setNewCycleActivities] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const [actions] = useState(() =>
    (data.actions ?? []).map((action) => ({
      name: action.nome ?? action.name ?? "Ação do ciclo",
      activity:
        action.atividade ?? action.activity ?? "Atividade não informada",
      territories:
        action.territories ??
        action.territoryIds ??
        (action.bairroId ? [action.bairroId] : []),
    })),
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
  const saveCycle = async () => {
    if (!currentCycle) return;
    setPending(true);
    setFeedback("");
    showResult(
      await updateCycle(currentCycle.id, {
        nome: name,
        inicio: start,
        fim: end,
        modalidades: activities,
      }),
    );
  };
  const publish = async () => {
    if (!currentCycle) return;
    setPending(true);
    setFeedback("");
    const result = await publishCycle(currentCycle.id);
    if (result.ok) setPublished(true);
    showResult(result);
  };
  const create = async () => {
    setPending(true);
    setFeedback("");
    const result = await createCycle({
      ...newCycle,
      modalidades: newCycleActivities,
    });
    setPending(false);
    setError(!result.ok);
    if (!result.ok) {
      setFeedback(result.message);
      return;
    }
    const cycle = result.data as { id?: string };
    setFeedback("Ciclo criado.");
    router.push(
      `/planejamento?ano=${year}${cycle.id ? `&ciclo=${encodeURIComponent(cycle.id)}` : ""}`,
    );
  };
  const addCycleAction = async () => {
    if (!currentCycle || !actionName.trim()) return;
    setPending(true);
    setFeedback("");
    showResult(
      await saveAction(currentCycle.id, {
        titulo: actionName.trim(),
        descricao: actionName.trim(),
        tipo: actionActivity || "AÇÃO",
        ...(actionTerritory ? { territorioId: actionTerritory } : {}),
      }),
    );
    setActionName("");
  };
  return (
    <div>
      <PageHeading
        eyebrow={`${municipalityName} · gestão operacional`}
        title="Planejamento por ciclo"
        description="Os seis ciclos bimestrais do ano já ficam disponíveis. Selecione um para consultar o planejamento e as ações registradas."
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
            const href = `/planejamento?ano=${year}&ciclo=${encodeURIComponent(cycle.id)}`;
            return (
              <Link
                key={cycle.id}
                href={href}
                aria-current={isSelected ? "page" : undefined}
                className={`flex min-h-32 items-start justify-between gap-3 rounded-lg border p-4 transition-colors ${
                  isSelected
                    ? "border-emerald-800 bg-emerald-50 shadow-sm"
                    : "border-slate-200 bg-white hover:border-emerald-700 hover:shadow-sm"
                }`}
              >
                <span className="min-w-0">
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
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    isOpen
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {isOpen ? "Aberto" : "Fechado"}
                </span>
              </Link>
            );
          })}
        </div>
      </Panel>
      <Panel
        title="Criar ciclo"
        description="Cadastre um ciclo operacional com período e atividades."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            aria-label="Nome do novo ciclo"
            placeholder="Nome do ciclo"
            value={newCycle.nome}
            onChange={(event) =>
              setNewCycle({ ...newCycle, nome: event.target.value })
            }
            className="min-h-10 border border-slate-300 px-3"
          />
          <input
            aria-label="Início do novo ciclo"
            type="date"
            value={newCycle.inicio}
            onChange={(event) =>
              setNewCycle({ ...newCycle, inicio: event.target.value })
            }
            className="min-h-10 border border-slate-300 px-3"
          />
          <input
            aria-label="Fim do novo ciclo"
            type="date"
            value={newCycle.fim}
            onChange={(event) =>
              setNewCycle({ ...newCycle, fim: event.target.value })
            }
            className="min-h-10 border border-slate-300 px-3"
          />
          <button
            type="button"
            disabled={
              pending ||
              !newCycle.nome.trim() ||
              !newCycle.inicio ||
              !newCycle.fim
            }
            onClick={create}
            className="min-h-10 bg-emerald-800 px-4 font-semibold text-white disabled:opacity-50"
          >
            {pending ? "Salvando..." : "Criar ciclo"}
          </button>
        </div>
        {options.length > 0 && (
          <fieldset className="mt-4 flex flex-wrap gap-4">
            <legend className="mb-2 text-sm font-semibold">
              Atividades do novo ciclo
            </legend>
            {options.map((activity) => (
              <label
                key={`novo-${activity}`}
                className="flex items-center gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={newCycleActivities.includes(activity)}
                  onChange={() =>
                    setNewCycleActivities((current) =>
                      current.includes(activity)
                        ? current.filter((item) => item !== activity)
                        : [...current, activity],
                    )
                  }
                  className="h-4 w-4 accent-emerald-800"
                />
                {activity}
              </label>
            ))}
          </fieldset>
        )}
      </Panel>
      {feedback && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-3 border p-3 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
        >
          {feedback}
        </p>
      )}
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel
          title={
            currentCycle
              ? `Planejamento: ${currentCycle.nome}`
              : "Planejamento do ciclo"
          }
          description={
            cycleIsOpen
              ? "Edite as atividades e ações do ciclo aberto."
              : "Ciclo fechado: os dados ficam disponíveis somente para consulta."
          }
        >
          <div className="space-y-4">
            <label className="block text-sm font-semibold text-slate-700">
              Nome
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={!cycleIsOpen}
                className="mt-1 min-h-10 w-full border border-slate-300 px-3 font-normal disabled:bg-slate-100 disabled:text-slate-500"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">
                Início
                <input
                  type="date"
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                  disabled={!cycleIsOpen}
                  className="mt-1 min-h-10 w-full border border-slate-300 px-3 font-normal disabled:bg-slate-100 disabled:text-slate-500"
                />
              </label>
              <label className="text-sm font-semibold text-slate-700">
                Fim
                <input
                  type="date"
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                  disabled={!cycleIsOpen}
                  className="mt-1 min-h-10 w-full border border-slate-300 px-3 font-normal disabled:bg-slate-100 disabled:text-slate-500"
                />
              </label>
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-700">
                Atividades deste ciclo
              </p>
              <div className="space-y-2">
                {options.map((activity) => (
                  <label
                    key={activity}
                    className="flex items-center gap-2 border border-slate-200 bg-slate-50 p-3 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={activities.includes(activity)}
                      onChange={() => toggle(activity)}
                      disabled={!cycleIsOpen}
                      className="h-4 w-4 accent-emerald-800"
                    />
                    {activity}
                  </label>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={saveCycle}
              disabled={!cycleIsOpen || pending}
              className="min-h-10 w-full border border-emerald-800 px-4 text-sm font-semibold text-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? "Salvando..." : "Salvar alterações do ciclo"}
            </button>
            <button
              type="button"
              onClick={publish}
              disabled={!cycleIsOpen || pending}
              className="min-h-10 w-full bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {!cycleIsOpen
                ? "Ciclo fechado — somente leitura"
                : published
                  ? "Ciclo publicado para os ACEs"
                  : "Publicar ciclo"}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <span>
                {published ? "Ciclo publicado" : "Revisão antes da publicação"}
              </span>
              <span>
                {start} a {end} · {activities.length} atividades ·{" "}
                {mappedTerritories.length} territórios
              </span>
            </div>
          </div>
        </Panel>

        <Panel
          title="Ações específicas por bairro"
          description="Direcione uma ação a um território dentro deste ciclo."
        >
          <div className="space-y-3">
            <select
              value={actionActivity}
              onChange={(event) => setActionActivity(event.target.value)}
              disabled={!cycleIsOpen}
              className="min-h-10 w-full border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
            >
              {options.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <textarea
              value={actionName}
              onChange={(event) => setActionName(event.target.value)}
              placeholder="Descreva o que deve ser feito neste bairro. Ex.: realizar mutirão de recuperação nos imóveis pendentes."
              disabled={!cycleIsOpen}
              rows={3}
              className="w-full resize-y border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
            <select
              value={actionTerritory}
              onChange={(event) => setActionTerritory(event.target.value)}
              disabled={!cycleIsOpen}
              className="min-h-10 w-full border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Sem território específico</option>
              {mappedTerritories.map((territory) => (
                <option key={territory.id} value={territory.id}>
                  {territory.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addCycleAction}
              disabled={!cycleIsOpen || !actionName.trim() || pending}
              className="min-h-9 w-full border border-emerald-800 px-3 text-xs font-semibold text-emerald-800 enabled:hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pending ? "Salvando..." : "Adicionar ação ao ciclo"}
            </button>
          </div>
          <div className="mt-5 border-t border-slate-200 pt-4">
            <p className="mb-2 text-sm font-semibold text-slate-700">
              Ações cadastradas ({actions.length})
            </p>
            {actions.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nenhuma ação específica criada ainda.
              </p>
            ) : (
              <div className="space-y-2">
                {actions.map((action, index) => (
                  <div
                    key={`${action.name}-${index}`}
                    className="border border-emerald-200 bg-emerald-50 p-3"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {action.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {action.activity} · {action.territories.join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
