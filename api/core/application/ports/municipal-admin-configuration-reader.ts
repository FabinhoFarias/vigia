export interface MunicipalAdminConfigurationReadModel {
  municipalityId: string;
  municipio: string;
  ibgeCode: string;
  state: string;
  status: string;
  secretariats: Array<{ id: string; name: string }>;
  units: Array<{
    id: string;
    name: string;
    type: string;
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
  branding: {
    shortName: string;
    primaryColor: string;
    secondaryColor: string;
    logoLabel: string;
  };
  parameters: {
    cycleDays: number;
    strategicInspectionDays: number;
    defaultZone: string;
    epidemiologicalWeekStart: string;
  } | null;
  territoryCount: number;
  productCount: number;
  catalogs: Array<{ name: string; version: string; items: number }>;
}

export interface MunicipalAdminConfigurationReader {
  readBranding(
    municipalityId: string,
  ): Promise<{ primaryColor: string } | null>;
  read(
    municipalityId: string,
  ): Promise<MunicipalAdminConfigurationReadModel | null>;
}
