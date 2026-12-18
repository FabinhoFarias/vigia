import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertResidentDataProtectionKeyConfigured,
  computeBlindIndex,
  decryptSensitiveField,
  encryptSensitiveField,
} from "../../../core/adapters/security/field-cipher";

test("produção exige chave de proteção configurada no boot", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousKey = process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY;
  Reflect.set(process.env, "NODE_ENV", "production");
  delete process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY;
  try {
    assert.throws(() => assertResidentDataProtectionKeyConfigured());
    process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY = "short";
    assert.throws(() => assertResidentDataProtectionKeyConfigured());
    process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY = "x".repeat(32);
    assert.doesNotThrow(() => assertResidentDataProtectionKeyConfigured());
  } finally {
    if (previousNodeEnv === undefined)
      Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previousNodeEnv);
    if (previousKey === undefined)
      delete process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY;
    else process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY = previousKey;
  }
});

test("derivação de chave mantém escopo por tenant e observa rotação", () => {
  const previousKey = process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY;
  process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY =
    "test-resident-data-protection-key-primary";
  try {
    const ciphertext = encryptSensitiveField("Moradora de teste", "tenant-a");
    const index = computeBlindIndex("123.456.789-01", "tenant-a");

    assert.equal(
      decryptSensitiveField(ciphertext, "tenant-a"),
      "Moradora de teste",
    );
    assert.throws(() => decryptSensitiveField(ciphertext, "tenant-b"));
    assert.notEqual(index, computeBlindIndex("123.456.789-01", "tenant-b"));
    assert.equal(index, computeBlindIndex("123.456.789-01", "tenant-a"));

    process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY =
      "test-resident-data-protection-key-rotated";
    assert.throws(() => decryptSensitiveField(ciphertext, "tenant-a"));
  } finally {
    if (previousKey === undefined)
      delete process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY;
    else process.env.VIGIA_RESIDENT_DATA_PROTECTION_KEY = previousKey;
  }
});
