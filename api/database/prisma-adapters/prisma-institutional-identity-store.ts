import crypto from "node:crypto";
import type {
  InstitutionalAccountRecord,
  InstitutionalAccountStorePort,
} from "../../core/application/ports/institutional-identity-store";
import type { ModuleEntitlementReader } from "../../core/application/module-entitlement-guard";
import type { PlatformModuleCode } from "../../core/domain/module-entitlement";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";

type Row = Record<string, unknown>;

function toAccount(
  municipalityId: string,
  link: Row,
  user: Row | undefined,
  allocation: Row | undefined,
): InstitutionalAccountRecord | null {
  if (
    !user ||
    !allocation?.unidade_id ||
    !allocation.secretaria_id ||
    typeof link.email_encrypted !== "string" ||
    typeof link.password_hash !== "string"
  )
    return null;
  return {
    id: String(link.usuario_id),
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

function configuredMunicipalityIds() {
  let mapping: Record<string, string>;
  try {
    mapping = JSON.parse(
      process.env.API_DATABASE_TENANT_IDS_JSON ?? "{}",
    ) as Record<string, string>;
  } catch {
    return [];
  }
  return Object.keys(mapping);
}

function normalizedHost(value: string) {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    return url.host.toLocaleLowerCase("en-US");
  } catch {
    return null;
  }
}

export class PrismaInstitutionalIdentityStore
  implements InstitutionalAccountStorePort, ModuleEntitlementReader
{
  async isLicensed(municipalityId: string, moduleCode: PlatformModuleCode) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const moduleRecord = (
        await prismaFindMany(client, "modulo", {
          where: { codigo: moduleCode },
          take: 1,
        })
      )[0];
      if (!moduleRecord) return false;
      const entitlement = (
        await prismaFindMany(client, "prefeitura_modulo", {
          where: {
            prefeitura_id: prefeituraId,
            modulo_id: moduleRecord.id,
            status: "ATIVO",
          },
          take: 1,
        })
      )[0];
      return Boolean(entitlement);
    });
  }

  async resolveMunicipalityByHost(host: string) {
    const targetHost = normalizedHost(host);
    if (!targetHost) return null;
    for (const municipalityId of configuredMunicipalityIds()) {
      const config = await this.getEmailConfig(municipalityId);
      if (!config || normalizedHost(config.appUrl) !== targetHost) continue;
      const platformId = await this.resolvePlatformId(municipalityId);
      if (platformId) return { municipalityId, platformId };
    }
    return null;
  }

  async listMunicipalityIds() {
    return configuredMunicipalityIds();
  }

  async findPlatformAdminByEmailHashes(
    candidates: Parameters<
      InstitutionalAccountStorePort["findPlatformAdminByEmailHashes"]
    >[0],
  ) {
    const accounts: InstitutionalAccountRecord[] = [];
    for (const candidate of candidates) {
      const account = await this.findByEmailHash(
        candidate.municipalityId,
        candidate.emailLookupHash,
      );
      if (account?.isPlatformAdmin) accounts.push(account);
    }
    return accounts;
  }

  async resolvePlatformId(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const prefeitura = (
        await prismaFindMany(client, "prefeitura", {
          where: { id: prefeituraId },
          take: 1,
        })
      )[0];
      return typeof prefeitura?.plataforma_id === "string"
        ? prefeitura.plataforma_id
        : null;
    });
  }

  platformIdForMunicipality(municipalityId: string) {
    return this.resolvePlatformId(municipalityId);
  }

  async isSessionCurrent(
    municipalityId: string,
    userId: string,
    authVersion: number,
  ) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const link = (
        await prismaFindMany(client, "vinculo_usuario", {
          where: { prefeitura_id: prefeituraId, usuario_id: userId },
          take: 1,
        })
      )[0];
      return Boolean(
        link &&
          link.status === "ATIVO" &&
          Number(link.auth_version ?? 1) === authVersion,
      );
    });
  }

  async createAccount(account: InstitutionalAccountRecord) {
    const prefeituraId = resolveDatabasePrefeituraId(account.municipalityId);
    await withPrismaTenant(account.municipalityId, async (client) => {
      await prismaModel(client, "usuario").create({
        id: account.id,
        nome: account.name,
        ativo: account.active,
        email: null,
        identidade_externa: `local:${account.id}@vigia.invalid`,
        mfa_enabled: false,
        is_platform_admin: account.isPlatformAdmin,
      });
      await prismaModel(client, "vinculo_usuario").create({
        id: account.linkId,
        prefeitura_id: prefeituraId,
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
      });
      await prismaModel(client, "alocacao_usuario").create({
        id: crypto.randomUUID(),
        prefeitura_id: prefeituraId,
        vinculo_usuario_id: account.linkId,
        secretaria_id: account.secretariaId,
        unidade_id: account.unitId,
        inicio: new Date(),
        status: "ATIVO",
      });
    });
  }

  async resolveUnit(municipalityId: string, unitId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const unit = (
        await prismaFindMany(client, "unidade_organizacional", {
          where: { prefeitura_id: prefeituraId, id: unitId },
          take: 1,
        })
      )[0];
      return typeof unit?.secretaria_id === "string"
        ? unit.secretaria_id
        : null;
    });
  }

  async saveEmailConfig(
    municipalityId: string,
    config: Parameters<InstitutionalAccountStorePort["saveEmailConfig"]>[1],
  ) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    await withPrismaTenant(municipalityId, async (client) => {
      const existing = (
        await prismaFindMany(client, "configuracao_email_institucional", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        })
      )[0];
      const row = {
        id: existing?.id ?? crypto.randomUUID(),
        prefeitura_id: prefeituraId,
        provider: "BREVO",
        sender_name: config.senderName,
        sender_email_encrypted: config.senderEmailEncrypted,
        sender_email_lookup_hash: config.senderEmailLookupHash,
        ...(config.providerSecretCiphertext
          ? { provider_secret_ciphertext: config.providerSecretCiphertext }
          : {}),
        brand_name: config.brandName,
        brand_color: config.brandColor,
        app_url: config.appUrl,
        updated_at: new Date(),
      };
      await prismaModel(client, "configuracao_email_institucional").upsert({
        create: { ...row, created_at: new Date() },
        update: row,
        conflictOn: ["prefeitura_id"],
      });
    });
  }

  async getEmailConfig(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const row = (
        await prismaFindMany(client, "configuracao_email_institucional", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!row || typeof row.sender_email_encrypted !== "string") return null;
      return {
        senderName: String(row.sender_name ?? "VIGIA+"),
        senderEmailEncrypted: row.sender_email_encrypted,
        ...(typeof row.provider_secret_ciphertext === "string"
          ? { providerSecretCiphertext: row.provider_secret_ciphertext }
          : {}),
        brandName: String(row.brand_name ?? "VIGIA+"),
        brandColor: String(row.brand_color ?? "#006B4F"),
        appUrl: String(row.app_url ?? ""),
      };
    });
  }

  async findByEmailHash(municipalityId: string, emailLookupHash: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const link = (
        await prismaFindMany(client, "vinculo_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            email_lookup_hash: emailLookupHash,
          },
          take: 1,
        })
      )[0];
      if (!link) return null;
      const user = (
        await prismaFindMany(client, "usuario", {
          where: { id: link.usuario_id },
          take: 1,
        })
      )[0];
      const allocation = (
        await prismaFindMany(client, "alocacao_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            vinculo_usuario_id: link.id,
            status: "ATIVO",
          },
          take: 1,
        })
      )[0];
      return toAccount(municipalityId, link, user, allocation);
    });
  }

  async findById(municipalityId: string, userId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const link = (
        await prismaFindMany(client, "vinculo_usuario", {
          where: { prefeitura_id: prefeituraId, usuario_id: userId },
          take: 1,
        })
      )[0];
      if (!link) return null;
      const user = (
        await prismaFindMany(client, "usuario", {
          where: { id: userId },
          take: 1,
        })
      )[0];
      const allocation = (
        await prismaFindMany(client, "alocacao_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            vinculo_usuario_id: link.id,
            status: "ATIVO",
          },
          take: 1,
        })
      )[0];
      return toAccount(municipalityId, link, user, allocation);
    });
  }

  async listAccounts(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const links = (
        await prismaFindMany(client, "vinculo_usuario", {
          where: { prefeitura_id: prefeituraId },
        })
      ).filter((link) => typeof link.email_encrypted === "string");
      const accounts = await Promise.all(
        links.map(async (link) => {
          const user = (
            await prismaFindMany(client, "usuario", {
              where: { id: link.usuario_id },
              take: 1,
            })
          )[0];
          const allocation = (
            await prismaFindMany(client, "alocacao_usuario", {
              where: {
                prefeitura_id: prefeituraId,
                vinculo_usuario_id: link.id,
                status: "ATIVO",
              },
              take: 1,
            })
          )[0];
          return toAccount(municipalityId, link, user, allocation);
        }),
      );
      return accounts.filter(
        (account): account is InstitutionalAccountRecord => account !== null,
      );
    });
  }

  async saveAccount(account: InstitutionalAccountRecord) {
    const prefeituraId = resolveDatabasePrefeituraId(account.municipalityId);
    await withPrismaTenant(account.municipalityId, async (client) => {
      await prismaModel(client, "vinculo_usuario").upsert({
        create: {
          id: account.linkId,
          prefeitura_id: prefeituraId,
          usuario_id: account.id,
          status: account.active ? "ATIVO" : "INATIVO",
          vinculo_institucional: account.role,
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
        update: {
          password_hash: account.passwordHash,
          must_change_password: account.mustChangePassword,
          temp_password_expires_at: account.tempPasswordExpiresAt,
          failed_login_attempts: account.failedLoginAttempts,
          locked_until: account.lockedUntil,
          auth_version: account.authVersion,
        },
        conflictOn: ["prefeitura_id", "id"],
      });
    });
  }

  async recordEmail(
    input: Parameters<InstitutionalAccountStorePort["recordEmail"]>[0],
  ) {
    const prefeituraId = resolveDatabasePrefeituraId(input.municipalityId);
    const id = crypto.randomUUID();
    await withPrismaTenant(input.municipalityId, async (client) => {
      await prismaModel(client, "outbox_email").create({
        id,
        prefeitura_id: prefeituraId,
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
    });
    return id;
  }

  async updateEmail(
    id: string,
    municipalityId: string,
    update: Parameters<InstitutionalAccountStorePort["updateEmail"]>[2],
  ) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    await withPrismaTenant(municipalityId, async (client) => {
      const existing = (
        await prismaFindMany(client, "outbox_email", {
          where: { prefeitura_id: prefeituraId, id },
          take: 1,
        })
      )[0];
      if (!existing) throw new Error("EMAIL_OUTBOX_NOT_FOUND");
      await prismaModel(client, "outbox_email").upsert({
        create: { ...existing, status: update.status },
        update: {
          status: update.status,
          ...(update.providerMessageId
            ? { provider_message_id: update.providerMessageId }
            : {}),
          ...(update.lastError ? { last_error: update.lastError } : {}),
          ...(update.status === "ENVIADO" ? { sent_at: new Date() } : {}),
        },
        conflictOn: ["prefeitura_id", "id"],
      });
    });
  }
}
