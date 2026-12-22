import type { ReportProperty } from "../domain/operational-report-snapshot";
import { aggregateVisitData } from "./aggregate-report-data";
import { coveragePercentage } from "../domain/territorial-coverage";
import type { ReportReturnRecord, ReportVisitRecord } from "./report-records";
import { brazilDateIso } from "../../../core/domain/brazil-date-time";

export interface PeriodicReportInput {
  municipalityId: string;
  cycleId: string;
  aceId?: string;
  visits: readonly ReportVisitRecord[];
  assignedProperties: readonly ReportProperty[];
  returns: readonly ReportReturnRecord[];
  generatedAt: string;
  generationId: string;
}

export interface WeeklyReportInput extends PeriodicReportInput {
  week?: string;
  startDate?: string;
  endDate?: string;
}

function dateOf(record: ReportVisitRecord) {
  return String(record.dataAtividade ?? record.createdAt ?? "").slice(0, 10);
}

function weekBounds(week: string) {
  const [yearText, weekText] = week.split("-W");
  const januaryFourth = new Date(Date.UTC(Number(yearText), 0, 4));
  const weekday = januaryFourth.getUTCDay() || 7;
  const monday = new Date(januaryFourth);
  monday.setUTCDate(
    januaryFourth.getUTCDate() - weekday + 1 + (Number(weekText) - 1) * 7,
  );
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return {
    startDate: monday.toISOString().slice(0, 10),
    endDate: sunday.toISOString().slice(0, 10),
  };
}

function currentWeekBounds(visits: readonly ReportVisitRecord[]) {
  const latest = visits.map(dateOf).filter(Boolean).sort().at(-1);
  const monday = new Date(`${latest ?? brazilDateIso()}T12:00:00Z`);
  const weekday = monday.getUTCDay() || 7;
  monday.setUTCDate(monday.getUTCDate() - weekday + 1);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return {
    startDate: monday.toISOString().slice(0, 10),
    endDate: sunday.toISOString().slice(0, 10),
  };
}

function summarizeVisits(
  input: PeriodicReportInput,
  visits: readonly ReportVisitRecord[],
) {
  const aggregate = aggregateVisitData(visits);
  const assignedIds = input.assignedProperties
    .filter(
      (property) => !input.aceId || property.assignedAceId === input.aceId,
    )
    .map((property) => property.id);
  const coverage = coveragePercentage(
    assignedIds,
    visits.map((visit) => String(visit.imovelId ?? "")),
  );
  return {
    visits,
    completed: aggregate.completed,
    refusals: visits.filter((visit) => visit.acesso === "RECUSA").length,
    closed: visits.filter((visit) => visit.acesso === "FECHADO").length,
    totals: {
      properties: visits.length,
      inspectedDeposits: aggregate.inspectedDeposits,
      depositsByType: aggregate.depositsByType,
      samples: aggregate.samples,
      treated: aggregate.treated,
      desocupados: aggregate.unoccupied,
      focosPositivos: aggregate.positiveContainers,
      imoveisPositivos: aggregate.positiveProperties,
      iip: aggregate.distinctProperties
        ? Number(
            (
              (aggregate.positiveProperties / aggregate.distinctProperties) *
              100
            ).toFixed(2),
          )
        : 0,
      ib: aggregate.distinctProperties
        ? Number(
            (
              (aggregate.positiveContainers / aggregate.distinctProperties) *
              100
            ).toFixed(2),
          )
        : 0,
    },
    coverage,
    days: aggregate.visitsByDate.map((row) => ({
      data: row.date,
      visitas: row.visits,
      recusas: row.refusals,
      fechados: row.closed,
      concluidas: row.completed,
    })),
  };
}

/** Gera o consolidado semanal a partir dos registros já autorizados. */
export function generateWeeklyOperationalReport(input: WeeklyReportInput) {
  let startDate = input.startDate;
  let endDate = input.endDate;
  if (input.week) ({ startDate, endDate } = weekBounds(input.week));
  else if (!startDate && !endDate)
    ({ startDate, endDate } = currentWeekBounds(input.visits));
  startDate ??= endDate;
  endDate ??= startDate;
  const period =
    input.week ?? (startDate && endDate ? `${startDate}/${endDate}` : "");
  const visits = input.visits.filter((visit) => {
    const date = dateOf(visit);
    return (!startDate || date >= startDate) && (!endDate || date <= endDate);
  });
  const summary = summarizeVisits(input, visits);
  const returns = input.returns.filter((item) => {
    const date = String(item.createdAt ?? "").slice(0, 10);
    return (
      (!input.aceId || item.aceId === input.aceId) &&
      (!startDate || date >= startDate) &&
      (!endDate || date <= endDate)
    );
  }).length;
  return {
    municipalityId: input.municipalityId,
    periodo: period,
    dataInicio: startDate,
    dataFim: endDate,
    aceId: input.aceId ?? null,
    visitas: visits.length,
    concluidas: summary.completed,
    recusas: summary.refusals,
    fechados: summary.closed,
    desocupados: aggregateVisitData(visits).unoccupied,
    totals: summary.totals,
    retornos: returns,
    cobertura: summary.coverage,
    origem: "MOCK",
    generatedAt: input.generatedAt,
    generationId: input.generationId,
    templateVersion: "resumo-semanal-v1",
    parameters: {
      municipalityId: input.municipalityId,
      cicloId: input.cycleId || null,
      aceId: input.aceId ?? null,
      semana: input.week ?? null,
      dataInicio: startDate ?? null,
      dataFim: endDate ?? null,
    },
    dias: summary.days,
  };
}

/** Gera o consolidado bimestral a partir dos registros já autorizados. */
export function generateCycleOperationalReport(input: PeriodicReportInput) {
  const summary = summarizeVisits(input, input.visits);
  return {
    municipalityId: input.municipalityId,
    cicloId: input.cycleId,
    aceId: input.aceId ?? null,
    visitas: input.visits.length,
    concluidas: summary.completed,
    recusas: summary.refusals,
    fechados: summary.closed,
    desocupados: aggregateVisitData(input.visits).unoccupied,
    retornos: input.returns.filter(
      (item) => !input.aceId || item.aceId === input.aceId,
    ).length,
    totals: summary.totals,
    cobertura: summary.coverage,
    origem: "MOCK",
    generatedAt: input.generatedAt,
    generationId: input.generationId,
    templateVersion: "resumo-ciclo-v1",
    parameters: {
      municipalityId: input.municipalityId,
      cicloId: input.cycleId,
      aceId: input.aceId ?? null,
    },
  };
}
