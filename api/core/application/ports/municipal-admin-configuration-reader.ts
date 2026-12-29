export interface MunicipalAdminConfigurationReadModel {
  municipalityId: string;
  municipio: string;
  ibgeCode: string | null;
  /** O schema atual não persiste a UF do município. */
  state: string | null;
  status: string;
  secretariats: Array<{ id: string; name: string }>;
  units: Array<{
    id: string;
    name: string;
    type: string | null;
    active: boolean;
    secretariaId: string;
  }>;
  modules: Array<{
    id: string;
    label: string;
    route: string;
    description: string;
    enabled: boolean;
  }>;
  branding: { shortName: string; primaryColor: string } | null;
  parameters: {
    cycleDays: number;
    strategicInspectionDays: number;
    defaultZone: string;
    epidemiologicalWeekStart: string;
  } | null;
  territoryCount: number;
  productCount: number;
  catalogs: Array<{ name: string; version: string | null; items: number }>;
}

export interface MunicipalAdminConfigurationReader {
  readBranding(
    municipalityId: string,
  ): Promise<{ primaryColor: string } | null>;
  read(
    municipalityId: string,
  ): Promise<MunicipalAdminConfigurationReadModel | null>;
}
