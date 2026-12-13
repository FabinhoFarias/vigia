import type { IdentityPrincipal } from "../backend/domain/identity/session";

declare global {
  namespace Express {
    interface Request {
      user?: IdentityPrincipal;
      /** Token bruto somente para encaminhar à porta de revogação; nunca logar. */
      accessToken?: string;
    }
  }
}

export {};
