import type {
  OperationalReportRepository,
  OperationalReportSnapshot,
} from "../../application/operational-report-repository";
import type { ReportProperty } from "../../domain/operational-report-snapshot";
interface PropertyRepository {
  list(filters: { municipalityId: string }): Promise<ReportProperty[]>;
}

type OperationalStore = {
  visits(filters: {
    municipalityId: string;
  }): Promise<readonly Record<string, unknown>[]>;
  returns(filters: {
    municipalityId: string;
    cicloId?: string;
  }): Promise<readonly Record<string, unknown>[]>;
};

/** Junta fontes mockadas e impõe município e ciclo na consulta de relatórios. */
export class MockOperationalReportRepository
  implements OperationalReportRepository
{
  constructor(
    private readonly properties: PropertyRepository,
    private readonly store: OperationalStore,
  ) {}

  async snapshot({
    municipalityId,
    cycleId,
  }: {
    municipalityId: string;
    cycleId?: string;
  }): Promise<OperationalReportSnapshot> {
    const properties = await this.properties.list({ municipalityId });
    const propertyIds = new Set(
      properties
        .filter((property) => property.municipalityId === municipalityId)
        .map((property) => property.id),
    );
    const visits = (await this.store.visits({ municipalityId })).filter(
      (visit) =>
        visit.municipalityId === municipalityId &&
        propertyIds.has(String(visit.imovelId ?? "")) &&
        (!cycleId || visit.cicloId === cycleId),
    ) as unknown as OperationalReportSnapshot["visits"];
    const returns = (
      await this.store.returns({
        municipalityId,
        ...(cycleId ? { cicloId: cycleId } : {}),
      })
    ).filter(
      (item) =>
        item.municipalityId === municipalityId &&
        propertyIds.has(String(item.imovelId ?? "")) &&
        (!cycleId || item.cicloId === cycleId),
    ) as unknown as OperationalReportSnapshot["returns"];

    return {
      properties: properties.filter((property) => propertyIds.has(property.id)),
      visits,
      returns,
    };
  }
}
