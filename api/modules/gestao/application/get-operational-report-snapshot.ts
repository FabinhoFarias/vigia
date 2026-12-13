import type { OperationalReportRepository } from "./operational-report-repository";
import type { GetOperationalReportSnapshotPort } from "./operational-reports";

/** Carrega os registros-fonte de relatório sem depender do tipo de persistência. */
export class GetOperationalReportSnapshotUseCase
  implements GetOperationalReportSnapshotPort
{
  constructor(private readonly reports: OperationalReportRepository) {}

  execute(municipalityId: string, cycleId?: string) {
    return this.reports.snapshot({ municipalityId, cycleId });
  }
}
