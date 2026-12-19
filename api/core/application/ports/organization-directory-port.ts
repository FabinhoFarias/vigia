import type { MunicipalUserRecord } from "../../domain/identity/municipal-user";
import type { MunicipalityOrganizationRecord } from "../../domain/organization/organization";

/** Leituras institucionais estritamente escopadas pelo município. */
export interface OrganizationDirectoryPort {
  listUsers(municipalityId: string): Promise<readonly MunicipalUserRecord[]>;
  findUserById(
    municipalityId: string,
    userId: string,
  ): Promise<MunicipalUserRecord | null>;
  getOrganization(
    municipalityId: string,
  ): Promise<MunicipalityOrganizationRecord | null>;
  secretaryForUnit(
    municipalityId: string,
    unitId: string,
  ): Promise<string | undefined>;
  unitScopeForTerritory(
    municipalityId: string,
    zone?: string,
  ): Promise<string | null>;
}
