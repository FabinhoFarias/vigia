import type {
  OperationalReportRepository,
  OperationalReportSnapshot,
} from "../../application/operational-report-repository";
import type { ReportProperty } from "../../domain/operational-report-snapshot";
import type {
  ReportReturnRecord,
  ReportVisitRecord,
} from "../../application/report-records";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new PersistenceConstraintError(
      `O campo ${field} é obrigatório para gerar o relatório.`,
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  return value;
}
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
    if (!municipalityId.trim())
      throw new PersistenceConstraintError(
        "Toda consulta de relatório exige o município autenticado.",
        "PERSISTENCE_TENANT_REQUIRED",
        400,
      );
    if (cycleId !== undefined && !cycleId.trim())
      throw new PersistenceConstraintError(
        "O identificador do ciclo não pode estar vazio.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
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
        id: requiredText(visit.id, "visita.id"),
        imovelId: requiredText(visit.imovelId, "visita.imovelId"),
        municipalityId,
        aceId: requiredText(visit.aceId, "visita.aceId"),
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
        id: requiredText(item.id, "retorno.id"),
        imovelId: requiredText(item.imovelId, "retorno.imovelId"),
        municipalityId,
        aceId: requiredText(item.aceId, "retorno.aceId"),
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
