import type { OperationalReportSnapshot } from "../../../domain/reporting/operational-report-snapshot";

export type { OperationalReportSnapshot } from "../../../domain/reporting/operational-report-snapshot";

/** Porta de saída que entrega os registros-fonte usados pelos relatórios. */
export interface OperationalReportRepository {
  snapshot(filters: {
    municipalityId: string;
    cycleId?: string;
  }): Promise<OperationalReportSnapshot>;
}
