import type { Property } from "../geography/property";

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
  properties: Property[];
  visits: OperationalVisitRecord[];
  returns: OperationalReturnRecord[];
}
