import type { OperationalReportSnapshot } from "../domain/operational-report-snapshot";

/** Porta de entrada para carregar os dados-fonte de um relatório operacional. */
export interface GetOperationalReportSnapshotPort {
  execute(
    municipalityId: string,
    cycleId?: string,
  ): Promise<OperationalReportSnapshot>;
}
