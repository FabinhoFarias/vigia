export type ConsolidationPeriod =
  | "SEMANA"
  | "MES"
  | "CICLO"
  | "SEMANA_EPIDEMIOLOGICA";

export interface ReportReferenceParts {
  year: string;
  month: string;
  cycle: string;
  week: string;
}

export const defaultReportReferenceParts: ReportReferenceParts = {
  year: "2026",
  month: "11",
  cycle: "6",
  week: "47",
};

export function formatReportReference(
  period: ConsolidationPeriod,
  parts: ReportReferenceParts,
): string | undefined {
  const year = Number(parts.year);
  if (!/^\d{4}$/.test(parts.year) || year < 1900 || year > 2100)
    return undefined;

  if (period === "MES") {
    const month = Number(parts.month);
    if (!Number.isInteger(month) || month < 1 || month > 12) return undefined;
    return `${parts.year}-${String(month).padStart(2, "0")}`;
  }

  if (period === "CICLO") {
    const cycle = Number(parts.cycle);
    if (!Number.isInteger(cycle) || cycle < 1 || cycle > 6) return undefined;
    return `${cycle}/${parts.year}`;
  }

  const week = Number(parts.week);
  if (!Number.isInteger(week) || week < 1 || week > 53) return undefined;
  const formattedWeek = String(week).padStart(2, "0");
  return period === "SEMANA"
    ? `${parts.year}-W${formattedWeek}`
    : `${parts.year}-SE${formattedWeek}`;
}
