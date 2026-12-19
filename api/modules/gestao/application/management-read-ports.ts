import type { ReportProperty } from "../domain/operational-report-snapshot";

/** Projeção territorial consumida pela gestão e pela borda HTTP. */
export interface ManagementTerritoryRecord {
  id: string;
  municipalityId: string;
  nome: string;
  zona?: string;
  secretariaId?: string;
  unidadeId?: string;
  population?: number;
  suspectedCases?: number;
  ratePer100k?: number;
  risk?: string;
  vectorFoci?: number;
  apsVisits?: number;
  apsCases?: number;
  trigger?: boolean;
}

export interface GetManagementPropertyPort {
  execute(id: string, municipalityId: string): Promise<ReportProperty | null>;
}

export interface ListManagementPropertiesPort {
  execute(query: {
    search?: string;
    block?: number;
    assignedAceId?: string;
    municipalityId: string;
  }): Promise<ReportProperty[]>;
}

export interface ManagementPropertyReader {
  get: GetManagementPropertyPort;
  list: {
    execute(query: {
      municipalityId: string;
      assignedAceId?: string;
    }): Promise<ReportProperty[]>;
  };
}
