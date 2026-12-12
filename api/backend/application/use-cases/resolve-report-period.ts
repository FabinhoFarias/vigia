import type {
  ReportCycleReference,
  ReportPeriodResolution,
  ResolveReportPeriodInput,
  ResolveReportPeriodPort,
} from "../ports/inbound/report-period";

function validIsoWeek(value: string) {
  return /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(value);
}

function validMonth(value: string) {
  return /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value);
}

function validEpidemiologicalWeek(value: string) {
  return /^\d{4}-SE(?:0[1-9]|[1-4]\d|5[0-3])$/.test(value);
}

function dateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

function monthRange(reference: string) {
  const [year, month] = reference.split("-").map(Number);
  return {
    dataInicio: `${reference}-01`,
    dataFim: dateOnly(new Date(Date.UTC(year, month, 0))),
  };
}

function invalid(message: string): ReportPeriodResolution {
  return {
    status: 400,
    error: { code: "INVALID_REPORT_PERIOD", message },
  };
}

function cycleForReference(
  cycles: readonly ReportCycleReference[],
  municipalityId: string,
  year: string,
  cycleNumber: number,
) {
  return cycles.find(
    (cycle) =>
      cycle.municipalityId === municipalityId &&
      cycle.id.endsWith(`ciclo-${year}-${cycleNumber}`),
  );
}

/** Interpreta referências de calendário e as converte em parâmetros de consulta. */
export class ResolveReportPeriodUseCase implements ResolveReportPeriodPort {
  execute({
    period: rawPeriod,
    reference,
    municipalityId,
    aceId,
    cycles,
  }: ResolveReportPeriodInput): ReportPeriodResolution {
    const period = rawPeriod.toUpperCase();
    const query: Record<string, string> = {};
    if (aceId) query.aceId = aceId;

    if (period === "CICLO") {
      const match = /^(\d{1,2})\/(\d{4})$/.exec(reference);
      if (!match) return invalid("Use ciclo/ano.");
      const cycle = cycleForReference(
        cycles,
        municipalityId,
        match[2],
        Number(match[1]),
      );
      if (!cycle) {
        return {
          status: 404,
          error: {
            code: "REPORT_CYCLE_NOT_FOUND",
            message: "Ciclo não encontrado.",
          },
        };
      }
      query.cicloId = cycle.id;
      return { report: "CICLO", query };
    }

    if (period === "SEMANA") {
      if (!validIsoWeek(reference)) return invalid("Use AAAA-Wnn.");
      query.semana = reference;
      return { report: "SEMANA", query };
    }

    if (period === "MES") {
      if (!validMonth(reference)) return invalid("Use AAAA-MM.");
      Object.assign(query, monthRange(reference));
      return { report: "MES", query };
    }

    if (period === "SEMANA_EPIDEMIOLOGICA") {
      if (!validEpidemiologicalWeek(reference))
        return invalid("Use AAAA-SEnn.");
      const [yearText, weekText] = reference.replace("-SE", "-").split("-");
      const year = Number(yearText);
      const week = Number(weekText);
      const januaryFourth = new Date(Date.UTC(year, 0, 4));
      const firstSunday = new Date(januaryFourth);
      firstSunday.setUTCDate(
        januaryFourth.getUTCDate() - januaryFourth.getUTCDay(),
      );
      const start = new Date(firstSunday);
      start.setUTCDate(firstSunday.getUTCDate() + (week - 1) * 7);
      const end = new Date(start);
      end.setUTCDate(start.getUTCDate() + 6);
      query.dataInicio = dateOnly(start);
      query.dataFim = dateOnly(end);
      return { report: "SEMANA_EPIDEMIOLOGICA", query };
    }

    return invalid("Período não reconhecido.");
  }
}
