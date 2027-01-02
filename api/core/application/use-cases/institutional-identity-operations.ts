import crypto from "node:crypto";
import type { InstitutionalEmailPort } from "../ports/institutional-email";
import type { PasswordHasherPort } from "../ports/password-hasher";
import type {
  InstitutionalAccountRecord,
  InstitutionalAccountStorePort,
  InstitutionalAuthFailureReason,
  InstitutionalHostAuthenticationResult,
  InstitutionalIdentityOperationsPort,
  OwnProfileUpdateInput,
  OwnProfileUpdateResult,
} from "../ports/institutional-identity-store";
import type {
  IdentityPrincipal,
  IdentityProvider,
} from "../ports/identity-provider";
import {
  computeInstitutionalEmailLookupHash,
  decryptInstitutionalEmail,
  decryptInstitutionalEmailSetting,
  encryptInstitutionalEmail,
  encryptInstitutionalEmailSetting,
} from "../../adapters/security/field-cipher";
import { permissionsForRole } from "../../domain/identity/access-control";
import { normalizeInstitutionHost } from "../../domain/institution-host";
import { temporaryPasswordEmail } from "../../adapters/email/brevo-institutional-email";

const localRoles = new Set([
  "ADMIN",
  "GESTOR",
  "AGENTE_CAMPO",
  "LABORATORISTA",
  "DIGITADOR",
  "EPIDEMIOLOGISTA",
  "PROFISSIONAL_APS",
]);
const lockAfterFailures = 5;
const lockDurationMs = 15 * 60_000;
const temporaryPasswordLifetimeMs = 48 * 60 * 60_000;
// CPF columns live on the global Usuario row, so their cipher and blind index
// must remain stable across municipal vínculos.
const institutionalCpfStorageScope = "global-institutional-user";
const operationalFunctionCodes = new Set([
  "CAMPO",
  "DIGITACAO",
  "LABORATORIO",
  "LARVICIDA",
  "PONTO_ESTRATEGICO",
]);

function normalizeCpf(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  const cpf = raw.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf))
    throw new Error("INSTITUTIONAL_CPF_INVALID");
  const digit = (length: number) => {
    const sum = cpf
      .slice(0, length)
      .split("")
      .reduce(
        (total, value, index) => total + Number(value) * (length + 1 - index),
        0,
      );
    const result = (sum * 10) % 11;
    return result === 10 ? 0 : result;
  };
  if (digit(9) !== Number(cpf[9]) || digit(10) !== Number(cpf[10]))
    throw new Error("INSTITUTIONAL_CPF_INVALID");
  return cpf;
}

function validateOperationalFunctions(functions: string[] | undefined) {
  const normalized = [...new Set(functions ?? [])];
  if (normalized.some((item) => !operationalFunctionCodes.has(item)))
    throw new Error("INSTITUTIONAL_OPERATIONAL_FUNCTION_INVALID");
  return normalized;
}

function createTemporaryPassword() {
  return crypto.randomBytes(18).toString("base64url");
}

function accountPrincipal(
  account: InstitutionalAccountRecord,
  platformId: string,
  clientType: "WEB" | "MOBILE",
  mustChangePassword: boolean,
  municipalityId = account.municipalityId,
): IdentityPrincipal {
  return {
    id: account.id,
    email: decryptInstitutionalEmail(
      account.emailEncrypted,
      account.municipalityId,
    ),
    role: account.role,
    platformId,
    municipalityId,
    secretariaIds: [account.secretariaId],
    unidadeIds: [account.unitId],
    clientType,
    scopes: permissionsForRole(
      account.role as Parameters<typeof permissionsForRole>[0],
    ),
    authType: "LOCAL",
    mustChangePassword,
    authVersion: account.authVersion,
    // The database flag grants cross-tenant reach only to the platform ADMIN
    // role; a misconfigured flag must never escalate another role.
    isPlatformAdmin: account.isPlatformAdmin && account.role === "ADMIN",
    credentialMunicipalityId: account.municipalityId,
  };
}

export class InstitutionalIdentityOperations
  implements InstitutionalIdentityOperationsPort
{
  private readonly dummyPasswordHash: Promise<string>;

  constructor(
    private readonly store: InstitutionalAccountStorePort,
    private readonly hasher: PasswordHasherPort,
    private readonly email: InstitutionalEmailPort,
    private readonly identity: IdentityProvider,
  ) {
    this.dummyPasswordHash = hasher.hash(
      crypto.randomBytes(32).toString("base64url"),
    );
  }

  async isSessionCurrent(principal: IdentityPrincipal) {
    return (
      principal.authType === "LOCAL" &&
      Number.isInteger(principal.authVersion) &&
      (await this.store.isSessionCurrent(
        principal.credentialMunicipalityId ?? principal.municipalityId,
        principal.id,
        principal.authVersion!,
      ))
    );
  }

  async revokeSession(principal: IdentityPrincipal) {
    if (principal.authType !== "LOCAL") return false;
    const account = await this.store.findById(
      principal.credentialMunicipalityId ?? principal.municipalityId,
      principal.id,
    );
    if (!account) return false;
    account.authVersion += 1;
    await this.store.saveAccount(account);
    return true;
  }

  async getOwnProfile(principal: IdentityPrincipal) {
    if (principal.authType !== "LOCAL")
      throw new Error("INSTITUTIONAL_PROFILE_FORBIDDEN");
    const account = await this.store.findById(
      principal.credentialMunicipalityId ?? principal.municipalityId,
      principal.id,
    );
    if (!account || !account.active)
      throw new Error("INSTITUTIONAL_ACCOUNT_NOT_FOUND");
    return {
      name: account.name,
      avatarReference: account.avatarReference ?? null,
    };
  }

  async updateOwnProfile(
    principal: IdentityPrincipal,
    input: OwnProfileUpdateInput,
  ): Promise<OwnProfileUpdateResult> {
    if (principal.authType !== "LOCAL")
      throw new Error("INSTITUTIONAL_PROFILE_FORBIDDEN");
    let avatarReference: string | null | undefined;
    if (input.avatarReference !== undefined) {
      if (input.avatarReference === null || input.avatarReference === "") {
        avatarReference = null;
      } else {
        let parsedReference: URL;
        try {
          parsedReference = new URL(input.avatarReference);
        } catch {
          throw new Error("INSTITUTIONAL_AVATAR_REFERENCE_INVALID");
        }
        if (
          parsedReference.protocol !== "https:" ||
          parsedReference.username ||
          parsedReference.password ||
          input.avatarReference.length > 2048
        )
          throw new Error("INSTITUTIONAL_AVATAR_REFERENCE_INVALID");
        avatarReference = parsedReference.toString();
      }
    }
    const name = input.name.trim();
    if (name.length < 2 || name.length > 120)
      throw new Error("INSTITUTIONAL_PROFILE_INVALID_INPUT");
    const hasCurrentPassword = input.currentPassword !== undefined;
    const hasNewPassword = input.newPassword !== undefined;
    if (hasCurrentPassword !== hasNewPassword)
      throw new Error("INSTITUTIONAL_PROFILE_INVALID_INPUT");
    if (
      (hasCurrentPassword &&
        (input.currentPassword!.length < 8 ||
          input.currentPassword!.length > 256)) ||
      (hasNewPassword &&
        (input.newPassword!.length < 12 || input.newPassword!.length > 256))
    )
      throw new Error("INSTITUTIONAL_PROFILE_INVALID_INPUT");

    const municipalityId =
      principal.credentialMunicipalityId ?? principal.municipalityId;
    const account = await this.store.findById(municipalityId, principal.id);
    if (!account || !account.active)
      throw new Error("INSTITUTIONAL_ACCOUNT_NOT_FOUND");
    if (account.mustChangePassword)
      throw new Error("INSTITUTIONAL_PROFILE_FIRST_ACCESS_REQUIRED");

    const passwordChanged = hasCurrentPassword && hasNewPassword;
    if (
      passwordChanged &&
      !(await this.hasher.verify(input.currentPassword!, account.passwordHash))
    )
      throw new Error("INSTITUTIONAL_PROFILE_CURRENT_PASSWORD_INVALID");
    if (passwordChanged && input.currentPassword === input.newPassword)
      throw new Error("INSTITUTIONAL_PROFILE_INVALID_INPUT");

    const avatarChanged =
      avatarReference !== undefined &&
      avatarReference !== (account.avatarReference ?? null);
    const changed = account.name !== name || passwordChanged || avatarChanged;
    account.name = name;
    if (avatarReference !== undefined)
      account.avatarReference = avatarReference;
    if (passwordChanged) {
      account.passwordHash = await this.hasher.hash(input.newPassword!);
      account.passwordChangedAt = new Date();
      account.mustChangePassword = false;
      account.tempPasswordExpiresAt = null;
      account.failedLoginAttempts = 0;
      account.lockedUntil = null;
    }
    if (changed) account.authVersion += 1;
    await this.store.saveAccount(account);
    return {
      name: account.name,
      avatarReference: account.avatarReference ?? null,
      authVersion: account.authVersion,
    };
  }

  async listUsers(municipalityId: string) {
    const accounts = await this.store.listAccounts(municipalityId);
    return accounts.map((account) => ({
      id: account.id,
      name: account.name,
      email: decryptInstitutionalEmail(account.emailEncrypted, municipalityId),
      role: account.role,
      active: account.active,
      unitId: account.unitId,
      secretariaId: account.secretariaId,
      cpf: account.cpfEncrypted
        ? decryptInstitutionalEmail(
            account.cpfEncrypted,
            institutionalCpfStorageScope,
          )
        : "",
      mfaEnabled: account.mfaEnabled === true,
      operationalFunctions: account.operationalFunctions ?? [],
    }));
  }

  async configureEmail(
    actor: IdentityPrincipal,
    input: Parameters<InstitutionalIdentityOperationsPort["configureEmail"]>[1],
  ) {
    if (actor.role !== "ADMIN") throw new Error("INSTITUTIONAL_USER_FORBIDDEN");
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.senderEmail) ||
      !/^#[0-9a-f]{6}$/i.test(input.brandColor) ||
      !/^https?:\/\//i.test(input.appUrl)
    )
      throw new Error("INSTITUTIONAL_EMAIL_CONFIG_INVALID");
    await this.assertAppUrlAvailable(actor.municipalityId, input.appUrl);
    await this.store.saveEmailConfig(actor.municipalityId, {
      senderName: input.senderName.trim().slice(0, 120),
      senderEmailEncrypted: encryptInstitutionalEmail(
        input.senderEmail,
        actor.municipalityId,
      ),
      senderEmailLookupHash: computeInstitutionalEmailLookupHash(
        input.senderEmail,
        actor.municipalityId,
      ),
      ...(input.providerSecret
        ? {
            providerSecretCiphertext: encryptInstitutionalEmailSetting(
              input.providerSecret,
              actor.municipalityId,
            ),
          }
        : {}),
      brandName: input.brandName.trim().slice(0, 120),
      brandColor: input.brandColor,
      appUrl: input.appUrl,
    });
  }

  async institutionalAppUrl(municipalityId: string) {
    const config = await this.store.getEmailConfig(municipalityId);
    return config?.appUrl || null;
  }

  async configureInstitutionalAppUrl(actor: IdentityPrincipal, appUrl: string) {
    if (actor.role !== "ADMIN") throw new Error("INSTITUTIONAL_USER_FORBIDDEN");
    let parsed: URL;
    try {
      parsed = new URL(appUrl);
    } catch {
      throw new Error("INSTITUTIONAL_APP_URL_INVALID");
    }
    if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname)
      throw new Error("INSTITUTIONAL_APP_URL_INVALID");
    await this.assertAppUrlAvailable(actor.municipalityId, parsed.toString());
    const updated = await this.store.updateInstitutionalAppUrl(
      actor.municipalityId,
      parsed.toString().replace(/\/$/, ""),
    );
    if (!updated) throw new Error("INSTITUTIONAL_EMAIL_CONFIG_NOT_FOUND");
  }

  private async assertAppUrlAvailable(municipalityId: string, appUrl: string) {
    const normalizedHost = normalizeInstitutionHost(appUrl);
    if (!normalizedHost) throw new Error("INSTITUTIONAL_APP_URL_INVALID");
    for (const candidateMunicipalityId of await this.store.listMunicipalityIds()) {
      if (candidateMunicipalityId === municipalityId) continue;
      const config = await this.store.getEmailConfig(candidateMunicipalityId);
      if (!config?.appUrl) continue;
      try {
        if (normalizeInstitutionHost(config.appUrl) === normalizedHost)
          throw new Error("INSTITUTIONAL_APP_URL_ALREADY_REGISTERED");
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "INSTITUTIONAL_APP_URL_ALREADY_REGISTERED"
        )
          throw error;
      }
    }
  }

  async createUser(
    actor: IdentityPrincipal,
    input: {
      municipalityId: string;
      name: string;
      email: string;
      role: string;
      unitId: string;
      cpf?: string;
      operationalFunctions?: string[];
      mfaRequired?: boolean;
    },
  ) {
    if (actor.role !== "ADMIN" || actor.municipalityId !== input.municipalityId)
      throw new Error("INSTITUTIONAL_USER_FORBIDDEN");
    const name = input.name.trim();
    const email = input.email.trim().toLocaleLowerCase("pt-BR");
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new Error("INSTITUTIONAL_USER_INVALID_INPUT");
    if (!localRoles.has(input.role))
      throw new Error("INSTITUTIONAL_ROLE_INVALID");
    if (input.mfaRequired === true)
      throw new Error("INSTITUTIONAL_MFA_POLICY_UNSUPPORTED");
    const cpf = normalizeCpf(input.cpf);
    const operationalFunctions = validateOperationalFunctions(
      input.operationalFunctions,
    );
    const secretariaId = await this.store.resolveUnit(
      input.municipalityId,
      input.unitId,
    );
    if (!secretariaId) throw new Error("INSTITUTIONAL_UNIT_NOT_FOUND");
    if (!(await this.store.resolvePlatformId(input.municipalityId)))
      throw new Error("INSTITUTIONAL_PLATFORM_UNAVAILABLE");

    const temporaryPassword = createTemporaryPassword();
    const now = new Date();
    const account: InstitutionalAccountRecord = {
      id: crypto.randomUUID(),
      linkId: crypto.randomUUID(),
      municipalityId: input.municipalityId,
      name,
      role: input.role,
      unitId: input.unitId,
      secretariaId,
      emailEncrypted: encryptInstitutionalEmail(email, input.municipalityId),
      emailLookupHash: computeInstitutionalEmailLookupHash(
        email,
        input.municipalityId,
      ),
      passwordHash: await this.hasher.hash(temporaryPassword),
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(
        now.getTime() + temporaryPasswordLifetimeMs,
      ),
      passwordChangedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      authVersion: 1,
      isPlatformAdmin: false,
      active: true,
      cpfEncrypted: cpf
        ? encryptInstitutionalEmail(cpf, institutionalCpfStorageScope)
        : null,
      cpfLookupHash: cpf
        ? computeInstitutionalEmailLookupHash(cpf, institutionalCpfStorageScope)
        : null,
      mfaEnabled: false,
      operationalFunctions,
    };
    await this.store.createAccount(account);

    const outboxId = await this.store.recordEmail({
      municipalityId: input.municipalityId,
      recipientEncrypted: account.emailEncrypted,
      recipientLookupHash: account.emailLookupHash,
      status: "PENDENTE",
    });

    let status: "ENVIADO" | "FALHOU" = "FALHOU";
    let providerMessageId: string | undefined;
    let lastError: string | undefined;
    try {
      const config = await this.store.getEmailConfig(input.municipalityId);
      const senderEmail = config
        ? decryptInstitutionalEmail(
            config.senderEmailEncrypted,
            input.municipalityId,
          )
        : undefined;
      const apiKey = config?.providerSecretCiphertext
        ? decryptInstitutionalEmailSetting(
            config.providerSecretCiphertext,
            input.municipalityId,
          )
        : undefined;
      const template = temporaryPasswordEmail({
        name,
        password: temporaryPassword,
        municipalityName: input.municipalityId,
        ...(config
          ? {
              brandName: config.brandName,
              brandColor: config.brandColor,
              appUrl: config.appUrl,
            }
          : {}),
      });
      ({ messageId: providerMessageId } = await this.email.send({
        municipalityId: input.municipalityId,
        to: email,
        subject: template.subject,
        html: template.html,
        ...(senderEmail ? { senderEmail, senderName: config?.senderName } : {}),
        ...(apiKey ? { apiKey } : {}),
      }));
      status = "ENVIADO";
    } catch (error) {
      lastError =
        error instanceof Error
          ? error.message.slice(0, 120)
          : "EMAIL_DELIVERY_FAILED";
    }
    await this.store.updateEmail(outboxId, input.municipalityId, {
      status,
      ...(providerMessageId ? { providerMessageId } : {}),
      ...(lastError ? { lastError } : {}),
    });
    return {
      id: account.id,
      name,
      email,
      role: input.role,
      emailStatus: status,
      cpf: cpf ?? "",
      operationalFunctions,
      mfaEnabled: false,
    };
  }

  async updateUser(
    actor: IdentityPrincipal,
    userId: string,
    input: {
      name: string;
      email: string;
      role: string;
      unitId: string;
      cpf?: string;
      operationalFunctions?: string[];
      mfaRequired?: boolean;
    },
  ) {
    if (actor.role !== "ADMIN") throw new Error("INSTITUTIONAL_USER_FORBIDDEN");
    if (input.mfaRequired === true)
      throw new Error("INSTITUTIONAL_MFA_POLICY_UNSUPPORTED");
    const account = await this.store.findById(actor.municipalityId, userId);
    if (!account) throw new Error("INSTITUTIONAL_ACCOUNT_NOT_FOUND");
    const name = input.name.trim();
    const email = input.email.trim().toLocaleLowerCase("pt-BR");
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new Error("INSTITUTIONAL_USER_INVALID_INPUT");
    if (!localRoles.has(input.role))
      throw new Error("INSTITUTIONAL_ROLE_INVALID");
    const cpfWasProvided = Object.prototype.hasOwnProperty.call(input, "cpf");
    const cpf = cpfWasProvided ? normalizeCpf(input.cpf) : null;
    const operationalFunctions = validateOperationalFunctions(
      input.operationalFunctions,
    );
    const secretariaId = await this.store.resolveUnit(
      actor.municipalityId,
      input.unitId,
    );
    if (!secretariaId) throw new Error("INSTITUTIONAL_UNIT_NOT_FOUND");
    account.name = name;
    account.emailEncrypted = encryptInstitutionalEmail(
      email,
      actor.municipalityId,
    );
    account.emailLookupHash = computeInstitutionalEmailLookupHash(
      email,
      actor.municipalityId,
    );
    account.role = input.role;
    account.unitId = input.unitId;
    account.secretariaId = secretariaId;
    if (cpfWasProvided) {
      account.cpfEncrypted = cpf
        ? encryptInstitutionalEmail(cpf, institutionalCpfStorageScope)
        : null;
      account.cpfLookupHash = cpf
        ? computeInstitutionalEmailLookupHash(cpf, institutionalCpfStorageScope)
        : null;
    }
    account.operationalFunctions = operationalFunctions;
    account.authVersion += 1;
    await this.store.saveAccount(account);
    return {
      id: account.id,
      name,
      email,
      role: account.role,
      cpf: cpfWasProvided
        ? (cpf ?? "")
        : account.cpfEncrypted
          ? decryptInstitutionalEmail(
              account.cpfEncrypted,
              institutionalCpfStorageScope,
            )
          : "",
      operationalFunctions,
      mfaEnabled: account.mfaEnabled === true,
    };
  }

  async setUserStatus(
    actor: IdentityPrincipal,
    userId: string,
    status: "ATIVO" | "INATIVO",
  ) {
    if (actor.role !== "ADMIN") throw new Error("INSTITUTIONAL_USER_FORBIDDEN");
    const account = await this.store.findById(actor.municipalityId, userId);
    if (!account) throw new Error("INSTITUTIONAL_ACCOUNT_NOT_FOUND");
    account.active = status === "ATIVO";
    account.authVersion += 1;
    await this.store.saveAccount(account);
    return { id: account.id, active: account.active };
  }

  async reissueTemporaryPassword(actor: IdentityPrincipal, userId: string) {
    if (actor.role !== "ADMIN") throw new Error("INSTITUTIONAL_USER_FORBIDDEN");
    const account = await this.store.findById(actor.municipalityId, userId);
    if (!account) throw new Error("INSTITUTIONAL_ACCOUNT_NOT_FOUND");
    const temporaryPassword = createTemporaryPassword();
    account.passwordHash = await this.hasher.hash(temporaryPassword);
    account.authVersion += 1;
    account.mustChangePassword = true;
    account.tempPasswordExpiresAt = new Date(
      Date.now() + temporaryPasswordLifetimeMs,
    );
    account.failedLoginAttempts = 0;
    account.lockedUntil = null;
    await this.store.saveAccount(account);
    const outboxId = await this.store.recordEmail({
      municipalityId: actor.municipalityId,
      recipientEncrypted: account.emailEncrypted,
      recipientLookupHash: account.emailLookupHash,
      status: "PENDENTE",
    });
    let status: "ENVIADO" | "FALHOU" = "FALHOU";
    let providerMessageId: string | undefined;
    let lastError: string | undefined;
    try {
      const email = decryptInstitutionalEmail(
        account.emailEncrypted,
        actor.municipalityId,
      );
      const config = await this.store.getEmailConfig(actor.municipalityId);
      const template = temporaryPasswordEmail({
        name: account.name,
        password: temporaryPassword,
        municipalityName: actor.municipalityId,
        ...(config
          ? {
              brandName: config.brandName,
              brandColor: config.brandColor,
              appUrl: config.appUrl,
            }
          : {}),
      });
      const senderEmail = config
        ? decryptInstitutionalEmail(
            config.senderEmailEncrypted,
            actor.municipalityId,
          )
        : undefined;
      const apiKey = config?.providerSecretCiphertext
        ? decryptInstitutionalEmailSetting(
            config.providerSecretCiphertext,
            actor.municipalityId,
          )
        : undefined;
      ({ messageId: providerMessageId } = await this.email.send({
        municipalityId: actor.municipalityId,
        to: email,
        subject: template.subject,
        html: template.html,
        ...(senderEmail ? { senderEmail, senderName: config?.senderName } : {}),
        ...(apiKey ? { apiKey } : {}),
      }));
      status = "ENVIADO";
    } catch (error) {
      lastError =
        error instanceof Error
          ? error.message.slice(0, 120)
          : "EMAIL_DELIVERY_FAILED";
    }
    await this.store.updateEmail(outboxId, actor.municipalityId, {
      status,
      ...(providerMessageId ? { providerMessageId } : {}),
      ...(lastError ? { lastError } : {}),
    });
    return status;
  }

  async authenticate(input: {
    municipalityId: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }) {
    const targetPlatformId = await this.store.resolvePlatformId(
      input.municipalityId,
    );
    if (!targetPlatformId) return null;
    const emailLookupHash = computeInstitutionalEmailLookupHash(
      input.email,
      input.municipalityId,
    );
    const localAccount = await this.store.findByEmailHash(
      input.municipalityId,
      emailLookupHash,
    );
    if (localAccount)
      return this.authenticateAccount(
        localAccount,
        input.password,
        input.clientType,
        input.municipalityId,
        targetPlatformId,
      );
    await this.hasher.verify(input.password, await this.dummyPasswordHash);
    return null;
  }

  async authenticateByHost(input: {
    host: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }) {
    return (await this.authenticateByHostWithDiagnostics(input)).principal;
  }

  async authenticateByHostWithDiagnostics(input: {
    host: string;
    email: string;
    password: string;
    clientType: "WEB" | "MOBILE";
  }): Promise<InstitutionalHostAuthenticationResult> {
    const tenant = await this.store.resolveMunicipalityByHost(input.host);
    if (!tenant || !tenant.platformId) {
      await this.hasher.verify(input.password, await this.dummyPasswordHash);
      return { principal: null, failureReason: "host_without_tenant" };
    }
    const tenantEmailHash = computeInstitutionalEmailLookupHash(
      input.email,
      tenant.municipalityId,
    );
    const tenantAccount = await this.store.findByEmailHash(
      tenant.municipalityId,
      tenantEmailHash,
    );
    if (tenantAccount) {
      const result = await this.authenticateAccountWithDiagnostics(
        tenantAccount,
        input.password,
        input.clientType,
        tenant.municipalityId,
        tenant.platformId,
      );
      return {
        principal: result.principal,
        failureReason: result.failureReason,
      };
    }

    // A platform ADMIN's institutional link is only a relational anchor. Its
    // credentials are resolved in that anchor tenant, while the issued session
    // is scoped to the tenant identified by the requested host.
    let accountFoundOutsideTenant = false;
    for (const credentialMunicipalityId of await this.store.listMunicipalityIds()) {
      if (credentialMunicipalityId === tenant.municipalityId) continue;
      const platformId = await this.store.resolvePlatformId(
        credentialMunicipalityId,
      );
      if (platformId !== tenant.platformId) continue;
      const emailLookupHash = computeInstitutionalEmailLookupHash(
        input.email,
        credentialMunicipalityId,
      );
      const account = await this.store.findByEmailHash(
        credentialMunicipalityId,
        emailLookupHash,
      );
      if (!account) continue;
      if (account.role !== "ADMIN" || !account.isPlatformAdmin) {
        accountFoundOutsideTenant = true;
        continue;
      }
      accountFoundOutsideTenant = true;
      const result = await this.authenticateAccountWithDiagnostics(
        account,
        input.password,
        input.clientType,
        tenant.municipalityId,
        tenant.platformId,
      );
      return {
        principal: result.principal,
        failureReason: result.failureReason,
      };
    }
    await this.hasher.verify(input.password, await this.dummyPasswordHash);
    return {
      principal: null,
      failureReason: accountFoundOutsideTenant
        ? "platform_admin_anchor_not_found"
        : "tenant_account_not_found",
    };
  }

  private async authenticateAccount(
    account: InstitutionalAccountRecord,
    password: string,
    clientType: "WEB" | "MOBILE",
    municipalityId: string,
    platformId: string,
  ) {
    return (
      await this.authenticateAccountWithDiagnostics(
        account,
        password,
        clientType,
        municipalityId,
        platformId,
      )
    ).principal;
  }

  private async authenticateAccountWithDiagnostics(
    account: InstitutionalAccountRecord,
    password: string,
    clientType: "WEB" | "MOBILE",
    municipalityId: string,
    platformId: string,
  ): Promise<{
    principal: IdentityPrincipal | null;
    failureReason: InstitutionalAuthFailureReason | null;
  }> {
    const locked = Boolean(
      account?.lockedUntil && account.lockedUntil > new Date(),
    );
    const matches = await this.hasher.verify(
      password,
      account && !locked ? account.passwordHash : await this.dummyPasswordHash,
    );
    if (locked) return { principal: null, failureReason: "account_locked" };
    if (!matches) {
      await this.recordFailure(account);
      return { principal: null, failureReason: "password_mismatch" };
    }
    if (!account.active) {
      await this.recordFailure(account);
      return { principal: null, failureReason: "account_inactive" };
    }
    if (!localRoles.has(account.role)) {
      await this.recordFailure(account);
      return { principal: null, failureReason: "invalid_persisted_role" };
    }
    if (
      account.mustChangePassword &&
      account.tempPasswordExpiresAt &&
      account.tempPasswordExpiresAt <= new Date()
    )
      return { principal: null, failureReason: "temporary_password_expired" };
    account.failedLoginAttempts = 0;
    account.lockedUntil = null;
    await this.store.saveAccount(account);
    return {
      principal: accountPrincipal(
        account,
        platformId,
        clientType,
        account.mustChangePassword,
        municipalityId,
      ),
      failureReason: null,
    };
  }

  async changeFirstAccessPassword(input: {
    principal: IdentityPrincipal;
    currentPassword: string;
    newPassword: string;
  }) {
    const { principal } = input;
    if (principal.authType !== "LOCAL" || !principal.mustChangePassword)
      return false;
    if (
      input.newPassword.length < 12 ||
      input.newPassword === input.currentPassword
    )
      return false;
    const account = await this.store.findById(
      principal.credentialMunicipalityId ?? principal.municipalityId,
      principal.id,
    );
    if (
      !account ||
      !account.mustChangePassword ||
      (account.tempPasswordExpiresAt !== null &&
        account.tempPasswordExpiresAt <= new Date()) ||
      !(await this.hasher.verify(input.currentPassword, account.passwordHash))
    )
      return false;
    account.passwordHash = await this.hasher.hash(input.newPassword);
    account.authVersion += 1;
    account.mustChangePassword = false;
    account.tempPasswordExpiresAt = null;
    account.passwordChangedAt = new Date();
    account.failedLoginAttempts = 0;
    account.lockedUntil = null;
    await this.store.saveAccount(account);
    return true;
  }

  async issueSession(principal: IdentityPrincipal) {
    return this.identity.issueSession({
      ...principal,
      mustChangePassword: false,
    });
  }

  private async recordFailure(account: InstitutionalAccountRecord) {
    account.failedLoginAttempts += 1;
    if (account.failedLoginAttempts >= lockAfterFailures) {
      account.failedLoginAttempts = 0;
      account.lockedUntil = new Date(Date.now() + lockDurationMs);
    }
    await this.store.saveAccount(account);
  }
}
