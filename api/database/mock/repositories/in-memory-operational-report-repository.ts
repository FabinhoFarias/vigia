import type {
  OperationalReportRepository,
  OperationalReportSnapshot,
} from "../../../backend/application/ports/outbound/operational-report-repository";

/** Adaptador determinístico para executar casos de uso com fixtures isoladas. */
export class InMemoryOperationalReportRepository
  implements OperationalReportRepository
{
  constructor(private readonly source: OperationalReportSnapshot) {}

  async snapshot({
    municipalityId,
    cycleId,
  }: {
    municipalityId: string;
    cycleId?: string;
  }): Promise<OperationalReportSnapshot> {
    const properties = this.source.properties.filter(
      (property) => property.municipalityId === municipalityId,
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const visits = this.source.visits.filter(
      (visit) =>
        visit.municipalityId === municipalityId &&
        propertyIds.has(visit.imovelId) &&
        (!cycleId || visit.cicloId === cycleId),
    );
    return {
      properties,
      visits,
      returns: this.source.returns.filter(
        (item) =>
          item.municipalityId === municipalityId &&
          propertyIds.has(item.imovelId) &&
          (!cycleId || item.cicloId === cycleId),
      ),
    };
  }
}
