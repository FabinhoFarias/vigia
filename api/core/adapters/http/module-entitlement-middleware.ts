import type { RequestHandler } from "express";
import type { ModuleEntitlementGuard } from "../../application/module-entitlement-guard";
import type { PlatformModuleCode } from "../../domain/module-entitlement";

export function requireLicensedModule(
  guard: ModuleEntitlementGuard | undefined,
  moduleCode: PlatformModuleCode,
  enabledModules: ReadonlySet<PlatformModuleCode>,
): RequestHandler {
  return (request, response, next) => {
    const municipalityId = request.user?.municipalityId;
    if (!municipalityId) {
      response.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "É necessário autenticar para acessar este módulo.",
        },
      });
      return;
    }
    const decision = guard?.evaluate(municipalityId, moduleCode);
    if (!enabledModules.has(moduleCode) || !decision?.allowed) {
      response.status(403).json({
        error: {
          code: "MODULE_NOT_LICENSED",
          message: `O módulo ${moduleCode} não está habilitado para esta prefeitura.`,
          metadata: { required_module: moduleCode },
        },
      });
      return;
    }
    next();
  };
}
