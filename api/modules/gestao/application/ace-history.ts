import type { OperationalRecord } from "../../../core/domain/operational-record";
import { coveragePercentage } from "../domain/territorial-coverage";
import type { ReportProperty } from "../domain/operational-report-snapshot";

export interface AceHistoryFilters {
  cycleId?: string;
  date?: string;
  week?: string;
}

function isoWeek(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  const thursday = new Date(date);
  thursday.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function filterAceHistory(
  visits: readonly OperationalRecord[],
  aceId: string,
  filters: AceHistoryFilters,
) {
  return visits.filter((visit) => {
    if (visit.aceId !== aceId) return false;
    if (filters.cycleId && String(visit.cicloId ?? "") !== filters.cycleId)
      return false;
    const date = String(visit.dataAtividade ?? visit.createdAt ?? "");
    if (filters.date && !date.startsWith(filters.date)) return false;
    return !filters.week || isoWeek(date) === filters.week;
  });
}

export function summarizeAceHistory(input: {
  municipalityId: string;
  aceId: string;
  coverageCycleId: string;
  visits: readonly OperationalRecord[];
  assignedProperties: readonly ReportProperty[];
}) {
  const visitedIds = new Set(
    input.visits
      .filter(
        (visit) =>
          String(visit.cicloId ?? input.coverageCycleId) ===
          input.coverageCycleId,
      )
      .map((visit) => String(visit.imovelId)),
  );
  const propertyIds = input.assignedProperties.map((property) => property.id);
  const coverage = coveragePercentage(propertyIds, [...visitedIds]);
  const visited = Math.round((coverage / 100) * propertyIds.length);
  return {
    municipalityId: input.municipalityId,
    aceId: input.aceId,
    visitas: [...input.visits],
    visitados: visited,
    atribuidos: propertyIds.length,
    pendentes: Math.max(0, propertyIds.length - visited),
    cobertura: coverage,
  };
}

export function summarizePersonalVisitHistory(input: {
  municipalityId: string;
  aceId: string;
  visits: readonly OperationalRecord[];
  assignedProperties: readonly ReportProperty[];
}) {
  return {
    municipalityId: input.municipalityId,
    aceId: input.aceId,
    visitas: [...input.visits],
    atribuidos: input.assignedProperties.length,
    visitados: new Set(input.visits.map((visit) => String(visit.imovelId)))
      .size,
  };
}
