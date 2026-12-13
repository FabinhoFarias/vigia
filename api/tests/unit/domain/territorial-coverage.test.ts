import assert from "node:assert/strict";
import test from "node:test";
import { calculateTerritorialCoverage } from "../../../modules/gestao/domain/operational-territorial-coverage";

test("cobertura conta imóveis únicos e limita visitas à área atribuída", () => {
  const coverage = calculateTerritorialCoverage(
    ["imovel-1", "imovel-1", "imovel-2"],
    ["imovel-1", "imovel-1", "imovel-2", "imovel-fora-da-area"],
  );

  assert.deepEqual(coverage, {
    total: 2,
    visited: 2,
    pending: 0,
    percentage: 100,
  });
});

test("cobertura vazia permanece em zero e os valores ficam entre 0 e 100", () => {
  assert.deepEqual(calculateTerritorialCoverage([], ["fora"]), {
    total: 0,
    visited: 0,
    pending: 0,
    percentage: 0,
  });

  const coverage = calculateTerritorialCoverage(["a", "b"], []);
  assert.ok(coverage.percentage >= 0 && coverage.percentage <= 100);
  assert.ok(coverage.visited <= coverage.total);
});
