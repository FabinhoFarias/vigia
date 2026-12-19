import type { Express } from "express";
import type { requirePermission } from "../../core/adapters/http/security";

type CacheDependencies = {
  readCache?: { invalidateTenant(tenantId: string): Promise<void> };
};

export function registerCacheRoutes(
  app: Express,
  dependencies: CacheDependencies,
  authorize: typeof requirePermission,
) {
  app.post(
    "/v1/:municipalityId/cache/invalidate",
    authorize("reports:read"),
    async (request, response) => {
      const tenantId = request.user!.municipalityId;
      await dependencies.readCache?.invalidateTenant(tenantId);
      return response.json({ data: { municipalityId: tenantId } });
    },
  );
}
