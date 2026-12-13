import type { IdentityPrincipal } from "../backend/domain/identity/session";
import type { TenantContext } from "../core/domain/tenant-context";

declare global {
  namespace Express {
    interface Request {
      user?: IdentityPrincipal;
      tenantContext?: TenantContext;
      /** Token bruto somente para encaminhar à porta de revogação; nunca logar. */
      accessToken?: string;
    }
  }
}

export {};
