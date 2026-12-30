import crypto from "node:crypto";
import { BcryptPasswordHasher } from "../core/adapters/security/bcrypt-password-hasher";
import {
  computeInstitutionalEmailLookupHash,
  decryptInstitutionalEmail,
  decryptInstitutionalEmailSetting,
  encryptInstitutionalEmail,
} from "../core/adapters/security/field-cipher";
import {
  BrevoInstitutionalEmail,
  temporaryPasswordEmail,
} from "../core/adapters/email/brevo-institutional-email";
import type { InstitutionalAccountRecord } from "../core/application/ports/institutional-identity-store";
import { closePrismaClient } from "../database/prisma/prisma-client";
import { PrismaInstitutionalIdentityStore } from "../database/prisma-adapters/prisma-institutional-identity-store";
import { bootstrapInitialTestTenant } from "./support/prisma-test-tenant-bootstrap";
import {
  resolveDatabaseUrls,
  supabaseProjectRefFromConnectionString,
  supabaseProjectRefFromUrl,
} from "../server/load-environment";

type BootstrapInput = {
  municipalityId: string;
  name: string;
  email: string;
  unitId?: string;
  createTestTenant?: boolean;
  municipalityName?: string;
  unitName?: string;
  temporaryPassword?: string;
};

export function assertSupabaseTestProject(
  configuredProjectRef: string | undefined,
  supabaseUrl: string | undefined,
  databaseUrl: string,
  migrationDatabaseUrl: string,
) {
  const expected =
    configuredProjectRef?.trim().toLowerCase() ||
    supabaseProjectRefFromUrl(supabaseUrl) ||
    supabaseProjectRefFromConnectionString(databaseUrl);
  const configured = [
    supabaseProjectRefFromConnectionString(databaseUrl),
    supabaseProjectRefFromConnectionString(migrationDatabaseUrl),
  ];
  if (!expected || configured.some((projectRef) => projectRef !== expected))
    throw new Error("BOOTSTRAP_DATABASE_PROJECT_MISMATCH");
}

export function validateBootstrapInput(value: unknown): BootstrapInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("BOOTSTRAP_INPUT_INVALID");
  const input = value as Record<string, unknown>;
  const requiredStrings = ["municipalityId", "name", "email"] as const;
  if (requiredStrings.some((key) => typeof input[key] !== "string"))
    throw new Error("BOOTSTRAP_INPUT_INVALID");
  if (
    (typeof input.createTestTenant !== "undefined" &&
      typeof input.createTestTenant !== "boolean") ||
    (typeof input.unitId !== "undefined" && typeof input.unitId !== "string") ||
    (typeof input.municipalityName !== "undefined" &&
      typeof input.municipalityName !== "string") ||
    (typeof input.unitName !== "undefined" &&
      typeof input.unitName !== "string")
  )
    throw new Error("BOOTSTRAP_INPUT_INVALID");
  const createTestTenant = input.createTestTenant === true;
  if (
    typeof input.temporaryPassword !== "undefined" &&
    typeof input.temporaryPassword !== "string"
  )
    throw new Error("BOOTSTRAP_INPUT_INVALID");
  const normalized = {
    municipalityId: (input.municipalityId as string).trim(),
    name: (input.name as string).trim(),
    email: (input.email as string).trim().toLocaleLowerCase("pt-BR"),
    ...(typeof input.unitId === "string"
      ? { unitId: input.unitId.trim() }
      : {}),
    ...(createTestTenant ? { createTestTenant: true } : {}),
    ...(typeof input.municipalityName === "string"
      ? { municipalityName: input.municipalityName.trim() }
      : {}),
    ...(typeof input.unitName === "string"
      ? { unitName: input.unitName.trim() }
      : {}),
    ...(typeof input.temporaryPassword === "string"
      ? { temporaryPassword: input.temporaryPassword }
      : {}),
  };
  if (
    !normalized.municipalityId ||
    normalized.municipalityId.length > 100 ||
    normalized.name.length < 2 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email) ||
    (createTestTenant &&
      (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized.municipalityId) ||
        !normalized.municipalityName ||
        normalized.municipalityName.length < 2)) ||
    (!createTestTenant && !normalized.unitId) ||
    (normalized.unitName !== undefined && normalized.unitName.length < 2)
  )
    throw new Error("BOOTSTRAP_INPUT_INVALID");
  if (normalized.temporaryPassword && normalized.temporaryPassword.length < 16)
    throw new Error("BOOTSTRAP_TEMP_PASSWORD_TOO_SHORT");
  return normalized;
}

function emailFailureCode(error: unknown) {
  if (!(error instanceof Error)) return "EMAIL_PROVIDER_UNAVAILABLE";
  if (
    error.message === "EMAIL_TRANSPORT_NOT_CONFIGURED" ||
    error.message === "EMAIL_PROVIDER_MESSAGE_ID_MISSING" ||
    /^EMAIL_PROVIDER_HTTP_[1-5]\d{2}$/.test(error.message)
  )
    return error.message;
  return "EMAIL_PROVIDER_UNAVAILABLE";
}

function readInput(): Promise<BootstrapInput> {
  return new Promise((resolve, reject) => {
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk: string) => {
      raw += chunk;
      if (raw.length > 32_768) {
        reject(new Error("BOOTSTRAP_INPUT_TOO_LARGE"));
        process.stdin.pause();
      }
    });
    process.stdin.on("end", () => {
      try {
        resolve(validateBootstrapInput(JSON.parse(raw)));
      } catch {
        reject(new Error("BOOTSTRAP_INPUT_INVALID"));
      }
    });
    process.stdin.on("error", () =>
      reject(new Error("BOOTSTRAP_INPUT_INVALID")),
    );
    process.stdin.resume();
  });
}

async function bootstrap() {
  if (process.env.NODE_ENV === "production")
    throw new Error("BOOTSTRAP_PRODUCTION_FORBIDDEN");
  if (!process.argv.includes("--confirm-test"))
    throw new Error("BOOTSTRAP_TEST_CONFIRMATION_REQUIRED");
  if (
    process.argv.includes("--skip-email") &&
    process.argv.includes("--send-email")
  )
    throw new Error("BOOTSTRAP_EMAIL_MODE_INVALID");
  const skipEmail = process.argv.includes("--skip-email");
  const input = await readInput();
  if (input.createTestTenant !== process.argv.includes("--create-test-tenant"))
    throw new Error("BOOTSTRAP_TENANT_MODE_MISMATCH");
  const databaseUrls = resolveDatabaseUrls(process.env);
  if (!databaseUrls.databaseUrl || !databaseUrls.migrationDatabaseUrl)
    throw new Error("BOOTSTRAP_DATABASE_URLS_REQUIRED");
  assertSupabaseTestProject(
    process.env.SUPABASE_PROJECT_REF,
    process.env.SUPABASE_URL,
    databaseUrls.databaseUrl,
    databaseUrls.migrationDatabaseUrl,
  );
  if (skipEmail && !input.temporaryPassword)
    throw new Error("BOOTSTRAP_SKIP_EMAIL_REQUIRES_TEMP_PASSWORD");

  const store = new PrismaInstitutionalIdentityStore();
  let activeMunicipalityId = input.municipalityId;
  let unitId = input.unitId;
  let municipalityName = input.municipalityId;
  if (input.createTestTenant) {
    const tenant = await bootstrapInitialTestTenant({
      municipalityId: input.municipalityId,
      municipalityName: input.municipalityName!,
      unitName: input.unitName ?? "Administração da plataforma",
    });
    activeMunicipalityId = tenant.municipalityId;
    unitId = tenant.unitId;
    municipalityName = input.municipalityName!;
    console.info("Estrutura inicial do município de teste pronta", {
      municipalityId: activeMunicipalityId,
    });
  }
  if (!unitId) throw new Error("BOOTSTRAP_UNIT_REQUIRED");
  const platformId = await store.resolvePlatformId(activeMunicipalityId);
  if (!platformId) throw new Error("BOOTSTRAP_PLATFORM_NOT_FOUND");
  const unitSecretaryId = await store.resolveUnit(activeMunicipalityId, unitId);
  if (!unitSecretaryId) throw new Error("BOOTSTRAP_UNIT_NOT_FOUND");

  const email = input.email;
  const emailLookupHash = computeInstitutionalEmailLookupHash(
    email,
    activeMunicipalityId,
  );
  const existingAccount = await store.findByEmailHash(
    activeMunicipalityId,
    emailLookupHash,
  );
  for (const municipalityId of await store.listMunicipalityIds()) {
    if ((await store.resolvePlatformId(municipalityId)) !== platformId)
      continue;
    for (const account of await store.listAccounts(municipalityId)) {
      if (
        account.isPlatformAdmin &&
        account.role === "ADMIN" &&
        account.id !== existingAccount?.id
      )
        throw new Error("BOOTSTRAP_GLOBAL_ADMIN_ALREADY_EXISTS");
    }
  }

  const now = new Date();
  const temporaryPassword =
    input.temporaryPassword ?? crypto.randomBytes(24).toString("base64url");
  const account: InstitutionalAccountRecord = {
    id: existingAccount?.id ?? crypto.randomUUID(),
    linkId: existingAccount?.linkId ?? crypto.randomUUID(),
    municipalityId: activeMunicipalityId,
    name: input.name,
    role: "ADMIN",
    unitId: existingAccount?.unitId ?? unitId,
    secretariaId: existingAccount?.secretariaId ?? unitSecretaryId,
    emailEncrypted: encryptInstitutionalEmail(email, activeMunicipalityId),
    emailLookupHash,
    passwordHash: await new BcryptPasswordHasher().hash(temporaryPassword),
    mustChangePassword: true,
    tempPasswordExpiresAt: new Date(now.getTime() + 48 * 60 * 60_000),
    passwordChangedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    authVersion: (existingAccount?.authVersion ?? 0) + 1,
    isPlatformAdmin: true,
    active: true,
  };
  await store.bootstrapPlatformAdmin(account, existingAccount?.id);

  let emailStatus = "OMITIDO";
  if (!skipEmail) {
    const outboxId = await store.recordEmail({
      municipalityId: activeMunicipalityId,
      recipientEncrypted: account.emailEncrypted,
      recipientLookupHash: account.emailLookupHash,
      status: "PENDENTE",
    });
    try {
      const config = await store.getEmailConfig(activeMunicipalityId);
      const template = temporaryPasswordEmail({
        name: account.name,
        password: temporaryPassword,
        municipalityName,
        ...(config
          ? {
              brandName: config.brandName,
              brandColor: config.brandColor,
              appUrl: config.appUrl,
            }
          : {}),
      });
      const result = await new BrevoInstitutionalEmail().send({
        municipalityId: activeMunicipalityId,
        to: email,
        subject: template.subject,
        html: template.html,
        ...(config
          ? {
              senderEmail: decryptInstitutionalEmail(
                config.senderEmailEncrypted,
                activeMunicipalityId,
              ),
              senderName: config.senderName,
              ...(config.providerSecretCiphertext
                ? {
                    apiKey: decryptInstitutionalEmailSetting(
                      config.providerSecretCiphertext,
                      activeMunicipalityId,
                    ),
                  }
                : {}),
            }
          : {}),
      });
      await store.updateEmail(outboxId, activeMunicipalityId, {
        status: "ENVIADO",
        providerMessageId: result.messageId,
      });
      emailStatus = "ENVIADO";
    } catch (error) {
      const failureCode = emailFailureCode(error);
      await store.updateEmail(outboxId, activeMunicipalityId, {
        status: "FALHOU",
        lastError: failureCode,
      });
      console.error("Falha no envio da credencial temporária", {
        code: failureCode,
      });
      throw new Error("BOOTSTRAP_EMAIL_DELIVERY_FAILED");
    }
  }

  // Log only the action and tenant scope; never email, password, token or DB URL.
  const actorHash = crypto
    .createHash("sha256")
    .update(`${activeMunicipalityId}:${emailLookupHash}`)
    .digest("hex")
    .slice(0, 16);
  console.info("Bootstrap controlado do ADMIN global concluído", {
    municipalityId: activeMunicipalityId,
    actorHash,
    emailStatus,
  });
}

if (require.main === module) {
  void bootstrap()
    .catch(() => {
      console.error(
        "Bootstrap não concluído; detalhes sensíveis foram ocultados.",
      );
      process.exitCode = 1;
    })
    .finally(() => closePrismaClient());
}
