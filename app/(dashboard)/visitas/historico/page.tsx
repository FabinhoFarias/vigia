import { AceVisitHistory } from "@/components/visitas/ace-visit-history";
import { apiServerFetch } from "@/app/api/client";
import { municipalDateIso } from "@/app/shared/date-time";

export const instant = false;

function currentIsoWeek(today = municipalDateIso()) {
  const [year, month, day] = today.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  const weekday = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(value.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((value.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${value.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function activeCycleForToday(
  cycles: Array<{ id: string; status?: string; inicio?: string; fim?: string }>,
) {
  const today = municipalDateIso();
  return (
    cycles.find((cycle) => cycle.status === "ATIVO") ??
    cycles.find(
      (cycle) =>
        cycle.inicio &&
        cycle.fim &&
        cycle.inicio <= today &&
        cycle.fim >= today,
    ) ??
    cycles.find((cycle) => cycle.id === `ciclo-${today.slice(0, 4)}-6`)
  );
}

export default async function VisitHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ data?: string; semana?: string; cicloId?: string }>;
}) {
  const query = await searchParams;
  const filters = new URLSearchParams();
  const cycles = await apiServerFetch<
    Array<{
      id: string;
      nome: string;
      status?: string;
      inicio?: string;
      fim?: string;
    }>
  >("/v1/planejamento/ciclos", {}, "AGENTE_CAMPO");
  const selectedWeek = query.semana ?? currentIsoWeek();
  const selectedCycleId =
    query.cicloId ?? activeCycleForToday(cycles)?.id ?? "";
  for (const [key, value] of [
    ["data", query.data],
    ["semana", selectedWeek],
    ["cicloId", selectedCycleId],
  ] as const) {
    if (value) filters.set(key, value);
  }
  const history = await apiServerFetch<{
    visitas: Array<{
      id: string;
      imovelId?: string;
      acesso?: string;
      createdAt?: string;
    }>;
  }>(`/v1/me/historico?${filters}`, {}, "AGENTE_CAMPO");
  return (
    <AceVisitHistory
      visits={history.visitas}
      cycles={cycles}
      selectedWeek={selectedWeek}
      selectedCycleId={selectedCycleId}
    />
  );
}
