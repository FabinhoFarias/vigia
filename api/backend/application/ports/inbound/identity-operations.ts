import type {
  DemoUserCredentials,
  IdentityPrincipal,
  IntegrationClientCredentials,
  IssuedIdentitySession,
} from "../../../domain/identity/session";

/** Operações de identidade expostas aos adapters de entrada. */
export interface IdentityOperationsPort {
  authenticateDemoUser(
    credentials: DemoUserCredentials,
  ): Promise<IssuedIdentitySession | null>;
  switchDemoUserRole(
    principal: IdentityPrincipal,
    role: string,
  ): Promise<IssuedIdentitySession | null>;
  authenticateIntegrationClient(
    credentials: IntegrationClientCredentials,
  ): Promise<IssuedIdentitySession | null>;
  verifyAccessToken(token: string): Promise<IdentityPrincipal | null>;
  revokeAccessToken(token: string): Promise<boolean>;
}
