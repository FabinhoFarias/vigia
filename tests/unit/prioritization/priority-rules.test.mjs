import assert from "node:assert/strict";
import test from "node:test";
import { evaluateTerritoryPriority } from "../../../api/backend/domain/prioritization/evaluate-territory.ts";

const territory = (overrides = {}) => ({
  id: "territorio-teste",
  nome: "Território de teste",
  distrito: "Área Urbana",
  notificacoesRecentes: 10,
  notificacoesAnteriores: 10,
  imoveisPendentes: 5,
  focosInformados: 1,
  ...overrides,
});

const demoTerritories = [
  territory({ notificacoesRecentes: 15, focosInformados: 5 }),
  territory({ imoveisPendentes: 30 }),
  territory({ notificacoesRecentes: 14 }),
  territory(),
];

test("a regra didática só prioriza aumento combinado com foco ou pendência", () => {
  assert.equal(
    evaluateTerritoryPriority(demoTerritories[0]).nivel,
    "Revisão prioritária",
  );
  assert.equal(
    evaluateTerritoryPriority(demoTerritories[1]).nivel,
    "Acompanhar",
  );
  assert.equal(evaluateTerritoryPriority(demoTerritories[3]).nivel, "Rotina");
  assert.equal(
    evaluateTerritoryPriority({
      ...demoTerritories[0],
      notificacoesAnteriores: 0,
    }).nivel,
    "Acompanhar",
  );
});
