import { OverviewDashboard } from "@/components/vigilancia/overview-dashboard";
import type { ManagerDashboardData } from "@/components/vigilancia/manager-operations-dashboard";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import { apiServices } from "@/app/api/services";
import type { MunicipalContextDTO } from "@/app/api/contracts";
import { redirect } from "next/navigation";

export const instant = false;

type ApiTerritory = Omit<
  ManagerDashboardData["neighborhoods"][number],
  "name"
> & {
  name?: string;
  nome?: string;
  zona?: string;
};
type ApiCoverageTerritory = ManagerDashboardData["territories"][number] & {
  nome?: string;
  zona?: string;
  atribuidos?: number;
  visitados?: number;
  pendentes?: number;
};
type ApiAce = ManagerDashboardData["aces"][number] & {
  atribuidos?: number;
  visitados?: number;
  pendentes?: number;
  historial?: Record<string, unknown>;
  visitasRealizadas?: number;
};
type ApiCoverage = ManagerDashboardData["coverage"] & {
  visitasRealizadas?: number;
};
type ApiBlock = ManagerDashboardData["blocks"][number];

async function dashboardRequest<T>(resource: string, request: Promise<T>) {
  try {
    return await request;
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "dashboard_data_fetch_failed",
        resource,
        status: error instanceof ApiServerFetchError ? error.status : undefined,
        failureType:
          error instanceof ApiServerFetchError
            ? "api_response"
            : "request_failed",
      }),
    );
    throw error;
  }
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ cicloId?: string }>;
}) {
  const query = await searchParams;
  let cycles: Array<Record<string, unknown>>;
  try {
    cycles = await dashboardRequest(
      "planning_cycles",
      apiServerFetch<Array<Record<string, unknown>>>("/v1/planejamento/ciclos"),
    );
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fpainel&sessao=expirada");
    throw error;
  }
  const activeCycle = cycles.find((cycle) => cycle.status === "ATIVO");
  const cicloId = query.cicloId ?? String(activeCycle?.id ?? "");
  const cycleQuery = cicloId ? `?cicloId=${encodeURIComponent(cicloId)}` : "";

  // Cada indicador vem do endpoint agregado; o painel não baixa a lista inteira
  // de imóveis para recalcular totais incompletos no servidor do Next.
  const readOptions = {
    cache: "force-cache" as const,
    next: { revalidate: 1800, tags: cicloId ? [`vigia:ciclo:${cicloId}`] : [] },
  };
  let municipalContext: MunicipalContextDTO | undefined;
  let municipalContextUnavailable = false;
  try {
    municipalContext = await apiServices.municipalContext();
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fpainel&sessao=expirada");
    municipalContextUnavailable = true;
  }

  let dashboardData: [
    ApiCoverage,
    ApiCoverageTerritory[],
    ApiAce[],
    ApiBlock[],
    ApiTerritory[],
    Record<string, unknown>,
    Array<Record<string, unknown>>,
    Array<Record<string, unknown>>,
    Array<Record<string, unknown>>,
  ];
  try {
    dashboardData = await Promise.all([
      dashboardRequest(
        "coverage",
        apiServerFetch<ApiCoverage>(`/v1/cobertura${cycleQuery}`, readOptions),
      ),
      dashboardRequest(
        "territory_coverage",
        apiServerFetch<ApiCoverageTerritory[]>(
          `/v1/cobertura/territorios${cycleQuery}`,
          readOptions,
        ),
      ),
      dashboardRequest(
        "ace_coverage",
        apiServerFetch<ApiAce[]>(`/v1/cobertura/aces${cycleQuery}`),
      ),
      dashboardRequest(
        "blocks",
        apiServerFetch<ApiBlock[]>(`/v1/quarteiroes${cycleQuery}`, readOptions),
      ),
      dashboardRequest(
        "territories",
        apiServerFetch<ApiTerritory[]>("/v1/territorios", readOptions),
      ),
      dashboardRequest(
        "daily_report",
        apiServerFetch<Record<string, unknown>>(
          `/v1/relatorios/diario${cycleQuery}`,
          readOptions,
        ),
      ),
      dashboardRequest(
        "visits",
        apiServerFetch<Array<Record<string, unknown>>>(
          `/v1/visitas${cycleQuery}`,
        ),
      ),
      dashboardRequest(
        "synchronizations",
        apiServerFetch<Array<Record<string, unknown>>>(
          "/v1/sincronizacao",
          readOptions,
        ),
      ),
      dashboardRequest(
        "returns",
        apiServerFetch<Array<Record<string, unknown>>>(
          `/v1/retornos${cycleQuery}`,
        ),
      ),
    ]);
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fpainel&sessao=expirada");
    throw error;
  }
  const [
    coverage,
    territories,
    aces,
    blocks,
    neighborhoodCatalog,
    dailyReport,
    visits,
    synchronizations,
    returns,
  ] = dashboardData;

  const uniqueVisitedPropertyIds = new Set(
    visits.map((visit) => String(visit.imovelId ?? "")).filter(Boolean),
  );
  const statusCounts = visits.reduce<ManagerDashboardData["statusCounts"]>(
    (counts, visit) => {
      const access = String(visit.acesso ?? "");
      if (access === "RECUSA") counts.recusa += 1;
      else if (access === "FECHADO") counts.fechado += 1;
      return counts;
    },
    {
      realizado: Number(
        coverage.visitasRealizadas ??
          visits.filter((visit) => visit.acesso === "REALIZADO").length,
      ),
      recusa: 0,
      fechado: 0,
      semVisita: Math.max(
        0,
        Number(coverage.atribuidos ?? 0) - uniqueVisitedPropertyIds.size,
      ),
      retornos: returns.length,
    },
  );

  const aceHistories: ManagerDashboardData["aceHistories"] = Object.fromEntries(
    aces.map((ace) => [ace.id, ace.historial ?? {}]),
  );

  const territoryRows: ManagerDashboardData["territories"] = territories.map(
    (territory) => ({
      id: territory.id,
      name: territory.name ?? territory.nome ?? territory.id,
      district: territory.district ?? territory.zona,
      properties: Number(territory.atribuidos ?? 0),
      visited: Number(territory.visitados ?? 0),
      cobertura: Number(territory.cobertura ?? 0),
    }),
  );
  const neighborhoods: ManagerDashboardData["neighborhoods"] =
    neighborhoodCatalog.map((territory) => {
      return {
        id: territory.id,
        name: territory.name ?? territory.nome ?? territory.id,
        district: territory.zona ?? territory.district ?? "",
        population: Number(territory.population ?? 0),
        suspectedCases: Number(territory.suspectedCases ?? 0),
        forecastCases: Number(territory.forecastCases ?? 0),
        ratePer100k: Number(territory.ratePer100k ?? 0),
        incidenceProbability: Number(territory.incidenceProbability ?? 0),
        risk: territory.risk,
        vectorFoci: Number(territory.vectorFoci ?? 0),
        apsCases: Number(territory.apsCases ?? 0),
        apsStatus: territory.apsStatus ?? "",
      };
    });
  const apiData: ManagerDashboardData = {
    coverage,
    territories: territoryRows,
    aces: aces.map((ace) => ({
      ...ace,
      assigned: Number(ace.atribuidos ?? 0),
      visited: Number(ace.visitados ?? 0),
      pending: Number(ace.pendentes ?? 0),
      realizedVisits: Number(ace.visitasRealizadas ?? 0),
    })),
    blocks,
    propertiesTotal: Number(coverage.atribuidos ?? 0),
    municipality: {
      name:
        municipalContext?.municipio ?? "Identificação municipal indisponível",
      state: municipalContext?.state ?? "—",
      prefeitura:
        municipalContext?.municipio ?? "Identificação municipal indisponível",
    },
    municipalityIdentityUnavailable: municipalContextUnavailable,
    neighborhoods,
    dailyReport: {
      dates: Array.isArray(dailyReport.datasDisponiveis)
        ? dailyReport.datasDisponiveis.map(String)
        : dailyReport.data
          ? [String(dailyReport.data)]
          : [],
      latest: {
        visitas: Number(dailyReport.visitas ?? 0),
        retornos: Number(dailyReport.retornos ?? 0),
        amostras: Number(dailyReport.amostras ?? 0),
      },
    },
    fieldSummary: {
      assigned: Number(coverage.atribuidos ?? 0),
      received: synchronizations.length,
      pending: Number(coverage.pendentes ?? 0),
    },
    statusCounts,
    managerObservations: visits.flatMap((visit) => {
      const formulario = visit.formulario as
        | Record<string, unknown>
        | undefined;
      const observation = String(formulario?.observacoes ?? "").trim();
      if (!observation) return [];
      return [
        {
          id: String(
            visit.id ?? `${visit.imovelId ?? "imovel"}-${visit.aceId ?? "ace"}`,
          ),
          ace: String(
            aces.find((ace) => ace.id === String(visit.aceId ?? ""))?.nome ??
              visit.aceId ??
              "ACE não identificado",
          ),
          propertyId: String(visit.imovelId ?? ""),
          date: String(visit.visitadoEm ?? visit.dataAtividade ?? ""),
          observation,
        },
      ];
    }),
    cycleId: cicloId,
    cycles: cycles.map((cycle) => ({
      id: String(cycle.id ?? ""),
      nome: String(cycle.nome ?? cycle.id ?? ""),
      status: String(cycle.status ?? ""),
      inicio: String(cycle.inicio ?? ""),
      fim: String(cycle.fim ?? ""),
    })),
    aceHistories,
  };

  return <OverviewDashboard key={cicloId} managerData={apiData} />;
}
