import type { IdentityPrincipal } from "../../domain/identity/session";

export interface InstitutionalAccountRecord {
  id: string;
  linkId: string;
  municipalityId: string;
  name: string;
  role: string;
  unitId: string;
  secretariaId: string;
  emailEncrypted: string;
  emailLookupHash: string;
  passwordHash: string;
  mustChangePassword: boolean;
  tempPasswordExpiresAt: Date | null;
  passwordChangedAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  authVersion: number;
  isPlatformAdmin: boolean;
  active: boolean;
  /** Encrypted with a tenant-scoped field cipher; raw CPF is never stored. */
  cpfEncrypted?: string | null;
  cpfLookupHash?: string | null;
  /** MFA enrollment state, not the municipality's enforcement policy. */
  mfaEnabled?: boolean;
  /** External HTTPS reference only; no image bytes are uploaded or served. */
  avatarReference?: string | null;
  operationalFunctions?: string[];
}

export type InstitutionalAuthFailureReason =
  | "host_without_tenant"
  | "tenant_account_not_found"
  | "platform_admin_anchor_not_found"
  | "account_locked"
  | "password_mismatch"
  | "account_inactive"
  | "invalid_persisted_role"
  | "temporary_password_expired";

export interface InstitutionalHostAuthenticationResult {
  principal: IdentityPrincipal | null;
  failureReason: InstitutionalAuthFailureReason | null;
}

export interface InstitutionalAccountStorePort {
  saveEmailConfig(
    municipalityId: string,
    config: {
      senderName: string;
      senderEmailEncrypted: string;
      senderEmailLookupHash: string;
      providerSecretCiphertext?: string;
      brandName: string;
      brandColor: string;
      appUrl: string;
    },
  ): Promise<void>;
  getEmailConfig(municipalityId: string): Promise<{
    senderName: string;
    senderEmailEncrypted: string;
    providerSecretCiphertext?: string;
    brandName: string;
    brandColor: string;
    appUrl: string;
  } | null>;
  updateInstitutionalAppUrl(
    municipalityId: string,
    appUrl: string,
  ): Promise<boolean>;
  createAccount(account: InstitutionalAccountRecord): Promise<void>;
  resolveMunicipalityByHost(
    host: string,
  ): Promise<{ municipalityId: string; platformId: string } | null>;
  listMunicipalityIds(): Promise<string[]>;
  resolvePlatformId(municipalityId: string): Promise<string | null>;
  isSessionCurrent(
    municipalityId: string,
    userId: string,
    authVersion: number,
  ): Promise<boolean>;
  resolveUnit(municipalityId: string, unitId: string): Promise<string | null>;
  findByEmailHash(
    municipalityId: string,
    emailLookupHash: string,
  ): Promise<InstitutionalAccountRecord | null>;
  findById(
    municipalityId: string,
    userId: string,
  ): Promise<InstitutionalAccountRecord | null>;
  listAccounts(municipalityId: string): Promise<InstitutionalAccountRecord[]>;
  saveAccount(account: InstitutionalAccountRecord): Promise<void>;
  recordEmail(input: {
    municipalityId: string;
    recipientEncrypted: string;
    recipientLookupHash: string;
    status: "PENDENTE" | "ENVIADO" | "FALHOU";
    providerMessageId?: string;
    lastError?: string;
  }): Promise<string>;
  updateEmail(
    id: string,
    municipalityId: string,
    update: {
      status: "ENVIADO" | "FALHOU";
      providerMessageId?: string;
      lastError?: string;
    },
  ): Promise<void>;
}

export interface OwnProfileUpdateInput {
  name: string;
  currentPassword?: string;
  newPassword?: string;
  /** External HTTPS reference only; no image bytes are uploaded or served. */
  avatarReference?: string | null;
}

export interface OwnProfileUpdateResult {
  name: string;
  avatarReference: string | null;
  authVersion: number;
}

export interface InstitutionalUserCreationInput {
  municipalityId: string;
  name: string;
  email: string;
  role: string;
  unitId: string;
  cpf?: string;
  operationalFunctions?: string[];
  mfaRequired?: boolean;
}

export interface InstitutionalUserCreationResult {
  id: string;
  name: string;
  email: string;
  role: string;
  emailStatus: "ENVIADO" | "FALHOU";
  cpf?: string;
  operationalFunctions?: string[];
  mfaEnabled?: boolean;
}

export interface InstitutionalIdentityOperationsPort {
  isSessionCurrent(principal: IdentityPrincipal): Promise<boolean>;
  revokeSession(principal: IdentityPrincipal): Promise<boolean>;
  getOwnProfile(
    principal: IdentityPrincipal,
  ): Promise<{ name: string; avatarReference: string | null }>;
  updateOwnProfile(
    principal: IdentityPrincipal,
    input: OwnProfileUpdateInput,
  ): Promise<OwnProfileUpdateResult>;
  listUsers(municipalityId: string): Promise<
    Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      active: boolean;
      unitId: string;
      secretariaId: string;
      cpf: string;
      mfaEnabled: boolean;
      operationalFunctions: string[];
    }>
  >;
  configureEmail(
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
  institutionalAppUrl(municipalityId: string): Promise<string | null>;
  configureInstitutionalAppUrl(
    actor: IdentityPrincipal,
    appUrl: string,
  ): Promise<void>;
  createUser(
    actor: IdentityPrincipal,
    input: InstitutionalUserCreationInput,
  ): Promise<InstitutionalUserCreationResult>;
  updateUser(
    actor: IdentityPrincipal,
    userId: string,
    input: Omit<InstitutionalUserCreationInput, "municipalityId">,
  ): Promise<Omit<InstitutionalUserCreationResult, "emailStatus">>;
  setUserStatus(
    actor: IdentityPrincipal,
    userId: string,
    status: "ATIVO" | "INATIVO",
  ): Promise<{ id: string; active: boolean }>;
  reissueTemporaryPassword(
    actor: IdentityPrincipal,
    userId: string,
  ): Promise<"ENVIADO" | "FALHOU">;
  authenticate(input: {
    municipalityId: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }): Promise<IdentityPrincipal | null>;
  authenticateByHost(input: {
    host: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }): Promise<IdentityPrincipal | null>;
  authenticateByHostWithDiagnostics(input: {
    host: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }): Promise<InstitutionalHostAuthenticationResult>;
  changeFirstAccessPassword(input: {
    principal: IdentityPrincipal;
    currentPassword: string;
    newPassword: string;
  }): Promise<boolean>;
}
