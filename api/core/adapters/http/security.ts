import type { NextFunction, Request, Response } from "express";
import type { IdentityPrincipal } from "../../../core/domain/identity/session";
import type { ApiPermission } from "../../../core/domain/identity/access-control";
import { auditIdentityEvent } from "./request-audit";

// Reexports preservam os imports existentes enquanto as políticas vivem no domínio.
export {
  allApiPermissions,
  hasPermission,
  permissions,
  permissionsForRole,
  type ApiPermission,
  type ApiRole,
} from "../../../core/domain/identity/access-control";
export function authenticate(
  verifyAccessToken: (
    token: string,
  ) => Promise<IdentityPrincipal | null> | IdentityPrincipal | null,
) {
  return async (request: Request, response: Response, next: NextFunction) => {
    const authorization = request.header("authorization");
    if (!authorization?.startsWith("Bearer ")) {
      auditIdentityEvent(request, "api_authentication_denied", {
        outcome: "denied",
        reason: "missing_token",
        httpStatus: 401,
      });
      return response.status(401).json({ error: "Token de acesso ausente" });
    }
    let principal: IdentityPrincipal | null;
    try {
      principal = await verifyAccessToken(authorization.slice(7));
    } catch {
      principal = null;
    }
    if (!principal) {
      auditIdentityEvent(request, "api_authentication_denied", {
        outcome: "denied",
        reason: "invalid_token",
        httpStatus: 401,
      });
      return response
        .status(401)
        .json({ error: "Token inválido, revogado ou expirado" });
    }
    request.user = principal;
    request.accessToken = authorization.slice(7);
    if (!principal.platformId) {
      auditIdentityEvent(request, "api_authentication_denied", {
        outcome: "denied",
        reason: "invalid_token",
        httpStatus: 401,
      });
      response.status(401).json({ error: "Sessão sem plataforma autorizada" });
      return;
    }
    return next();
  };
}

export function requirePermission(permission: ApiPermission) {
  return (request: Request, response: Response, next: NextFunction) => {
    const escoposPorPermissao: Partial<Record<ApiPermission, string[]>> = {
      "visits:read": ["campo:read", "campo:write"],
      "visits:write": ["campo:write"],
      "laboratory:read": ["laboratorio:read", "laboratorio:results:write"],
      "laboratory:write": ["laboratorio:results:write"],
      "stock:read": ["estoque:read", "estoque:sync"],
      "stock:manage": ["estoque:sync"],
      "reports:read": ["gestao:read", "gestao:write"],
      "reports:export": ["gestao:read", "gestao:write"],
      "planning:read": ["gestao:read", "gestao:write"],
      "planning:manage": ["gestao:write"],
      "territory:read": ["campo:read", "campo:write", "gestao:read"],
      "territory:manage": ["gestao:write"],
      "maps:read": ["gestao:read"],
      "prioritization:read": ["gestao:read"],
      "diagnosis:read": ["gestao:read"],
      "tasks:read": [
        "gestao:read",
        "gestao:write",
        "campo:read",
        "campo:write",
      ],
      "tasks:manage": ["gestao:write"],
      "tasks:execute": ["campo:write"],
      "tasks:review": ["gestao:write"],
    };
    const granted =
      request.user?.scopes.includes(permission) ||
      (request.user?.clientType === "INTEGRATION" &&
        (escoposPorPermissao[permission] ?? []).some((scope) =>
          request.user?.scopes.includes(scope),
        ));
    if (!request.user || !granted) {
      return response.status(403).json({ error: "Permissão insuficiente" });
    }
    return next();
  };
}
