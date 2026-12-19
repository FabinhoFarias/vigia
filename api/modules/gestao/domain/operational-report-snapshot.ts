import type { PropertyProjection } from "../../../core/domain/property-projection";

/** Projeção territorial consumida somente pelos relatórios de gestão. */
export type ReportProperty = PropertyProjection;

export interface OperationalVisitRecord {
  id: string;
  imovelId: string;
  municipalityId: string;
  aceId: string;
  cicloId?: string;
  acesso?: string;
  dataAtividade?: string;
  createdAt?: string;
  visitadoEm?: string;
  situacao?: string;
  formulario?: Record<string, unknown>;
}

export interface OperationalReturnRecord {
  id: string;
  imovelId: string;
  municipalityId: string;
  aceId: string;
  cicloId?: string;
  createdAt?: string;
  dataPrevista?: string;
  motivo?: string;
  status?: string;
  observacao?: string;
}

export interface OperationalReportSnapshot {
  properties: ReportProperty[];
  visits: OperationalVisitRecord[];
  returns: OperationalReturnRecord[];
}
