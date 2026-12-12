import type { OperationalReportRepository } from "../ports/outbound/operational-report-repository";
import type { GetOperationalReportSnapshotPort } from "../ports/inbound/operational-reports";

/** Carrega os registros-fonte de relatório sem depender do tipo de persistência. */
export class GetOperationalReportSnapshotUseCase
  implements GetOperationalReportSnapshotPort
{
  constructor(private readonly reports: OperationalReportRepository) {}

  execute(municipalityId: string, cycleId?: string) {
    return this.reports.snapshot({ municipalityId, cycleId });
  }
}
