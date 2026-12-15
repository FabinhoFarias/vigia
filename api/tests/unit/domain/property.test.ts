import assert from "node:assert/strict";
import test from "node:test";
import { DomainError } from "../../../../api/core/domain/domain-error";
import {
  Property,
  normalizePropertyReference,
  type PropertyRecord,
} from "../../../modules/territorios/domain/property";

const record: PropertyRecord = {
  id: "imovel-1",
  municipalityId: "prefeitura-a",
  secretariaId: "saude",
  unidadeId: "unidade-1",
  number: "10",
  street: "Rua Um",
  neighborhood: "Centro",
  sector: "Setor 1",
  block: 1,
  type: "RESIDENCIAL",
  assignedAceId: null,
};

test("normaliza referência numérica e preserva identificadores de imóvel", () => {
  assert.equal(normalizePropertyReference("377"), "property-377");
  assert.equal(normalizePropertyReference("property-377"), "property-377");
  assert.equal(normalizePropertyReference(" property-377 "), "property-377");
  assert.equal(
    normalizePropertyReference("custom-property-id"),
    "custom-property-id",
  );
});

test("imóvel preserva dados e verifica o escopo municipal", () => {
  const property = Property.rehydrate(record);
  assert.equal(property.toRecord().id, record.id);
  assert.equal(property.belongsToMunicipality("prefeitura-a"), true);
  assert.equal(property.belongsToMunicipality("prefeitura-b"), false);
});

test("atribuição exige ACE da mesma prefeitura, secretaria e unidade", () => {
  const property = Property.rehydrate(record);
  assert.throws(
    () => property.assignToAce({ id: "ace-2", municipalityId: "prefeitura-b" }),
    (error) =>
      error instanceof DomainError &&
      error.code === "CROSS_MUNICIPALITY_ASSIGNMENT",
  );
  assert.throws(
    () =>
      property.assignToAce({
        id: "ace-2",
        municipalityId: "prefeitura-a",
        secretariaId: "obras",
      }),
    (error) =>
      error instanceof DomainError &&
      error.code === "CROSS_SECRETARIAT_ASSIGNMENT",
  );
  property.assignToAce({
    id: "ace-1",
    municipalityId: "prefeitura-a",
    secretariaId: "saude",
    unidadeId: "unidade-1",
  });
  assert.equal(property.toRecord().assignedAceId, "ace-1");
  property.removeAceAssignment();
  assert.equal(property.toRecord().assignedAceId, null);
});

test("imóvel rejeita endereço incompleto e quarteirão inválido", () => {
  assert.throws(
    () => Property.rehydrate({ ...record, street: " " }),
    DomainError,
  );
  assert.throws(() => Property.rehydrate({ ...record, block: 0 }), DomainError);
});
