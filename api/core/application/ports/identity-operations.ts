import type {
  DemoUserCredentials,
  IdentityPrincipal,
  IntegrationClientCredentials,
  IssuedIdentitySession,
} from "../../domain/identity/session";
import type {
  InstitutionalUserCreationInput,
  InstitutionalUserCreationResult,
} from "./institutional-identity-store";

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
  listInstitutionalUsers(municipalityId: string): Promise<
    Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      active: boolean;
      unitId: string;
      secretariaId: string;
    }>
  >;
  configureInstitutionalEmail(
    actor: IdentityPrincipal,
    config: {
      senderName: string;
      senderEmail: string;
      providerSecret?: string;
      brandName: string;
      brandColor: string;
      appUrl: string;
    },
  ): Promise<void>;
  reissueInstitutionalTemporaryPassword(
    actor: IdentityPrincipal,
    userId: string,
  ): Promise<"ENVIADO" | "FALHOU">;
  createInstitutionalUser(
    actor: IdentityPrincipal,
    input: InstitutionalUserCreationInput,
  ): Promise<InstitutionalUserCreationResult>;
  authenticateInstitutionalUser(input: {
    municipalityId: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }): Promise<IssuedIdentitySession | null>;
  authenticateInstitutionalUserByHost(input: {
    host: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }): Promise<IssuedIdentitySession | null>;
  changeFirstAccessPassword(input: {
    principal: IdentityPrincipal;
    currentPassword: string;
    newPassword: string;
  }): Promise<IssuedIdentitySession | null>;
}
