"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MetricCard,
  PageHeading,
  Panel,
} from "@/components/plataforma/dashboard-ui";
import { PermissionGate } from "@/components/identidade/permission-gate";
import { useRole } from "@/components/identidade/rbac-context";
import {
  ManagerOperationsDashboard,
  type ManagerDashboardData,
} from "@/components/vigilancia/manager-operations-dashboard";

type SortKey = "incidenceProbability" | "forecastCases" | "name" | "vectorFoci";

const periodOptions = [
  { weeks: 2, label: "Próximas 2 semanas" },
  { weeks: 3, label: "Próximas 3 semanas" },
  { weeks: 4, label: "Próximas 4 semanas" },
];

const sortOptions: { value: SortKey; label: string }[] = [
  { value: "incidenceProbability", label: "Maior probabilidade de incidência" },
  { value: "forecastCases", label: "Maior quantidade de casos previstos" },
  { value: "name", label: "Ordem alfabética" },
  { value: "vectorFoci", label: "Maior volume de focos" },
];

function projectedCasesFor(
  neighborhood: DashboardNeighborhood,
  weeks: number,
  condition: string,
) {
  const conditionFactor =
    condition === "Zika"
      ? 0.12
      : condition === "Chikungunya"
        ? 0.25
        : condition === "Dengue"
          ? 0.8
          : 1;
  return Math.round(
    ((neighborhood.forecastCases * weeks) / 4) * conditionFactor,
  );
}

type DashboardNeighborhood = ManagerDashboardData["neighborhoods"][number];

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value);
}

function dashboardRiskColor(risk: DashboardNeighborhood["risk"]) {
  return {
    foreground:
      risk === "Crítico" || risk === "Alto"
        ? "#b91c1c"
        : risk === "Médio"
          ? "#b45309"
          : "#047857",
    background:
      risk === "Crítico" || risk === "Alto"
        ? "#fee2e2"
        : risk === "Médio"
          ? "#fef3c7"
          : "#d1fae5",
  };
}

function DashboardRiskBadge({ risk }: { risk: DashboardNeighborhood["risk"] }) {
  const colors = dashboardRiskColor(risk);
  return (
    <span
      className="inline-flex items-center gap-2 px-2.5 py-1 text-xs font-semibold"
      style={{ color: colors.foreground, backgroundColor: colors.background }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: colors.foreground }}
      />
      {risk}
    </span>
  );
}

function recommendationsFor(neighborhood: DashboardNeighborhood) {
  return neighborhood.risk === "Crítico" || neighborhood.risk === "Alto"
    ? [
        "Priorizar visitas de campo",
        "Revisar focos e imóveis pendentes",
        "Validar dados com a vigilância municipal",
      ]
    : ["Manter monitoramento territorial", "Reforçar orientação preventiva"];
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

export function OverviewDashboard({
  managerData,
}: {
  managerData: ManagerDashboardData;
}) {
  const role = useRole();
  const { municipality, neighborhoods } = managerData;
  const [period, setPeriod] = useState(4);
  const [condition, setCondition] = useState("Todos");
  const [sortKey, setSortKey] = useState<SortKey>("incidenceProbability");
  const [neighborhoodSearch, setNeighborhoodSearch] = useState("");
  const [view, setView] = useState<"grid" | "table">("grid");
  const [selectedNeighborhood, setSelectedNeighborhood] =
    useState<DashboardNeighborhood | null>(null);

  const normalizedSearch = normalizeSearchText(neighborhoodSearch.trim());
  const sortedNeighborhoods = useMemo(
    () =>
      [...neighborhoods]
        .filter((item) =>
          normalizeSearchText(item.name).includes(normalizedSearch),
        )
        .sort((left, right) => {
          if (sortKey === "name")
            return left.name.localeCompare(right.name, "pt-BR");
          return Number(right[sortKey]) - Number(left[sortKey]);
        }),
    [neighborhoods, normalizedSearch, sortKey],
  );

  const projectedCases = neighborhoods.reduce(
    (total, item) => total + projectedCasesFor(item, period, condition),
    0,
  );
  const priorityCount = neighborhoods.filter(
    (item) => item.risk === "Crítico" || item.risk === "Alto",
  ).length;
  const criticalCount = neighborhoods.filter(
    (item) => item.risk === "Crítico",
  ).length;
  const totalPopulation = neighborhoods.reduce(
    (total, item) => total + Math.max(0, Number(item.population) || 0),
    0,
  );
  const totalNotifications = neighborhoods.reduce(
    (total, item) => total + Math.max(0, Number(item.suspectedCases) || 0),
    0,
  );
  const notificationRate = totalPopulation
    ? (totalNotifications / totalPopulation) * 100_000
    : 0;
  const coverageVisited = Math.max(
    0,
    Number(
      managerData.coverage.visitadosMunicipais ??
        managerData.coverage.visitados ??
        0,
    ) || 0,
  );
  const coverageTotal = Math.max(
    0,
    Number(
      managerData.coverage.totalImoveisMunicipais ??
        managerData.coverage.atribuidos ??
        managerData.propertiesTotal,
    ) || 0,
  );
  const coveragePercent = coverageTotal
    ? Math.round((coverageVisited / coverageTotal) * 100)
    : 0;

  const municipalityNotice = managerData.municipalityIdentityUnavailable ? (
    <p
      role="status"
      className="mb-4 rounded-[var(--radius-default)] border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
    >
      Não foi possível carregar o nome oficial da prefeitura. Os indicadores
      operacionais continuam disponíveis; tente atualizar a página mais tarde.
    </p>
  ) : null;

  if (role === "AGENTE_CAMPO")
    return (
      <>
        {municipalityNotice}
        <FieldPortal data={managerData} role={role} />
      </>
    );
  if (role === "PROFISSIONAL_APS")
    return (
      <>
        {municipalityNotice}
        <ApsPortal neighborhoods={neighborhoods} />
      </>
    );
  if (role === "GESTOR")
    return (
      <>
        {municipalityNotice}
        <ManagerOperationsDashboard apiData={managerData} />
      </>
    );

  return (
    <div>
      {municipalityNotice}
      <PageHeading
        eyebrow={`${municipality.prefeitura} · Vigilância epidemiológica`}
        title="Visão geral e painel de bairros"
        description="Acompanhe a projeção municipal por território e priorize ações de prevenção e controle vetorial."
        action={
          <PermissionGate permission="ingestion:manage">
            <Link
              href="/ingestao"
              className="inline-flex min-h-10 items-center bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              Importar planilha
            </Link>
          </PermissionGate>
        }
      />

      <section
        aria-label="Filtros do painel"
        className="mb-5 grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr_1fr]"
      >
        <div>
          <label
            htmlFor="projection-period"
            className="mb-1.5 block text-xs font-medium text-slate-600"
          >
            Período / semana epidemiológica
          </label>
          <select
            id="projection-period"
            value={period}
            onChange={(event) => setPeriod(Number(event.target.value))}
            className="min-h-10 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20"
          >
            {periodOptions.map((option) => (
              <option key={option.weeks} value={option.weeks}>
                {option.label} · SE 42–{41 + option.weeks}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            htmlFor="condition-filter"
            className="mb-1.5 block text-xs font-medium text-slate-600"
          >
            Agravo
          </label>
          <select
            id="condition-filter"
            value={condition}
            onChange={(event) => setCondition(event.target.value)}
            className="min-h-10 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20"
          >
            <option>Todos</option>
            <option>Dengue</option>
            <option>Zika</option>
            <option>Chikungunya</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="neighborhood-search"
            className="mb-1.5 block text-xs font-medium text-slate-600"
          >
            Buscar bairro
          </label>
          <input
            id="neighborhood-search"
            type="search"
            list="neighborhood-options"
            value={neighborhoodSearch}
            onChange={(event) => setNeighborhoodSearch(event.target.value)}
            placeholder="Digite ou selecione"
            className="min-h-10 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20"
          />
          <datalist id="neighborhood-options">
            {neighborhoods.map((item) => (
              <option key={item.id} value={item.name} />
            ))}
          </datalist>
        </div>
        <div>
          <label
            htmlFor="neighborhood-sort"
            className="mb-1.5 block text-xs font-medium text-slate-600"
          >
            Ordenar bairros por
          </label>
          <select
            id="neighborhood-sort"
            value={sortKey}
            onChange={(event) => setSortKey(event.target.value as SortKey)}
            className="min-h-10 w-full border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20"
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section
        aria-label="Indicadores municipais"
        className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Casos previstos no município"
          value={formatNumber(projectedCases)}
          detail={`${condition} · horizonte de ${period} semanas`}
          trend={`SE 42–${41 + period}`}
        />
        <MetricCard
          label="Bairros em risco alto ou crítico"
          value={`${priorityCount} de ${neighborhoods.length}`}
          detail="Prioridade para resposta territorial"
          trend={`${criticalCount} críticos`}
        />
        <MetricCard
          label="Taxa de notificação atual"
          value={notificationRate.toLocaleString("pt-BR", {
            maximumFractionDigits: 1,
          })}
          detail={`por 100 mil hab. · ${formatNumber(totalNotifications)} notificações registradas`}
        />
        <MetricCard
          label="Cobertura das visitas de campo"
          value={`${coveragePercent}%`}
          detail={`${formatNumber(coverageVisited)} imóveis visitados de ${formatNumber(coverageTotal)} no ciclo`}
        />
      </section>

      <Panel
        title="Ranking de risco por bairro"
        description={`${municipality.prefeitura} · ${normalizedSearch ? `${sortedNeighborhoods.length} de ${neighborhoods.length}` : neighborhoods.length} bairros · projeção para ${period} semanas`}
        action={
          <div
            className="flex items-center gap-1 border border-slate-200 p-1"
            aria-label="Modo de visualização"
          >
            <button
              type="button"
              aria-pressed={view === "grid"}
              onClick={() => setView("grid")}
              className={`min-h-8 px-3 text-xs font-medium ${view === "grid" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              Cards
            </button>
            <button
              type="button"
              aria-pressed={view === "table"}
              onClick={() => setView("table")}
              className={`min-h-8 px-3 text-xs font-medium ${view === "table" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              Tabela
            </button>
          </div>
        }
      >
        {sortedNeighborhoods.length === 0 ? (
          <p
            role="status"
            className="border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600"
          >
            Nenhum bairro encontrado para “{neighborhoodSearch}”.
          </p>
        ) : view === "grid" ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sortedNeighborhoods.map((item, index) => (
              <NeighborhoodCard
                key={item.id}
                neighborhood={item}
                weeks={period}
                condition={condition}
                rank={index + 1}
                onDetails={() => setSelectedNeighborhood(item)}
              />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="py-3 pr-4 font-semibold">Bairro</th>
                  <th className="py-3 pr-4 font-semibold">
                    Distrito sanitário
                  </th>
                  <th className="py-3 pr-4 font-semibold">
                    Probabilidade de surto
                  </th>
                  <th className="py-3 pr-4 font-semibold">Casos previstos</th>
                  <th className="py-3 pr-4 font-semibold">Atendimentos APS</th>
                  <th className="py-3 pr-4 font-semibold">
                    Risco vetorial · LIRAa/LIA
                  </th>
                  <th className="py-3 font-semibold">Ação recomendada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedNeighborhoods.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3.5 pr-4 font-semibold text-slate-900">
                      {item.name}
                    </td>
                    <td className="py-3.5 pr-4 text-slate-600">
                      {item.district}
                    </td>
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-2">
                        <DashboardRiskBadge risk={item.risk} />
                        <span className="text-xs text-slate-600">
                          {item.incidenceProbability}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 pr-4 font-medium text-slate-800">
                      {formatNumber(projectedCasesFor(item, period, condition))}
                    </td>
                    <td className="py-3.5 pr-4 text-slate-600">
                      {item.apsCases} · {item.apsStatus}
                    </td>
                    <td className="py-3.5 pr-4 text-slate-600">
                      {item.vectorFoci.toFixed(1)}% focos
                    </td>
                    <td className="py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedNeighborhood(item)}
                        className="text-left text-xs font-semibold text-blue-800 hover:underline"
                      >
                        Ver recomendações
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {selectedNeighborhood && (
        <RecommendationsDrawer
          neighborhood={selectedNeighborhood}
          weeks={period}
          condition={condition}
          onClose={() => setSelectedNeighborhood(null)}
        />
      )}
    </div>
  );
}

function NeighborhoodCard({
  neighborhood,
  weeks,
  condition,
  rank,
  onDetails,
}: {
  neighborhood: DashboardNeighborhood;
  weeks: number;
  condition: string;
  rank: number;
  onDetails: () => void;
}) {
  const colors = dashboardRiskColor(neighborhood.risk);
  const cases = projectedCasesFor(neighborhood, weeks, condition);

  return (
    <article className="border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center bg-slate-100 text-xs font-semibold text-slate-600">
            #{rank}
          </span>
          <div>
            <h3 className="font-semibold text-slate-950">
              {neighborhood.name}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {neighborhood.district}
            </p>
          </div>
        </div>
        <DashboardRiskBadge risk={neighborhood.risk} />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 border-y border-slate-100 py-3">
        <div>
          <p className="text-[10px] leading-4 text-slate-500">Probabilidade</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {neighborhood.incidenceProbability}%
          </p>
        </div>
        <div>
          <p className="text-[10px] leading-4 text-slate-500">
            Casos · {weeks} sem.
          </p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {formatNumber(cases)}
          </p>
        </div>
        <div>
          <p className="text-[10px] leading-4 text-slate-500">Focos ativos</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {neighborhood.vectorFoci.toFixed(1)}%
          </p>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1.5 flex justify-between text-[10px] text-slate-500">
          <span>Probabilidade estimada</span>
          <span>{neighborhood.incidenceProbability}%</span>
        </div>
        <div
          className="h-2 w-full bg-slate-100"
          role="progressbar"
          aria-label={`Probabilidade de incidência em ${neighborhood.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={neighborhood.incidenceProbability}
        >
          <div
            className="h-full"
            style={{
              width: `${neighborhood.incidenceProbability}%`,
              backgroundColor: colors.foreground,
            }}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={onDetails}
        className="mt-4 min-h-10 w-full border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
      >
        Ver detalhes e recomendações
      </button>
    </article>
  );
}

function RecommendationsDrawer({
  neighborhood,
  weeks,
  condition,
  onClose,
}: {
  neighborhood: DashboardNeighborhood;
  weeks: number;
  condition: string;
  onClose: () => void;
}) {
  const [planCreated, setPlanCreated] = useState(false);

  return (
    <div
      className="fixed inset-0 z-[300] flex justify-end bg-slate-950/30"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="recommendations-title"
        className="h-full w-full max-w-lg overflow-y-auto border-l border-slate-200 bg-white p-5 sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              Detalhes territoriais
            </p>
            <h2
              id="recommendations-title"
              className="mt-2 text-2xl font-bold text-slate-950"
            >
              {neighborhood.name}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {neighborhood.district}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar recomendações"
            className="grid h-9 w-9 place-items-center border border-slate-200 text-lg text-slate-600 hover:bg-slate-50"
          >
            ×
          </button>
        </div>
        <div className="mt-5 flex items-center justify-between gap-3 border-y border-slate-100 py-4">
          <div>
            <p className="text-xs text-slate-500">Nível de risco</p>
            <div className="mt-1">
              <DashboardRiskBadge risk={neighborhood.risk} />
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Probabilidade projetada</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {neighborhood.incidenceProbability}%
            </p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4">
          <div className="bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">População</dt>
            <dd className="mt-1 font-semibold">
              {formatNumber(neighborhood.population)}
            </dd>
          </div>
          <div className="bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">
              Casos previstos · {weeks} semanas
            </dt>
            <dd className="mt-1 font-semibold">
              {formatNumber(projectedCasesFor(neighborhood, weeks, condition))}{" "}
              · {condition}
            </dd>
          </div>
          <div className="bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Focos vetoriais</dt>
            <dd className="mt-1 font-semibold">
              {neighborhood.vectorFoci.toFixed(1)}% · LIRAa/LIA
            </dd>
          </div>
          <div className="bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Atendimentos APS</dt>
            <dd className="mt-1 font-semibold">
              {neighborhood.apsCases} · {neighborhood.apsStatus}
            </dd>
          </div>
        </dl>
        <h3 className="mt-7 text-sm font-semibold text-slate-900">
          Recomendações operacionais
        </h3>
        <ol className="mt-3 space-y-4">
          {recommendationsFor(neighborhood).map((recommendation, index) => (
            <li key={recommendation} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center bg-blue-50 text-xs font-semibold text-blue-800">
                {index + 1}
              </span>
              <p className="text-sm leading-6 text-slate-700">
                {recommendation}
              </p>
            </li>
          ))}
        </ol>
        <PermissionGate permission="routes:approve">
          <button
            type="button"
            onClick={() => setPlanCreated(true)}
            className="mt-6 min-h-11 w-full bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            {planCreated ? "Plano de ação registrado" : "Aprovar plano de ação"}
          </button>
          {planCreated && (
            <p
              role="status"
              className="mt-2 text-center text-xs text-slate-600"
            >
              Plano demonstrativo aprovado para {neighborhood.name}.
            </p>
          )}
        </PermissionGate>
        <p className="mt-4 text-center text-[11px] text-slate-500">
          Recomendações automatizadas · validar com a vigilância municipal
        </p>
      </aside>
    </div>
  );
}

function FieldPortal({
  data,
  role,
}: {
  data: ManagerDashboardData;
  role: string;
}) {
  const router = useRouter();
  const [routeStarted, setRouteStarted] = useState(false);
  const selectedCycle = data.cycles.find((cycle) => cycle.id === data.cycleId);
  const reportDates = data.dailyReport.dates.filter(
    (date) =>
      (!selectedCycle?.inicio || date >= selectedCycle.inicio) &&
      (!selectedCycle?.fim || date <= selectedCycle.fim),
  );
  const fallbackDate = reportDates.at(-1) ?? "";
  const [reportDate, setReportDate] = useState(fallbackDate);
  const [reportCycleId, setReportCycleId] = useState(data.cycleId);
  const activeReportCycle = data.cycles.find(
    (cycle) => cycle.id === reportCycleId,
  );
  const [reportAceId, setReportAceId] = useState("");
  const reportFilters = new URLSearchParams();
  if (reportDate) reportFilters.set("data", reportDate);
  if (reportCycleId) reportFilters.set("cicloId", reportCycleId);
  if (role !== "AGENTE_CAMPO" && reportAceId)
    reportFilters.set("aceId", reportAceId);
  const reportQuery = reportFilters.toString();
  const reportUrl = (path: string) =>
    reportQuery ? `${path}?${reportQuery}` : path;
  const dailyReportUrl = reportUrl(
    "/relatorios/resumo-diario-servico-antivetorial.html",
  );
  const fieldSummaryUrl = reportUrl(
    "/relatorios/resumo-trabalho-campo-laboratorio.html",
  );
  const assignedNeighborhood = data.neighborhoods[0];
  const sent = data.fieldSummary.received;
  const pending = data.fieldSummary.pending;

  return (
    <div>
      <PageHeading
        eyebrow="Área do agente · Lagoa de Itaenga, PE"
        title="Minha rota de campo"
        description="Acompanhe as visitas atribuídas à sua microárea e os alertas que precisam de verificação."
      />
      <section
        aria-label="Estatísticas do setor"
        className="mb-5 grid gap-3 sm:grid-cols-3"
      >
        <Panel title="Imóveis atribuídos" description="Percurso demonstrativo">
          <p className="text-3xl font-bold text-slate-950">
            {data.fieldSummary.assigned}
          </p>
        </Panel>
        <Panel title="Visitas recebidas" description="Registros sincronizados">
          <p className="text-3xl font-bold text-brand-primary-ink">{sent}</p>
        </Panel>
        <Panel title="Envios pendentes" description="Aguardando sincronização">
          <p className="text-3xl font-bold text-amber-700">{pending}</p>
        </Panel>
      </section>
      <section className="mb-5 border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold text-slate-950">
          Relatórios de campo
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Selecione um dia para consolidar as fichas dos imóveis visitados e
          visualizar o registro diário preenchido.
        </p>
        <div className="mt-4 grid max-w-4xl gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-slate-700">
            Data do trabalho de campo
            <input
              type="date"
              value={reportDate}
              min={activeReportCycle?.inicio || undefined}
              max={activeReportCycle?.fim || undefined}
              onChange={(event) => {
                const nextDate = event.target.value;
                if (
                  activeReportCycle &&
                  ((activeReportCycle.inicio &&
                    nextDate < activeReportCycle.inicio) ||
                    (activeReportCycle.fim && nextDate > activeReportCycle.fim))
                ) {
                  return;
                }
                setReportDate(nextDate);
              }}
              className="mt-1 h-10 w-full border border-slate-300 bg-white px-3 text-sm font-normal"
            />
            {reportDates.length > 0 && (
              <span className="mt-1 block font-normal text-slate-500">
                {reportDates.length} data(s) com registros na API
              </span>
            )}
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Ciclo
            <select
              value={reportCycleId}
              onChange={(event) => {
                const nextCycleId = event.target.value;
                setReportCycleId(nextCycleId);
                setReportDate("");
                router.replace(
                  `/painel?cicloId=${encodeURIComponent(nextCycleId)}`,
                );
              }}
              className="mt-1 h-10 w-full border border-slate-300 bg-white px-3 text-sm font-normal"
            >
              {data.cycles.map((cycle) => (
                <option key={cycle.id} value={cycle.id}>
                  {cycle.nome}
                </option>
              ))}
            </select>
          </label>
          {role !== "AGENTE_CAMPO" && (
            <label className="text-xs font-semibold text-slate-700">
              ACE
              <select
                value={reportAceId}
                onChange={(event) => setReportAceId(event.target.value)}
                className="mt-1 h-10 w-full border border-slate-300 bg-white px-3 text-sm font-normal"
              >
                <option value="">Todos os ACEs</option>
                {data.aces.map((ace) => (
                  <option key={ace.id} value={ace.id}>
                    {ace.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <a
            href={dailyReportUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            Registro diário
          </a>
          <a
            href={fieldSummaryUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center border border-brand-primary px-4 text-sm font-semibold text-brand-primary hover:bg-brand-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            Campo e laboratório
          </a>
        </div>
        <details className="mt-4 border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">
            Pré-visualizar registro diário
          </summary>
          <iframe
            key={dailyReportUrl}
            title="Pré-visualização do registro diário do ACE"
            src={dailyReportUrl}
            loading="lazy"
            className="mt-3 h-[700px] w-full border border-slate-300 bg-white"
          />
        </details>
        <details className="mt-3 border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">
            Pré-visualizar resumo de campo e laboratório
          </summary>
          <iframe
            key={fieldSummaryUrl}
            title="Pré-visualização do resumo de campo e laboratório"
            src={fieldSummaryUrl}
            loading="lazy"
            className="mt-3 h-[700px] w-full border border-slate-300 bg-white"
          />
        </details>
      </section>
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <Panel
          title="Rota de hoje"
          description="Centro · Microárea 04 · Lagoa de Itaenga"
        >
          <p className="text-sm font-semibold text-slate-900">
            12 imóveis prioritários
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Quadras 12 a 18 · vistoria de focos e orientação aos moradores
          </p>
          <p className="mt-3 text-xs text-slate-500">
            Última sincronização · hoje às 07:48
          </p>
          <button
            type="button"
            onClick={() => setRouteStarted((started) => !started)}
            className="mt-5 min-h-11 bg-brand-primary px-4 text-sm font-semibold text-brand-primary-contrast hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            {routeStarted
              ? "Rota em andamento · registrar visita"
              : "Iniciar rota"}
          </button>
          {routeStarted && (
            <p role="status" className="mt-3 text-xs text-slate-600">
              Rota iniciada. O registro de visitas ficará disponível no
              aplicativo móvel.
            </p>
          )}
        </Panel>
        <Panel
          title="Alerta da microárea"
          description="Vigilância municipal · projeção para SE 42–45"
        >
          <DashboardRiskBadge risk={assignedNeighborhood.risk} />
          <p className="mt-4 text-sm font-semibold text-slate-900">
            Aumento de notificações suspeitas no Centro
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Verificar recipientes com água parada nas quadras prioritárias e
            orientar moradores a procurar a UBS em caso de febre.
          </p>
        </Panel>
      </section>
    </div>
  );
}

function ApsPortal({
  neighborhoods,
}: {
  neighborhoods: ManagerDashboardData["neighborhoods"];
}) {
  const priorityNeighborhoods = neighborhoods.filter(
    (item) => item.risk === "Alto" || item.risk === "Crítico",
  );

  return (
    <div>
      <PageHeading
        eyebrow="Atenção Primária · Lagoa de Itaenga, PE"
        title="Alertas da unidade de saúde"
        description="Sinais de síndromes febris e alertas territoriais para apoiar a triagem e a notificação pela equipe da UBS."
      />
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.85fr)]">
        <Panel
          title="Atenção na área de referência"
          description="Resumo de sinais de vigilância e atendimentos recentes"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <MetricCard
              label="Atendimentos febris · 7 dias"
              value="38"
              detail="Síndromes febris/gripais registradas"
              trend="+12% na semana"
            />
            <MetricCard
              label="Notificações pendentes"
              value="6"
              detail="Verificar completude e encaminhamento"
            />
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-600">
            Siga o protocolo municipal para avaliação clínica e notificação de
            casos suspeitos.
          </p>
        </Panel>
        <Panel
          title="Bairros em alerta"
          description="Territórios com risco alto ou crítico no município"
        >
          <ul className="divide-y divide-slate-100">
            {priorityNeighborhoods.map((neighborhood) => (
              <li
                key={neighborhood.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span>
                  <span className="block text-sm font-semibold text-slate-900">
                    {neighborhood.name}
                  </span>
                  <span className="text-xs text-slate-500">
                    {neighborhood.suspectedCases} casos suspeitos ·{" "}
                    {neighborhood.ratePer100k}/100 mil hab.
                  </span>
                </span>
                <DashboardRiskBadge risk={neighborhood.risk} />
              </li>
            ))}
          </ul>
        </Panel>
      </section>
    </div>
  );
}
