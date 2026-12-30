export interface MunicipalAdminConfigurationReadModel {
  municipalityId: string;
  municipio: string;
  ibgeCode: string | null;
  /** O schema atual não persiste a UF do município. */
  state: string | null;
  status: string;
  secretariats: Array<{ id: string; name: string; active: boolean }>;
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

export interface MunicipalAdminConfigurationWriteModel {
  municipio: string;
  secretariats: Array<{
    id?: string;
    name: string;
    active: boolean;
  }>;
  units: Array<{
    id?: string;
    name: string;
    type: string | null;
    active: boolean;
    secretariaId: string;
  }>;
  modules: Array<{ id: string; enabled: boolean }>;
  branding: { shortName: string; primaryColor: string } | null;
  parameters: {
    cycleDays: number;
    strategicInspectionDays: number;
    defaultZone: string;
    epidemiologicalWeekStart: string;
  } | null;
}

export interface MunicipalAdminConfigurationReader {
  readMunicipalityIdentity(municipalityId: string): Promise<{
    municipalityId: string;
    municipio: string;
    state: string | null;
  } | null>;
  readBranding(
    municipalityId: string,
  ): Promise<{ primaryColor: string } | null>;
  read(
    municipalityId: string,
  ): Promise<MunicipalAdminConfigurationReadModel | null>;
}

export interface MunicipalAdminConfigurationWriter {
  save(
    municipalityId: string,
    actor: { id: string; isPlatformAdmin: boolean },
    configuration: MunicipalAdminConfigurationWriteModel,
  ): Promise<void>;
}
