export const platformModuleCodes = [
  "TERRITORIOS",
  "CAMPO",
  "LABORATORIO",
  "ESTOQUE",
  "GESTAO",
] as const;

export type PlatformModuleCode = (typeof platformModuleCodes)[number];
export type IntegrationMode = "INTERNO" | "EXTERNO_WEBHOOK" | "DESABILITADO";

export interface MunicipalityModuleEntitlement {
  municipalityId: string;
  moduleCode: PlatformModuleCode;
  active: boolean;
  integrationMode: IntegrationMode;
}
