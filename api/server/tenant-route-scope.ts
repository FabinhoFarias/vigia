import type { NextFunction, RequestHandler, Response } from "express";
import {
  auditGlobalAdminTenantDenied,
  auditGlobalAdminTenantAccess,
  auditTenantScopeDenied,
} from "../core/adapters/http/request-audit";

type PlatformMatcher = {
  platformMatches(municipalityId: string, platformId: string): Promise<boolean>;
};

function forbidden(response: Response) {
  return response.status(403).json({
    error: {
      code: "TENANT_SCOPE_FORBIDDEN",
      message: "O escopo solicitado não corresponde à sessão autenticada.",
    },
  });
}

export function tenantRouteScope(
  platformMatcher?: PlatformMatcher,
): RequestHandler {
  return (request, response, next: NextFunction) => {
    const actor = request.user;
    const rawMunicipalityId = request.params.municipalityId;
    const requestedMunicipalityId = Array.isArray(rawMunicipalityId)
      ? rawMunicipalityId[0]
      : rawMunicipalityId;
    const isGlobalAdmin =
      actor?.isPlatformAdmin === true &&
      actor.role === "ADMIN" &&
      actor.authType === "LOCAL";
    const municipalityId = isGlobalAdmin
      ? requestedMunicipalityId
      : actor?.municipalityId;
    const tenantContext = request.tenantContext;
    if (
      !actor ||
      !municipalityId ||
      (!isGlobalAdmin && requestedMunicipalityId !== municipalityId) ||
      !tenantContext ||
      tenantContext.prefeituraId !== municipalityId ||
      tenantContext.plataformaId !== actor.platformId
    ) {
      auditTenantScopeDenied(request, "municipality_mismatch");
      return forbidden(response);
    }
    if (!platformMatcher)
      return response
        .status(503)
        .json({ error: "Autorização municipal indisponível" });

    void platformMatcher
      .platformMatches(municipalityId, tenantContext.plataformaId)
      .then((matches) => {
        if (!matches) {
          if (isGlobalAdmin)
            auditGlobalAdminTenantDenied(
              request,
              municipalityId,
              "platform_mismatch",
            );
          auditTenantScopeDenied(request, "platform_mismatch", 404);
          response.status(404).json({ error: "Rota não encontrada" });
          return;
        }
        if (isGlobalAdmin) {
          if (requestedMunicipalityId !== actor.municipalityId)
            auditGlobalAdminTenantAccess(
              request,
              actor.municipalityId,
              requestedMunicipalityId,
            );
          request.user = {
            ...actor,
            municipalityId,
            secretariaIds: [],
            unidadeIds: [],
          };
        }
        next();
      })
      .catch(next);
  };
}
