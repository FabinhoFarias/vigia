import type { PropertyProjection } from "../../../core/domain/property-projection";

/** Projeção territorial consumida somente pelos relatórios de gestão. */
export type ReportProperty = PropertyProjection;

export type OperationalVisitRecord = Record<string, unknown> & {
  id: string;
  imovelId: string;
  municipalityId: string;
  aceId: string;
  cicloId?: string;
};

export type OperationalReturnRecord = Record<string, unknown> & {
  id: string;
  imovelId: string;
  municipalityId: string;
  aceId: string;
  cicloId?: string;
};

export interface OperationalReportSnapshot {
  properties: ReportProperty[];
  visits: OperationalVisitRecord[];
  returns: OperationalReturnRecord[];
}
