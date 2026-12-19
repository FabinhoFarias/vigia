import type {
  OperationalReportRepository,
  OperationalReportSnapshot,
} from "../../application/operational-report-repository";
import type { ReportProperty } from "../../domain/operational-report-snapshot";
import type {
  ReportReturnRecord,
  ReportVisitRecord,
} from "../../application/report-records";
interface PropertyRepository {
  list(filters: { municipalityId: string }): Promise<ReportProperty[]>;
}

type OperationalStore = {
  visits(filters: {
    municipalityId: string;
  }): Promise<readonly ReportVisitRecord[]>;
  returns(filters: {
    municipalityId: string;
    cicloId?: string;
  }): Promise<readonly ReportReturnRecord[]>;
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
    const visits = (await this.store.visits({ municipalityId }))
      .filter(
        (visit) =>
          visit.municipalityId === municipalityId &&
          typeof visit.imovelId === "string" &&
          propertyIds.has(visit.imovelId) &&
          (!cycleId || visit.cicloId === cycleId),
      )
      .map((visit) => ({
        id: String(visit.id ?? ""),
        imovelId: visit.imovelId!,
        municipalityId,
        aceId: String(visit.aceId ?? ""),
        ...(visit.cicloId ? { cicloId: visit.cicloId } : {}),
        ...(visit.acesso ? { acesso: visit.acesso } : {}),
        ...(visit.dataAtividade ? { dataAtividade: visit.dataAtividade } : {}),
        ...(visit.createdAt ? { createdAt: visit.createdAt } : {}),
        ...(visit.visitadoEm ? { visitadoEm: visit.visitadoEm } : {}),
        ...(visit.situacao ? { situacao: visit.situacao } : {}),
        ...(visit.formulario ? { formulario: visit.formulario } : {}),
      }));
    const returns = (
      await this.store.returns({
        municipalityId,
        ...(cycleId ? { cicloId: cycleId } : {}),
      })
    )
      .filter(
        (item) =>
          item.municipalityId === municipalityId &&
          typeof item.imovelId === "string" &&
          propertyIds.has(item.imovelId) &&
          (!cycleId || item.cicloId === cycleId),
      )
      .map((item) => ({
        id: item.id,
        imovelId: item.imovelId!,
        municipalityId,
        aceId: String(item.aceId ?? ""),
        ...(item.cicloId ? { cicloId: item.cicloId } : {}),
        ...(item.createdAt ? { createdAt: item.createdAt } : {}),
        ...(item.dataPrevista ? { dataPrevista: item.dataPrevista } : {}),
        motivo: item.motivo,
        ...(item.observacao ? { observacao: item.observacao } : {}),
      }));

    return {
      properties: properties.filter((property) => propertyIds.has(property.id)),
      visits,
      returns,
    };
  }
}
