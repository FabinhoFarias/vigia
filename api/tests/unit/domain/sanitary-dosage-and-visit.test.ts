import assert from "node:assert/strict";
import test from "node:test";
import {
  visitBodySchema,
  returnBodySchema,
} from "../../../core/adapters/http/request-schemas";

const base = { imovelId: "p-1", cicloId: "c-1" };

test("valida quantidades não negativas e coerência entre insumo e dose", () => {
  assert.equal(
    visitBodySchema.safeParse({ ...base, deposito_A1: -1 }).success,
    false,
  );
  assert.equal(
    visitBodySchema.safeParse({ ...base, larvicida1Tipo: "BTI" }).success,
    false,
  );
  assert.equal(
    visitBodySchema.safeParse({ ...base, larvicida1Quantidade: 2 }).success,
    false,
  );
  assert.equal(
    visitBodySchema.safeParse({
      ...base,
      larvicida1Tipo: "BTI",
      larvicida1Quantidade: 2,
    }).success,
    true,
  );
});

test("recusa e imóvel fechado não aceitam inspeção, coleta ou tratamento", () => {
  for (const acesso of ["RECUSA", "FECHADO"] as const) {
    assert.equal(visitBodySchema.safeParse({ ...base, acesso }).success, true);
    assert.equal(
      visitBodySchema.safeParse({ ...base, acesso, imovelInspecionado: "S" })
        .success,
      false,
    );
    assert.equal(
      visitBodySchema.safeParse({ ...base, acesso, deposito_A1: 1 }).success,
      false,
    );
    assert.equal(
      visitBodySchema.safeParse({ ...base, acesso, quantidadeTubitos: 1 })
        .success,
      false,
    );
    assert.equal(
      visitBodySchema.safeParse({
        ...base,
        acesso,
        larvicida1Tipo: "BTI",
        larvicida1Quantidade: 2,
      }).success,
      false,
    );
  }
});

test("retorno exige motivo sanitário explícito", () => {
  assert.equal(
    returnBodySchema.safeParse({ imovelId: "p-1", cicloId: "c-1" }).success,
    false,
  );
  assert.equal(
    returnBodySchema.safeParse({
      imovelId: "p-1",
      cicloId: "c-1",
      motivo: "RECUSA",
    }).success,
    true,
  );
});
