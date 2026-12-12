import assert from "node:assert/strict";
import test from "node:test";
import { summarizeVisitForms } from "../../../../api/backend/domain/reporting/visit-form-summary";

test("soma depósitos, tubitos e imóveis tratados de fichas", () => {
  const summary = summarizeVisitForms([
    {
      formulario: {
        depositos: { A1: 2, A2: 1, B: 3 },
        quantidadeTubitos: 2,
        imovelTratado: true,
      },
    },
    {
      formulario: {
        depositos: { A1: 1 },
        quantidadeTubitos: 1,
        imovelTratado: "S",
      },
    },
  ]);
  assert.equal(summary.inspectedDeposits, 7);
  assert.deepEqual(summary.depositsByType, [3, 1, 3, 0, 0, 0, 0]);
  assert.equal(summary.samples, 3);
  assert.equal(summary.treated, 2);
});

test("valores ausentes, negativos e não numéricos não contaminam consolidação", () => {
  const summary = summarizeVisitForms([
    {
      formulario: {
        depositos: { A1: -2, B: "não numérico" },
        quantidadeTubitos: -1,
      },
    },
    {},
  ]);
  assert.equal(summary.inspectedDeposits, 0);
  assert.equal(summary.samples, 0);
});
