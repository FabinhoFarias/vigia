import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeBlindIndex,
  decryptSensitiveField,
  encryptSensitiveField,
} from "../../../core/adapters/security/field-cipher";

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
