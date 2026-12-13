export interface ReportCycleReference {
  id: string;
  municipalityId: string;
}

export interface ResolveReportPeriodInput {
  period: string;
  reference: string;
  municipalityId: string;
  aceId?: string;
  cycles: readonly ReportCycleReference[];
}

export type ReportPeriodResolution =
  | {
      report: "SEMANA" | "MES" | "SEMANA_EPIDEMIOLOGICA";
      query: Record<string, string>;
    }
  | { report: "CICLO"; query: Record<string, string> }
  | { error: { code: string; message: string }; status: 400 | 404 };

/** Porta de entrada para resolver referências de período de relatório. */
export interface ResolveReportPeriodPort {
  execute(input: ResolveReportPeriodInput): ReportPeriodResolution;
}
