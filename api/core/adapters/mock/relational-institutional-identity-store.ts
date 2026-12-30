import crypto from "node:crypto";
import type {
  InstitutionalAccountStorePort,
  InstitutionalAccountRecord,
} from "../../application/ports/institutional-identity-store";
import type { InMemoryMockDatabase } from "../../../database/mock/create-mock-database";
import { normalizeInstitutionHost } from "../../domain/institution-host";
import { PersistenceError } from "../../domain/persistence-error";

export class RelationalInstitutionalIdentityStore
  implements InstitutionalAccountStorePort
{
  constructor(
    private readonly database: Pick<
      InMemoryMockDatabase,
      "relational" | "organizations"
    >,
  ) {}

  async resolvePlatformId(municipalityId: string) {
    const prefeitura = this.database.relational.findById(
      "prefeitura",
      municipalityId,
      municipalityId,
    );
    return typeof prefeitura?.plataforma_id === "string"
      ? prefeitura.plataforma_id
      : null;
  }

  async resolveUnit(municipalityId: string, unitId: string) {
    const unit = this.database.organizations
      .find((organization) => organization.municipalityId === municipalityId)
      ?.unidades.find((item) => item.id === unitId);
    return unit?.secretariaId ?? null;
  }

  async resolveMunicipalityByHost(host: string) {
    const normalizedHost = normalizeInstitutionHost(host);
    if (!normalizedHost) return null;
    const matches: Array<{ municipalityId: string; platformId: string }> = [];
    for (const organization of this.database.organizations) {
      const directoryEntry = this.database.relational.findMany(
        "tenant_host_directory",
        organization.municipalityId,
      )[0];
      if (
        typeof directoryEntry?.app_url !== "string" ||
        normalizeInstitutionHost(directoryEntry.app_url) !== normalizedHost
      )
        continue;
      const platformId = await this.resolvePlatformId(
        organization.municipalityId,
      );
      if (platformId)
        matches.push({
          municipalityId: organization.municipalityId,
          platformId,
        });
    }
    if (matches.length === 0) return null;
    if (matches.length > 1)
      throw new PersistenceError(
        "O host institucional está associado a mais de uma prefeitura.",
        "PERSISTENCE_UNIQUE_CONFLICT",
        409,
      );
    return matches[0]!;
  }

  async listMunicipalityIds() {
    return this.database.organizations.map((item) => item.municipalityId);
  }

  async isSessionCurrent(
    municipalityId: string,
    userId: string,
    authVersion: number,
  ) {
    const link = this.database.relational.findMany(
      "vinculo_usuario",
      municipalityId,
      { usuario_id: userId },
    )[0];
    return Boolean(
      link &&
        link.status === "ATIVO" &&
        Number(link.auth_version ?? 1) === authVersion,
    );
  }

  async saveEmailConfig(
    municipalityId: string,
    config: Parameters<InstitutionalAccountStorePort["saveEmailConfig"]>[1],
  ) {
    const existing = this.database.relational.findMany(
      "configuracao_institucional_prefeitura",
      municipalityId,
    )[0];
    const row = {
      ...(existing ?? {}),
      ...(existing
        ? {}
        : { id: crypto.randomUUID(), prefeitura_id: municipalityId }),
      sender_name: config.senderName,
      sender_email_encrypted: config.senderEmailEncrypted,
      sender_email_lookup_hash: config.senderEmailLookupHash,
      ...(config.providerSecretCiphertext
        ? { provider_secret_ciphertext: config.providerSecretCiphertext }
        : {}),
      brand_name: config.brandName,
      brand_color: config.brandColor,
      provider: "BREVO",
      updated_at: new Date(),
    };
    if (existing)
      this.database.relational.update(
        "configuracao_institucional_prefeitura",
        String(existing.id),
        municipalityId,
        row,
      );
    else
      this.database.relational.insert(
        "configuracao_institucional_prefeitura",
        municipalityId,
        row,
      );
    const hostEntry = this.database.relational.findMany(
      "tenant_host_directory",
      municipalityId,
    )[0];
    const hostRow = {
      id: municipalityId,
      prefeitura_id: municipalityId,
      app_url: config.appUrl,
    };
    if (hostEntry)
      this.database.relational.update(
        "tenant_host_directory",
        String(hostEntry.id),
        municipalityId,
        hostRow,
      );
    else
      this.database.relational.insert(
        "tenant_host_directory",
        municipalityId,
        hostRow,
      );
  }

  async getEmailConfig(municipalityId: string) {
    const config = this.database.relational.findMany(
      "configuracao_institucional_prefeitura",
      municipalityId,
    )[0];
    const hostEntry = this.database.relational.findMany(
      "tenant_host_directory",
      municipalityId,
    )[0];
    if (!config || typeof config.sender_email_encrypted !== "string")
      return null;
    if (typeof hostEntry?.app_url !== "string" || !hostEntry.app_url.trim())
      throw new PersistenceError(
        "O domínio institucional da prefeitura não está configurado.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    return {
      senderName: String(config.sender_name ?? "VIGIA+"),
      senderEmailEncrypted: config.sender_email_encrypted,
      ...(typeof config.provider_secret_ciphertext === "string"
        ? { providerSecretCiphertext: config.provider_secret_ciphertext }
        : {}),
      brandName: String(config.brand_name ?? "VIGIA+"),
      brandColor: String(config.brand_color ?? "#006B4F"),
      appUrl: hostEntry.app_url,
    };
  }

  async updateInstitutionalAppUrl(municipalityId: string, appUrl: string) {
    const config = this.database.relational.findMany(
      "configuracao_institucional_prefeitura",
      municipalityId,
    )[0];
    if (!config) return false;
    const hostEntry = this.database.relational.findMany(
      "tenant_host_directory",
      municipalityId,
    )[0];
    const row = {
      id: municipalityId,
      prefeitura_id: municipalityId,
      app_url: appUrl,
    };
    if (hostEntry)
      this.database.relational.update(
        "tenant_host_directory",
        String(hostEntry.id),
        municipalityId,
        row,
      );
    else
      this.database.relational.insert(
        "tenant_host_directory",
        municipalityId,
        row,
      );
    return true;
  }

  async createAccount(account: InstitutionalAccountRecord) {
    const existing = this.database.relational.findMany(
      "vinculo_usuario",
      account.municipalityId,
      { email_lookup_hash: account.emailLookupHash },
    )[0];
    if (existing) throw new Error("INSTITUTIONAL_EMAIL_ALREADY_EXISTS");
    await this.database.relational.executeForTenant(
      account.municipalityId,
      () => {
        this.database.relational.insert("usuario", account.municipalityId, {
          id: account.id,
          prefeitura_id: account.municipalityId,
          nome: account.name,
          ativo: account.active,
          email: null,
          identidade_externa: `local:${account.id}@vigia.invalid`,
          mfa_enabled: false,
          is_platform_admin: account.isPlatformAdmin,
        });
        this.database.relational.insert(
          "vinculo_usuario",
          account.municipalityId,
          {
            id: account.linkId,
            prefeitura_id: account.municipalityId,
            usuario_id: account.id,
            status: account.active ? "ATIVO" : "INATIVO",
            vinculo_institucional: account.role,
            funcoes_operacionais: [account.role],
            email_encrypted: account.emailEncrypted,
            email_lookup_hash: account.emailLookupHash,
            password_hash: account.passwordHash,
            must_change_password: account.mustChangePassword,
            temp_password_expires_at: account.tempPasswordExpiresAt,
            password_changed_at: account.passwordChangedAt,
            failed_login_attempts: account.failedLoginAttempts,
            locked_until: account.lockedUntil,
            auth_version: account.authVersion,
          },
        );
        this.database.relational.insert(
          "alocacao_usuario",
          account.municipalityId,
          {
            id: crypto.randomUUID(),
            prefeitura_id: account.municipalityId,
            vinculo_usuario_id: account.linkId,
            secretaria_id: account.secretariaId,
            unidade_id: account.unitId,
            inicio: new Date(),
            status: "ATIVO",
          },
        );
      },
    );
  }

  async findByEmailHash(municipalityId: string, emailLookupHash: string) {
    const link = this.database.relational.findMany(
      "vinculo_usuario",
      municipalityId,
      { email_lookup_hash: emailLookupHash },
    )[0];
    return link ? this.toAccount(municipalityId, link) : null;
  }

  async findById(municipalityId: string, userId: string) {
    const link = this.database.relational.findMany(
      "vinculo_usuario",
      municipalityId,
      { usuario_id: userId },
    )[0];
    return link ? this.toAccount(municipalityId, link) : null;
  }

  async listAccounts(municipalityId: string) {
    return this.database.relational
      .findMany("vinculo_usuario", municipalityId)
      .filter((link) => typeof link.email_encrypted === "string")
      .map((link) => this.toAccount(municipalityId, link))
      .filter(
        (account): account is InstitutionalAccountRecord => account !== null,
      );
  }

  async saveAccount(account: InstitutionalAccountRecord) {
    const link = this.database.relational.findById(
      "vinculo_usuario",
      account.linkId,
      account.municipalityId,
    );
    if (!link) throw new Error("INSTITUTIONAL_ACCOUNT_NOT_FOUND");
    this.database.relational.update(
      "vinculo_usuario",
      account.linkId,
      account.municipalityId,
      {
        password_hash: account.passwordHash,
        must_change_password: account.mustChangePassword,
        temp_password_expires_at: account.tempPasswordExpiresAt,
        password_changed_at: account.passwordChangedAt,
        failed_login_attempts: account.failedLoginAttempts,
        locked_until: account.lockedUntil,
        auth_version: account.authVersion,
      },
    );
    this.database.relational.update(
      "usuario",
      account.id,
      account.municipalityId,
      {
        is_platform_admin: account.isPlatformAdmin,
      },
    );
  }

  async recordEmail(
    input: Parameters<InstitutionalAccountStorePort["recordEmail"]>[0],
  ) {
    const id = crypto.randomUUID();
    this.database.relational.insert("outbox_email", input.municipalityId, {
      id,
      prefeitura_id: input.municipalityId,
      purpose: "CREDENCIAL_INICIAL",
      recipient_email_encrypted: input.recipientEncrypted,
      recipient_lookup_hash: input.recipientLookupHash,
      status: input.status,
      provider_message_id: input.providerMessageId ?? null,
      attempt_count: 1,
      last_error: input.lastError ?? null,
      created_at: new Date(),
      sent_at: null,
    });
    return id;
  }

  async updateEmail(
    id: string,
    municipalityId: string,
    update: Parameters<InstitutionalAccountStorePort["updateEmail"]>[2],
  ) {
    this.database.relational.update("outbox_email", id, municipalityId, {
      status: update.status,
      ...(update.providerMessageId
        ? { provider_message_id: update.providerMessageId }
        : {}),
      ...(update.lastError ? { last_error: update.lastError } : {}),
      ...(update.status === "ENVIADO" ? { sent_at: new Date() } : {}),
    });
  }

  private toAccount(
    municipalityId: string,
    link: Record<string, unknown>,
  ): InstitutionalAccountRecord | null {
    const userId = String(link.usuario_id ?? "");
    const user = this.database.relational.findById(
      "usuario",
      userId,
      municipalityId,
    );
    if (
      !user ||
      typeof link.email_encrypted !== "string" ||
      typeof link.password_hash !== "string"
    )
      return null;
    const allocation = this.database.relational.findMany(
      "alocacao_usuario",
      municipalityId,
      { vinculo_usuario_id: String(link.id) },
    )[0];
    if (!allocation?.unidade_id || !allocation.secretaria_id) return null;
    return {
      id: userId,
      linkId: String(link.id),
      municipalityId,
      name: String(user.nome ?? ""),
      role: String(link.vinculo_institucional ?? "AGENTE_CAMPO"),
      unitId: String(allocation.unidade_id),
      secretariaId: String(allocation.secretaria_id),
      emailEncrypted: link.email_encrypted,
      emailLookupHash: String(link.email_lookup_hash ?? ""),
      passwordHash: link.password_hash,
      mustChangePassword: link.must_change_password === true,
      tempPasswordExpiresAt:
        link.temp_password_expires_at instanceof Date
          ? link.temp_password_expires_at
          : null,
      passwordChangedAt:
        link.password_changed_at instanceof Date
          ? link.password_changed_at
          : null,
      failedLoginAttempts: Number(link.failed_login_attempts ?? 0),
      lockedUntil: link.locked_until instanceof Date ? link.locked_until : null,
      authVersion: Number(link.auth_version ?? 1),
      isPlatformAdmin: user.is_platform_admin === true,
      active: link.status === "ATIVO" && user.ativo !== false,
    };
  }
}
