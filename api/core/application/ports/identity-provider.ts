import type {
  DemoUserCredentials,
  IdentityPrincipal,
  IntegrationClientCredentials,
  IssuedIdentitySession,
} from "../../domain/identity/session";

export type {
  DemoUserCredentials,
  IdentityClientType,
  IdentityPrincipal,
  IntegrationClientCredentials,
  IssuedIdentitySession,
} from "../../domain/identity/session";

/** Porta de saída de identidade; implementações podem usar mock ou OIDC. */
export interface IdentityProvider {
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
  issueSession(
    principal: IdentityPrincipal,
    expiresIn?: number,
  ): Promise<IssuedIdentitySession>;
}
