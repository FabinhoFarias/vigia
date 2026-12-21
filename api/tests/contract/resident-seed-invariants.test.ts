import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeBlindIndex,
  decryptSensitiveField,
} from "../../core/adapters/security/field-cipher";
import { createMockResidentRows } from "../../database/mock/data/residents";

function hasValidCpfDigits(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (value: string, weight: number) => {
    const remainder =
      [...value].reduce(
        (sum, number, index) => sum + Number(number) * (weight - index),
        0,
      ) % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  return (
    digit(cpf.slice(0, 9), 10) === Number(cpf[9]) &&
    digit(cpf.slice(0, 10), 11) === Number(cpf[10])
  );
}

test("cada imóvel mock tem dois responsáveis com CPF válido e índice único", () => {
  const properties = Array.from({ length: 1_000 }, (_, index) => ({
    id: `property-contract-${index}`,
    municipalityId: "municipality-contract",
  }));
  const rows = createMockResidentRows(properties);
  assert.equal(rows.length, properties.length * 2);

  const blindIndexes = new Set<string>();
  for (const row of rows) {
    const cpf = decryptSensitiveField(
      String(row.cpf_cifrado),
      String(row.prefeitura_id),
    );
    assert.equal(hasValidCpfDigits(cpf), true);
    assert.match(cpf, /^\d{11}$/); // contrato legado armazena somente dígitos
    const index = String(row.cpf_blind_index);
    assert.equal(index, computeBlindIndex(cpf, String(row.prefeitura_id)));
    assert.equal(blindIndexes.has(index), false);
    blindIndexes.add(index);
  }

  for (let index = 0; index < properties.length; index += 1) {
    const pair = rows.slice(index * 2, index * 2 + 2);
    assert.equal(pair[0]?.imovel_id, pair[1]?.imovel_id);
    assert.notEqual(pair[0]?.status_vinculo_aps, pair[1]?.status_vinculo_aps);
  }
});
