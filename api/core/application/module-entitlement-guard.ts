import type { PlatformModuleCode } from "../domain/module-entitlement";

export interface ModuleEntitlementReader {
  isLicensed(
    municipalityId: string,
    moduleCode: PlatformModuleCode,
  ): Promise<boolean>;
  platformIdForMunicipality(municipalityId: string): Promise<string | null>;
}

export interface ModuleLicenseDecision {
  allowed: boolean;
  moduleCode: PlatformModuleCode;
  reason?: "MODULE_NOT_LICENSED";
}

/** Caso de uso de autorização de produto, independente de HTTP ou persistência. */
export class ModuleEntitlementGuard {
  constructor(private readonly entitlements: ModuleEntitlementReader) {}

  evaluate(
    municipalityId: string,
    moduleCode: PlatformModuleCode,
  ): Promise<ModuleLicenseDecision> {
    return this.entitlements
      .isLicensed(municipalityId, moduleCode)
      .then((allowed) => {
        if (allowed) return { allowed: true, moduleCode };
        return { allowed: false, moduleCode, reason: "MODULE_NOT_LICENSED" };
      });
  }

  async platformMatches(
    municipalityId: string,
    platformId: string,
  ): Promise<boolean> {
    return (
      (await this.entitlements.platformIdForMunicipality(municipalityId)) ===
      platformId
    );
  }
}
