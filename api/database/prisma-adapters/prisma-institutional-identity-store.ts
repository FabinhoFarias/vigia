import crypto from "node:crypto";
import type {
  InstitutionalAccountRecord,
  InstitutionalAccountStorePort,
} from "../../core/application/ports/institutional-identity-store";
import type { ModuleEntitlementReader } from "../../core/application/module-entitlement-guard";
import { type PlatformModuleCode } from "../../core/domain/module-entitlement";
import { normalizeInstitutionHost } from "../../core/domain/institution-host";
import {
  getPrismaClient,
  resolveDatabasePrefeituraId,
  withPrismaTenant,
  withPrismaTransaction,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import {
  PrismaPersistenceError,
  translatePrismaError,
} from "../prisma/prisma-errors";

type Row = Record<string, unknown>;
const accountRoles = new Set([
  "ADMIN",
  "GESTOR",
  "EPIDEMIOLOGISTA",
  "AGENTE_CAMPO",
  "DIGITADOR",
  "LABORATORISTA",
  "PROFISSIONAL_APS",
]);

function invalidAccountRecord(): never {
  throw new PrismaPersistenceError(
    "O vínculo institucional contém dados obrigatórios ausentes ou inválidos.",
    "PERSISTENCE_CHECK_CONFLICT",
    409,
  );
}

function nullableDate(value: unknown): Date | null {
  if (value === null || typeof value === "undefined") return null;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  return invalidAccountRecord();
}

function toAccount(
  municipalityId: string,
  link: Row,
  user: Row | undefined,
  allocation: Row | undefined,
): InstitutionalAccountRecord | null {
  const credentialFields = [
    link.email_encrypted,
    link.email_lookup_hash,
    link.password_hash,
  ];
  if (credentialFields.every((value) => value === null || value === undefined))
    return null;
  if (
    !user ||
    typeof user.nome !== "string" ||
    !user.nome.trim() ||
    typeof user.ativo !== "boolean" ||
    typeof user.is_platform_admin !== "boolean" ||
    typeof allocation?.unidade_id !== "string" ||
    typeof allocation.secretaria_id !== "string" ||
    typeof link.email_encrypted !== "string" ||
    !link.email_encrypted ||
    typeof link.email_lookup_hash !== "string" ||
    !link.email_lookup_hash ||
    typeof link.password_hash !== "string" ||
    !link.password_hash ||
    typeof link.vinculo_institucional !== "string" ||
    !accountRoles.has(link.vinculo_institucional) ||
    typeof link.status !== "string" ||
    !["ATIVO", "INATIVO", "SUSPENSO", "ENCERRADO", "PENDENTE"].includes(
      link.status,
    ) ||
    !Number.isSafeInteger(link.failed_login_attempts) ||
    Number(link.failed_login_attempts) < 0 ||
    !Number.isSafeInteger(link.auth_version) ||
    Number(link.auth_version) < 1
  )
    return invalidAccountRecord();
  const cpfEncrypted = user.cpf_ciphertext;
  const cpfLookupHash = user.cpf_blind_index;
  const avatarReference = user.avatar_url;
  const functions = link.funcoes_operacionais;
  if (
    (cpfEncrypted != null && typeof cpfEncrypted !== "string") ||
    (cpfLookupHash != null && typeof cpfLookupHash !== "string") ||
    (avatarReference != null && typeof avatarReference !== "string") ||
    typeof user.mfa_enabled !== "boolean" ||
    (functions != null && !Array.isArray(functions))
  )
    return invalidAccountRecord();
  if (
    (typeof cpfEncrypted === "string") !==
      (typeof cpfLookupHash === "string") ||
    (Array.isArray(functions) &&
      functions.some((value) => typeof value !== "string"))
  )
    return invalidAccountRecord();
  return {
    id: String(link.usuario_id),
    linkId: String(link.id),
    municipalityId,
    name: user.nome,
    role: link.vinculo_institucional,
    unitId: String(allocation.unidade_id),
    secretariaId: String(allocation.secretaria_id),
    emailEncrypted: link.email_encrypted,
    emailLookupHash: link.email_lookup_hash,
    passwordHash: link.password_hash,
    mustChangePassword:
      typeof link.must_change_password === "boolean"
        ? link.must_change_password
        : invalidAccountRecord(),
    tempPasswordExpiresAt: nullableDate(link.temp_password_expires_at),
    passwordChangedAt: nullableDate(link.password_changed_at),
    failedLoginAttempts: Number(link.failed_login_attempts),
    lockedUntil: nullableDate(link.locked_until),
    authVersion: Number(link.auth_version),
    isPlatformAdmin: user.is_platform_admin,
    active: link.status === "ATIVO" && user.ativo,
    cpfEncrypted: typeof cpfEncrypted === "string" ? cpfEncrypted : null,
    cpfLookupHash: typeof cpfLookupHash === "string" ? cpfLookupHash : null,
    mfaEnabled: user.mfa_enabled,
    avatarReference:
      typeof avatarReference === "string" ? avatarReference : null,
    operationalFunctions: Array.isArray(functions)
      ? ([...functions] as string[])
      : [],
  };
}

function accountAllocation(link: Row, allocations: Row[]): Row | undefined {
  const activeAllocations = allocations.filter(
    (allocation) => allocation.status === "ATIVO",
  );
  if (activeAllocations.length > 1) return invalidAccountRecord();
  const active = activeAllocations[0];
  if (link.status === "ATIVO") {
    if (!active) return invalidAccountRecord();
    return active;
  }
  return active ?? allocations[0];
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
    const targetHost = normalizeInstitutionHost(host);
    if (!targetHost)
      throw new PrismaPersistenceError(
        "O host institucional é inválido.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    // This is the canonical domain record and the sole pre-authentication
    // lookup. It exposes only tenant ID, platform ID and app URL.
    const client = await getPrismaClient();
    const matches = await client.transaction((transaction) =>
      prismaFindMany(transaction, "tenant_host_directory"),
    );
    const resolved = matches.filter(
      (row) =>
        typeof row.prefeitura_id === "string" &&
        typeof row.app_url === "string" &&
        normalizeInstitutionHost(row.app_url) === targetHost,
    );
    if (resolved.length === 0)
      throw new PrismaPersistenceError(
        "Nenhuma prefeitura está configurada para este host.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (resolved.length > 1)
      throw new PrismaPersistenceError(
        "O host institucional está associado a mais de uma prefeitura.",
        "PERSISTENCE_UNIQUE_CONFLICT",
        409,
      );
    const row = resolved[0]!;
    const municipalityId = String(row.prefeitura_id);
    const platformId = await this.resolvePlatformId(municipalityId);
    if (!platformId)
      throw new PrismaPersistenceError(
        "A prefeitura resolvida não possui plataforma institucional válida.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    return {
      municipalityId,
      platformId,
    };
  }

  async listMunicipalityIds() {
    const client = await getPrismaClient();
    const rows = await client.transaction((transaction) =>
      prismaFindMany(transaction, "tenant_host_directory"),
    );
    return rows.map((row) => String(row.prefeitura_id));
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
      if (!link) return false;
      const storedVersion = link.auth_version;
      if (!Number.isSafeInteger(storedVersion) || Number(storedVersion) < 1)
        throw new PrismaPersistenceError(
          "A versão de autenticação persistida é inválida.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      return link.status === "ATIVO" && Number(storedVersion) === authVersion;
    });
  }

  async createAccount(account: InstitutionalAccountRecord) {
    const prefeituraId = resolveDatabasePrefeituraId(account.municipalityId);
    try {
      await withPrismaTransaction(() =>
        withPrismaTenant(account.municipalityId, async (client) => {
          const unit = (
            await prismaFindMany(client, "unidade_organizacional", {
              where: { prefeitura_id: prefeituraId, id: account.unitId },
              take: 1,
            })
          )[0];
          if (
            !unit ||
            unit.prefeitura_id !== prefeituraId ||
            unit.secretaria_id !== account.secretariaId
          )
            throw new PrismaPersistenceError(
              "A unidade informada não pertence à secretaria e prefeitura autorizadas.",
              "PERSISTENCE_FK_CONFLICT",
              409,
            );

          await prismaModel(client, "usuario").create({
            id: account.id,
            nome: account.name,
            ativo: account.active,
            email: null,
            identidade_externa: `local:${account.id}@vigia.invalid`,
            cpf_ciphertext: account.cpfEncrypted ?? null,
            cpf_blind_index: account.cpfLookupHash ?? null,
            mfa_enabled: false,
            is_platform_admin: account.isPlatformAdmin,
            avatar_url: account.avatarReference ?? null,
          });
          await prismaModel(client, "vinculo_usuario").create({
            id: account.linkId,
            prefeitura_id: prefeituraId,
            usuario_id: account.id,
            status: account.active ? "ATIVO" : "INATIVO",
            vinculo_institucional: account.role,
            funcoes_operacionais: account.operationalFunctions ?? [],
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
        }),
      );
    } catch (error) {
      throw translatePrismaError(error);
    }
  }

  /** CLI-only controlled bootstrap; deliberately not exposed by HTTP. */
  async bootstrapPlatformAdmin(
    account: InstitutionalAccountRecord,
    existingUserId?: string,
  ) {
    const prefeituraId = resolveDatabasePrefeituraId(account.municipalityId);
    await withPrismaTenant(account.municipalityId, async (client) => {
      const existingLink = existingUserId
        ? (
            await prismaFindMany(client, "vinculo_usuario", {
              where: {
                prefeitura_id: prefeituraId,
                usuario_id: existingUserId,
              },
              take: 1,
            })
          )[0]
        : undefined;
      if (existingUserId && !existingLink)
        throw new Error("BOOTSTRAP_ACCOUNT_NOT_FOUND_IN_TENANT");

      const userId = existingLink
        ? String(existingLink.usuario_id)
        : account.id;
      const linkId = existingLink ? String(existingLink.id) : account.linkId;
      await prismaModel(client, "usuario").upsert({
        create: {
          id: userId,
          nome: account.name,
          ativo: true,
          email: null,
          identidade_externa: `local:${userId}@vigia.invalid`,
          mfa_enabled: false,
          is_platform_admin: true,
        },
        update: {
          nome: account.name,
          ativo: true,
          is_platform_admin: true,
        },
        conflictOn: ["id"],
      });
      await prismaModel(client, "vinculo_usuario").upsert({
        create: {
          id: linkId,
          prefeitura_id: prefeituraId,
          usuario_id: userId,
          status: "ATIVO",
          vinculo_institucional: "ADMIN",
          funcoes_operacionais: ["ADMIN"],
          email_encrypted: account.emailEncrypted,
          email_lookup_hash: account.emailLookupHash,
          password_hash: account.passwordHash,
          must_change_password: true,
          temp_password_expires_at: account.tempPasswordExpiresAt,
          password_changed_at: null,
          failed_login_attempts: 0,
          locked_until: null,
          auth_version: account.authVersion,
        },
        update: {
          status: "ATIVO",
          vinculo_institucional: "ADMIN",
          funcoes_operacionais: ["ADMIN"],
          email_encrypted: account.emailEncrypted,
          email_lookup_hash: account.emailLookupHash,
          password_hash: account.passwordHash,
          must_change_password: true,
          temp_password_expires_at: account.tempPasswordExpiresAt,
          password_changed_at: null,
          failed_login_attempts: 0,
          locked_until: null,
          auth_version: account.authVersion,
        },
        conflictOn: ["prefeitura_id", "id"],
      });

      if (!existingLink) {
        await prismaModel(client, "alocacao_usuario").create({
          id: crypto.randomUUID(),
          prefeitura_id: prefeituraId,
          vinculo_usuario_id: linkId,
          secretaria_id: account.secretariaId,
          unidade_id: account.unitId,
          inicio: new Date(),
          status: "ATIVO",
        });
      }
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
      const row = {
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
        updated_at: new Date(),
      };
      await prismaModel(client, "configuracao_institucional_prefeitura").upsert(
        {
          create: { ...row, created_at: new Date() },
          update: row,
          conflictOn: ["prefeitura_id"],
        },
      );
      await prismaModel(client, "tenant_host_directory").upsert({
        create: {
          prefeitura_id: prefeituraId,
          app_url: config.appUrl,
        },
        update: { app_url: config.appUrl },
        conflictOn: ["prefeitura_id"],
      });
    });
  }

  async getEmailConfig(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const row = (
        await prismaFindMany(client, "configuracao_institucional_prefeitura", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!row) return null;
      const hostEntry = (
        await prismaFindMany(client, "tenant_host_directory", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        })
      )[0];
      if (
        typeof row.sender_name !== "string" ||
        !row.sender_name.trim() ||
        typeof row.sender_email_encrypted !== "string" ||
        !row.sender_email_encrypted ||
        typeof row.brand_name !== "string" ||
        !row.brand_name.trim() ||
        typeof row.brand_color !== "string" ||
        !/^#[\da-f]{6}$/i.test(row.brand_color) ||
        typeof hostEntry?.app_url !== "string" ||
        !hostEntry.app_url.trim()
      )
        throw new PrismaPersistenceError(
          "A configuração institucional de e-mail e marca está incompleta.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      return {
        senderName: row.sender_name,
        senderEmailEncrypted: row.sender_email_encrypted,
        ...(typeof row.provider_secret_ciphertext === "string"
          ? { providerSecretCiphertext: row.provider_secret_ciphertext }
          : {}),
        brandName: row.brand_name,
        brandColor: row.brand_color,
        appUrl: hostEntry.app_url,
      };
    });
  }

  async updateInstitutionalAppUrl(municipalityId: string, appUrl: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const existing = (
        await prismaFindMany(client, "configuracao_institucional_prefeitura", {
          where: { prefeitura_id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!existing) return false;
      await prismaModel(client, "tenant_host_directory").upsert({
        create: {
          prefeitura_id: prefeituraId,
          app_url: appUrl,
        },
        update: { app_url: appUrl },
        conflictOn: ["prefeitura_id"],
      });
      return true;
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
      const allocations = await prismaFindMany(client, "alocacao_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          vinculo_usuario_id: link.id,
        },
        orderBy: { inicio: "desc" },
      });
      const allocation = accountAllocation(link, allocations);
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
      const allocations = await prismaFindMany(client, "alocacao_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          vinculo_usuario_id: link.id,
        },
        orderBy: { inicio: "desc" },
      });
      const allocation = accountAllocation(link, allocations);
      return toAccount(municipalityId, link, user, allocation);
    });
  }

  async listAccounts(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const links = await prismaFindMany(client, "vinculo_usuario", {
        where: { prefeitura_id: prefeituraId },
      });
      const accounts = await Promise.all(
        links.map(async (link) => {
          const user = (
            await prismaFindMany(client, "usuario", {
              where: { id: link.usuario_id },
              take: 1,
            })
          )[0];
          const allocations = await prismaFindMany(client, "alocacao_usuario", {
            where: {
              prefeitura_id: prefeituraId,
              vinculo_usuario_id: link.id,
            },
            orderBy: { inicio: "desc" },
          });
          const allocation = accountAllocation(link, allocations);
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
      await prismaModel(client, "usuario").upsert({
        create: {
          id: account.id,
          nome: account.name,
          ativo: account.active,
          email: null,
          identidade_externa: `local:${account.id}@vigia.invalid`,
          cpf_ciphertext: account.cpfEncrypted ?? null,
          cpf_blind_index: account.cpfLookupHash ?? null,
          mfa_enabled: account.mfaEnabled ?? false,
          is_platform_admin: account.isPlatformAdmin,
          avatar_url: account.avatarReference ?? null,
        },
        update: {
          nome: account.name,
          ativo: account.active,
          cpf_ciphertext: account.cpfEncrypted ?? null,
          cpf_blind_index: account.cpfLookupHash ?? null,
          avatar_url: account.avatarReference ?? null,
        },
        conflictOn: ["id"],
      });
      await prismaModel(client, "vinculo_usuario").upsert({
        create: {
          id: account.linkId,
          prefeitura_id: prefeituraId,
          usuario_id: account.id,
          status: account.active ? "ATIVO" : "INATIVO",
          vinculo_institucional: account.role,
          funcoes_operacionais: account.operationalFunctions ?? [],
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
          status: account.active ? "ATIVO" : "INATIVO",
          vinculo_institucional: account.role,
          email_encrypted: account.emailEncrypted,
          email_lookup_hash: account.emailLookupHash,
          funcoes_operacionais: account.operationalFunctions ?? [],
          password_hash: account.passwordHash,
          must_change_password: account.mustChangePassword,
          temp_password_expires_at: account.tempPasswordExpiresAt,
          password_changed_at: account.passwordChangedAt,
          failed_login_attempts: account.failedLoginAttempts,
          locked_until: account.lockedUntil,
          auth_version: account.authVersion,
        },
        conflictOn: ["prefeitura_id", "id"],
      });

      const allocations = await prismaFindMany(client, "alocacao_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          vinculo_usuario_id: account.linkId,
        },
        orderBy: { inicio: "desc" },
      });
      const latest = allocations[0];
      const currentUnitId = latest?.unidade_id ?? null;
      const currentSecretariaId = latest?.secretaria_id ?? null;
      const needsNewAllocation =
        !latest ||
        currentUnitId !== account.unitId ||
        currentSecretariaId !== account.secretariaId;
      if (
        latest &&
        (needsNewAllocation || !account.active) &&
        latest.status === "ATIVO"
      ) {
        await prismaModel(client, "alocacao_usuario").upsert({
          create: {
            id: latest.id,
            prefeitura_id: prefeituraId,
            vinculo_usuario_id: account.linkId,
            secretaria_id: currentSecretariaId,
            unidade_id: currentUnitId,
            inicio: latest.inicio,
            fim: new Date(),
            status: "INATIVO",
          },
          update: { status: "INATIVO", fim: new Date() },
          conflictOn: ["id"],
        });
      }
      if (
        needsNewAllocation ||
        (account.active && latest?.status !== "ATIVO")
      ) {
        await prismaModel(client, "alocacao_usuario").create({
          id: crypto.randomUUID(),
          prefeitura_id: prefeituraId,
          vinculo_usuario_id: account.linkId,
          secretaria_id: account.secretariaId,
          unidade_id: account.unitId,
          inicio: new Date(),
          fim: null,
          status: account.active ? "ATIVO" : "INATIVO",
        });
      }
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
      if (!existing)
        throw new PrismaPersistenceError(
          "O registro de envio de e-mail não foi encontrado.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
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
