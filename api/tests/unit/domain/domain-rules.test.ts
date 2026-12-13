import assert from "node:assert/strict";
import { test } from "node:test";
import { Cycle } from "../../../backend/domain/planning/cycle";
import { Visit } from "../../../backend/domain/field-operations/visit";
import { hasPermission } from "../../../backend/domain/identity/access-control";
import { StockProduct } from "../../../backend/domain/inventory/stock-product";
import { evaluateTerritoryPriority } from "../../../backend/domain/prioritization/evaluate-territory";

test("Cycle rejeita período invertido e protege ciclos encerrados", () => {
  assert.throws(() =>
    Cycle.rehydrate({
      id: "c1",
      municipalityId: "p1",
      nome: "Ciclo",
      inicio: "2026-12-01",
      fim: "2026-11-01",
      status: "ATIVO",
      atividades: [],
    }),
  );
  const cycle = Cycle.rehydrate({
    id: "c1",
    municipalityId: "p1",
    nome: "Ciclo",
    inicio: "2026-11-01",
    fim: "2026-12-31",
    status: "ENCERRADO",
    atividades: [],
  });
  assert.throws(() => cycle.publish(), /somente para leitura/);
});

test("Visit mantém datas únicas, ordenadas e no formato ISO", () => {
  const visit = Visit.rehydrate({
    id: "v1",
    municipalityId: "p1",
    propertyId: "i1",
    cycleId: "c1",
    aceId: "u1",
    outcome: "FECHADO",
    attemptDates: ["2026-11-20"],
  });
  visit.addAttemptDate("2026-11-18");
  visit.addAttemptDate("2026-11-20");
  assert.deepEqual(visit.attemptDates, ["2026-11-18", "2026-11-20"]);
  assert.throws(() => visit.addAttemptDate("18/11/2026"));
});

test("política do domínio permite apenas as ações do papel atribuído", () => {
  assert.equal(hasPermission("GESTOR", "planning:manage"), true);
  assert.equal(hasPermission("AGENTE_CAMPO", "planning:manage"), false);
  assert.equal(hasPermission("AGENTE_CAMPO", "visits:write"), true);
});

test("estoque rejeita saída acima do saldo e preserva o saldo após conflito", () => {
  const produto = StockProduct.rehydrate({
    id: "larvicida-1",
    municipalityId: "prefeitura-a",
    nome: "Larvicida demonstrativo",
    saldo: 5,
    unidade: "frasco",
  });
  assert.throws(
    () => produto.move("SAIDA", 6),
    /estoque não pode ficar negativo/,
  );
  assert.equal(produto.saldo, 5);
  assert.equal(produto.move("SAIDA", 2).nextBalance, 3);
});

test("avaliação territorial explica a decisão sem alterar os dados de entrada", () => {
  const entrada = {
    id: "bairro-1",
    nome: "Centro",
    distrito: "URBANO" as const,
    notificacoesAnteriores: 10,
    notificacoesRecentes: 20,
    focosInformados: 6,
    imoveisPendentes: 32,
  };
  const copia = structuredClone(entrada);
  const decisao = evaluateTerritoryPriority(entrada);
  assert.equal(decisao.nivel, "Revisão prioritária");
  assert.equal(decisao.motivos.length, 3);
  assert.deepEqual(entrada, copia);
});
