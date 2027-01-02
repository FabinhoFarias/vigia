import { apiServerFetch } from "@/app/api/client";
import type {
  CreateTaskDTO,
  CreateVisitOccurrenceDTO,
  MunicipalBrandingDTO,
  MunicipalContextDTO,
  SanitationPointDTO,
  TaskDTO,
  VisitOccurrenceDTO,
} from "@/app/api/contracts";
import { municipalYear } from "@/app/shared/date-time";

/** Acesso server-side aos recursos da API. Componentes não importam este módulo. */
export const apiServices = {
  currentUser: () =>
    apiServerFetch<{ id: string; email: string; role: string }>("/v1/auth/me"),
  municipalBranding: () =>
    apiServerFetch<{ branding: MunicipalBrandingDTO | null }>(
      "/v1/configuracao-municipal?brandingOnly=true",
    ),
  municipalContext: () =>
    apiServerFetch<MunicipalContextDTO>("/v1/contexto-municipal"),
  dashboard: (cycleId: string) =>
    apiServerFetch(`/v1/cobertura?cicloId=${encodeURIComponent(cycleId)}`),
  coverageByAce: () => apiServerFetch("/v1/cobertura/aces"),
  coverageByTerritory: () => apiServerFetch("/v1/cobertura/territorios"),
  users: () => apiServerFetch("/v1/usuarios"),
  user: (id: string) => apiServerFetch(`/v1/usuarios/${id}`),
  aces: () => apiServerFetch("/v1/usuarios/aces"),
  permissions: () => apiServerFetch("/v1/permissoes"),
  municipalConfiguration: () => apiServerFetch("/v1/configuracao-municipal"),
  territories: () => apiServerFetch("/v1/territorios"),
  blocks: (cycleId = "") =>
    apiServerFetch(
      `/v1/quarteiroes${cycleId ? `?cicloId=${encodeURIComponent(cycleId)}` : ""}`,
    ),
  assignments: () => apiServerFetch("/v1/atribuicoes"),
  createAssignment: (body: unknown) =>
    apiServerFetch(
      "/v1/atribuicoes",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      "GESTOR",
    ),
  properties: (query = "") => apiServerFetch(`/v1/imoveis${query}`),
  visit: (id: string) => apiServerFetch(`/v1/visitas/${id}`),
  visits: (query = "") => apiServerFetch(`/v1/visitas${query}`),
  propertyVisits: (id: string) => apiServerFetch(`/v1/imoveis/${id}/visitas`),
  propertyReturns: (id: string) => apiServerFetch(`/v1/imoveis/${id}/retornos`),
  visitOccurrences: (id: string) =>
    apiServerFetch(`/v1/visitas/${id}/ocorrencias`),
  visitAttachments: (id: string) => apiServerFetch(`/v1/visitas/${id}/anexos`),
  returns: (query = "") => apiServerFetch(`/v1/retornos${query}`),
  synchronizations: () => apiServerFetch("/v1/sincronizacao"),
  synchronization: (id: string) => apiServerFetch(`/v1/sincronizacao/${id}`),
  manualForms: () => apiServerFetch("/v1/fichas-manuais"),
  aceHistory: (id: string) =>
    apiServerFetch(`/v1/usuarios/aces/${id}/historico`),
  aceProperties: (id: string) =>
    apiServerFetch(`/v1/usuarios/aces/${id}/imoveis?incluirNaoVisitados=true`),
  samples: () => apiServerFetch("/v1/amostras"),
  sample: (id: string) => apiServerFetch(`/v1/amostras/${id}`),
  stock: () => apiServerFetch("/v1/estoque"),
  stockMovements: () => apiServerFetch("/v1/estoque/movimentacoes"),
  stockConsumption: () => apiServerFetch("/v1/estoque/consumo"),
  reportForPeriod: (
    period: "SEMANA" | "MES" | "CICLO" | "SEMANA_EPIDEMIOLOGICA",
    reference: string,
    aceId = "",
  ) => {
    const query = new URLSearchParams({
      periodo: period,
      referencia: reference,
    });
    if (aceId) query.set("aceId", aceId);
    return apiServerFetch(`/v1/relatorios/periodo?${query.toString()}`);
  },
  dailyReport: (query = "") =>
    apiServerFetch(`/v1/relatorios/diario${query ? `?${query}` : ""}`),
  cycles: (year = municipalYear()) =>
    apiServerFetch<Array<{ id: string; status: string }>>(
      `/v1/planejamento/ciclos?ano=${year}`,
    ),
  cycleActions: (id: string) =>
    apiServerFetch(`/v1/planejamento/ciclos/${id}/acoes`),
  maps: () => apiServerFetch("/v1/mapas"),
  aceMap: () => apiServerFetch("/v1/mapas/aces"),
  hotspots: (cycleId = "") =>
    apiServerFetch(
      `/v1/hotspots${cycleId ? `?cicloId=${encodeURIComponent(cycleId)}` : ""}`,
    ),
  sanitation: () => apiServerFetch<SanitationPointDTO[]>("/v1/saneamento"),
  tasks: (assigneeId = "", status = "", cycleId = "") =>
    apiServerFetch<TaskDTO[]>(
      `/v1/tarefas${
        assigneeId || status || cycleId
          ? `?${new URLSearchParams({
              ...(assigneeId ? { assigneeId } : {}),
              ...(status ? { status } : {}),
              ...(cycleId ? { cycleId } : {}),
            }).toString()}`
          : ""
      }`,
    ),
  prioritization: () => apiServerFetch("/v1/priorizacao"),
  diagnosis: () => apiServerFetch("/v1/diagnostico"),
  ingestion: () => apiServerFetch("/v1/ingestao"),
  createOccurrence: (visitId: string, body: CreateVisitOccurrenceDTO) =>
    apiServerFetch<VisitOccurrenceDTO>(
      `/v1/visitas/${visitId}/ocorrencias`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      "AGENTE_CAMPO",
    ),
  createTask: (body: CreateTaskDTO) =>
    apiServerFetch<TaskDTO>(
      "/v1/tarefas",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      "GESTOR",
    ),
  submitTask: (taskId: string) =>
    apiServerFetch<TaskDTO>(
      `/v1/tarefas/${encodeURIComponent(taskId)}/submit`,
      { method: "PATCH" },
      "AGENTE_CAMPO",
    ),
  reviewTask: (taskId: string, decision: "APPROVE" | "RETURN", note?: string) =>
    apiServerFetch<TaskDTO>(
      `/v1/tarefas/${encodeURIComponent(taskId)}/review`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note }),
      },
      "GESTOR",
    ),
  createAttachment: (visitId: string, body: unknown) =>
    apiServerFetch(
      `/v1/visitas/${visitId}/anexos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      "AGENTE_CAMPO",
    ),
  createReturn: (body: unknown) =>
    apiServerFetch(
      "/v1/retornos",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      "AGENTE_CAMPO",
    ),
  synchronize: (body: unknown) =>
    apiServerFetch(
      "/v1/sincronizacao",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      "AGENTE_CAMPO",
    ),
};
