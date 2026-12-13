import type { PlatformModuleCode } from "../domain/module-entitlement";

export interface ModuleEntitlementReader {
  isLicensed(municipalityId: string, moduleCode: PlatformModuleCode): boolean;
  platformIdForMunicipality(municipalityId: string): string | null;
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
  ): ModuleLicenseDecision {
    if (this.entitlements.isLicensed(municipalityId, moduleCode)) {
      return { allowed: true, moduleCode };
    }
    return { allowed: false, moduleCode, reason: "MODULE_NOT_LICENSED" };
  }

  platformMatches(municipalityId: string, platformId: string): boolean {
    return (
      this.entitlements.platformIdForMunicipality(municipalityId) === platformId
    );
  }
}
