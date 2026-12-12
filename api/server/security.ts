import type { NextFunction, Request, Response } from "express";
import type { IdentityPrincipal } from "../backend/domain/identity/session";
import type { ApiPermission } from "../backend/domain/identity/access-control";
import { auditIdentityEvent } from "./request-audit";

// Reexports preservam os imports existentes enquanto as políticas vivem no domínio.
export {
  allApiPermissions,
  hasPermission,
  permissions,
  permissionsForRole,
  type ApiPermission,
  type ApiRole,
} from "../backend/domain/identity/access-control";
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
    return next();
  };
}

export function requirePermission(permission: ApiPermission) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.user || !request.user.scopes.includes(permission)) {
      return response.status(403).json({ error: "Permissão insuficiente" });
    }
    return next();
  };
}

declare module "express-serve-static-core" {
  interface Request {
    user?: IdentityPrincipal;
    /** Token bruto somente para encaminhar à porta de revogação; nunca logar. */
    accessToken?: string;
  }
}
