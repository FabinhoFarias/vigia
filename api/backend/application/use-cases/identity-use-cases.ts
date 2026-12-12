import type {
  IdentityPrincipal,
  IdentityProvider,
} from "../ports/outbound/identity-provider";
import type {
  DemoUserCredentials,
  IntegrationClientCredentials,
} from "../../domain/identity/session";
import type { IdentityOperationsPort } from "../ports/inbound/identity-operations";

/** Casos de uso de identidade: a camada HTTP conhece esta aplicação, não o adapter. */
export class IdentityUseCases implements IdentityOperationsPort {
  constructor(private readonly identity: IdentityProvider) {}

  authenticateDemoUser(credentials: DemoUserCredentials) {
    return this.identity.authenticateDemoUser(credentials);
  }

  switchDemoUserRole(principal: IdentityPrincipal, role: string) {
    return this.identity.switchDemoUserRole(principal, role);
  }

  authenticateIntegrationClient(credentials: IntegrationClientCredentials) {
    return this.identity.authenticateIntegrationClient(credentials);
  }

  verifyAccessToken(token: string) {
    return this.identity.verifyAccessToken(token);
  }

  revokeAccessToken(token: string) {
    return this.identity.revokeAccessToken(token);
  }
}
