import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { allowsDemoFallbacks } from "../../domain/runtime-mode";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_DERIVED_KEYS = 512;
const derivedKeys = new Map<string, Buffer>();
let cachedRootKey: Buffer | undefined;

function residentDataProtectionKey() {
  const configured = process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY;
  if (configured) {
    if (Buffer.byteLength(configured, "utf8") < 32)
      throw new Error(
        "VIGIA_RESIDENT_DATA_PROTECTION_KEY deve ter ao menos 32 bytes.",
      );
    return Buffer.from(configured, "utf8");
  }
  if (allowsDemoFallbacks()) {
    if (!cachedRootKey) cachedRootKey = randomBytes(32);
    return cachedRootKey;
  }
  throw new Error(
    "VIGIA_RESIDENT_DATA_PROTECTION_KEY deve estar configurada; fallback aleatório só é permitido em teste ou demo local explícita.",
  );
}

/** Valida no startup o segredo usado para cifrar dados sensíveis. */
export function assertResidentDataProtectionKeyConfigured() {
  residentDataProtectionKey();
}

function deriveKey(tenantId: string, purpose: "encryption" | "blind-index") {
  if (!tenantId.trim())
    throw new Error("Tenant obrigatório para proteger dados sensíveis.");
  const rootKey = residentDataProtectionKey();
  if (!cachedRootKey?.equals(rootKey)) {
    derivedKeys.clear();
    cachedRootKey = Buffer.from(rootKey);
  }
  const cacheKey = `${purpose}:${tenantId}`;
  const cached = derivedKeys.get(cacheKey);
  if (cached) {
    // Atualiza a ordem de uso para expirar chaves menos acessadas primeiro.
    derivedKeys.delete(cacheKey);
    derivedKeys.set(cacheKey, cached);
    return cached;
  }
  const key = Buffer.from(
    hkdfSync(
      "sha256",
      rootKey,
      Buffer.from("vigia-plus/resident-data/v1", "utf8"),
      Buffer.from(cacheKey, "utf8"),
      32,
    ),
  );
  derivedKeys.set(cacheKey, key);
  if (derivedKeys.size > MAX_DERIVED_KEYS) {
    const oldest = derivedKeys.keys().next().value;
    if (oldest) derivedKeys.delete(oldest);
  }
  return key;
}

export function encryptSensitiveField(
  plaintext: string,
  tenantId: string,
): string {
  if (typeof plaintext !== "string")
    throw new TypeError("O campo sensível deve ser texto.");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(
    "aes-256-gcm",
    deriveKey(tenantId, "encryption"),
    iv,
    { authTagLength: TAG_BYTES },
  );
  cipher.setAAD(Buffer.from(tenantId, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptSensitiveField(
  ciphertext: string,
  tenantId: string,
): string {
  try {
    const [version, ivText, tagText, encryptedText, extra] =
      ciphertext.split(".");
    if (
      version !== "v1" ||
      !ivText ||
      !tagText ||
      encryptedText === undefined ||
      extra !== undefined
    )
      throw new Error("Formato de campo cifrado inválido.");
    const iv = Buffer.from(ivText, "base64url");
    const tag = Buffer.from(tagText, "base64url");
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES)
      throw new Error("Formato de campo cifrado inválido.");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveKey(tenantId, "encryption"),
      iv,
      { authTagLength: TAG_BYTES },
    );
    decipher.setAAD(Buffer.from(tenantId, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedText, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Campo sensível adulterado ou tenant incompatível.");
  }
}

const institutionalEmailTenant = (tenantId: string) =>
  `${tenantId}:institutional-email:v1`;
const institutionalSettingTenant = (tenantId: string) =>
  `${tenantId}:institutional-email-setting:v1`;

/** E-mail de conta institucional: chave HKDF separada dos dados de morador. */
export function encryptInstitutionalEmail(
  email: string,
  municipalityId: string,
): string {
  const normalized = email.trim().toLocaleLowerCase("pt-BR");
  if (!normalized || !municipalityId.trim())
    throw new Error("E-mail e instituição são obrigatórios.");
  return encryptSensitiveField(
    normalized,
    institutionalEmailTenant(municipalityId),
  );
}

export function decryptInstitutionalEmail(
  ciphertext: string,
  municipalityId: string,
): string {
  return decryptSensitiveField(
    ciphertext,
    institutionalEmailTenant(municipalityId),
  );
}

/** Lookup HMAC estável e separado por instituição; e-mail puro não vira índice. */
export function computeInstitutionalEmailLookupHash(
  email: string,
  municipalityId: string,
): string {
  const normalized = email.trim().toLocaleLowerCase("pt-BR");
  if (!normalized || !municipalityId.trim())
    throw new Error("E-mail e instituição são obrigatórios.");
  return createHmac(
    "sha256",
    deriveKey(institutionalEmailTenant(municipalityId), "blind-index"),
  )
    .update(normalized, "utf8")
    .digest("hex");
}

export function encryptInstitutionalEmailSetting(
  value: string,
  municipalityId: string,
) {
  return encryptSensitiveField(
    value,
    institutionalSettingTenant(municipalityId),
  );
}

export function decryptInstitutionalEmailSetting(
  value: string,
  municipalityId: string,
) {
  return decryptSensitiveField(
    value,
    institutionalSettingTenant(municipalityId),
  );
}

export function computeBlindIndex(cpf: string, tenantId: string): string {
  const normalized = cpf.replace(/\D/g, "");
  if (normalized.length !== 11)
    throw new Error("CPF inválido para índice de busca.");
  return createHmac("sha256", deriveKey(tenantId, "blind-index"))
    .update(normalized, "utf8")
    .digest("hex");
}
