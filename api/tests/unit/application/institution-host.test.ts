import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeInstitutionHost } from "../../../core/domain/institution-host";

test("normaliza host da instituição sem diferenciar www ou caixa", () => {
  assert.equal(
    normalizeInstitutionHost("WWW.Prefeitura.Example:3000"),
    "prefeitura.example:3000",
  );
  assert.equal(
    normalizeInstitutionHost("https://prefeitura.example/login"),
    "prefeitura.example",
  );
});

test("host institucional inválido não resolve para uma prefeitura", () => {
  assert.equal(normalizeInstitutionHost("https://"), null);
  assert.equal(normalizeInstitutionHost(""), null);
});
