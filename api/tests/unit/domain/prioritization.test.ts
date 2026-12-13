import assert from "node:assert/strict";
import test from "node:test";
import { evaluateTerritoryPriority } from "../../../../api/backend/domain/prioritization/evaluate-territory";
import { recommendationsFor } from "../../../../api/backend/domain/prioritization/recommendations";
import type { NeighborhoodRecord } from "../../../../api/backend/domain/geography/territory";

const territory = {
  id: "bairro-1",
  nome: "Centro",
  distrito: "Urbano",
  notificacoesRecentes: 15,
  notificacoesAnteriores: 10,
  imoveisPendentes: 30,
  focosInformados: 5,
};

test("regra didática combina elevação de notificações com focos ou pendências", () => {
  assert.equal(
    evaluateTerritoryPriority(territory).nivel,
    "Revisão prioritária",
  );
  assert.equal(
    evaluateTerritoryPriority({ ...territory, notificacoesAnteriores: 0 })
      .nivel,
    "Acompanhar",
  );
  assert.equal(
    evaluateTerritoryPriority({
      ...territory,
      notificacoesRecentes: 10,
      imoveisPendentes: 1,
      focosInformados: 1,
    }).nivel,
    "Rotina",
  );
});

test("recomendação didática muda com a faixa de risco", () => {
  const neighborhood = {
    name: "Centro",
    risk: "Crítico",
  } as NeighborhoodRecord;
  assert.match(recommendationsFor(neighborhood)[0], /Centro/);
  assert.match(recommendationsFor({ ...neighborhood, risk: "Alto" })[0], /72h/);
  assert.match(
    recommendationsFor({ ...neighborhood, risk: "Baixo" })[0],
    /rotina/,
  );
});
