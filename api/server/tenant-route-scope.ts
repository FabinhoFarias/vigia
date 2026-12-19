import type { NextFunction, RequestHandler, Response } from "express";
import { auditTenantScopeDenied } from "../core/adapters/http/request-audit";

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
    const municipalityId = request.user?.municipalityId;
    const tenantContext = request.tenantContext;
    if (
      !municipalityId ||
      request.params.municipalityId !== municipalityId ||
      !tenantContext ||
      tenantContext.prefeituraId !== municipalityId ||
      tenantContext.plataformaId !== request.user?.platformId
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
          auditTenantScopeDenied(request, "platform_mismatch", 404);
          response.status(404).json({ error: "Rota não encontrada" });
          return;
        }
        next();
      })
      .catch(next);
  };
}
