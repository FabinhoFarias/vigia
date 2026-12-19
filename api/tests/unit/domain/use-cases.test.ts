import assert from "node:assert/strict";
import test from "node:test";
import { PlanningCycleUseCases } from "../../../modules/gestao/application/planning-cycle-use-cases";
import { StockOperationsUseCases } from "../../../modules/estoque/application/stock-operations";
import type { AceOperationsRepository } from "../../../modules/campo/application/ace-operations-repository";
import { AceOperationUseCases } from "../../../modules/campo/application/ace-operations";

const validCycle = {
  id: "ciclo-1",
  municipalityId: "prefeitura-a",
  nome: "Ciclo 1",
  inicio: "2026-01-01",
  fim: "2026-02-28",
  status: "PLANEJADO",
  atividades: ["LI"],
};

test("caso de uso não publica nem altera ciclo encerrado", async () => {
  const repository = {
    findCycle: async () => ({ ...validCycle, status: "ENCERRADO" }),
    updateCycle: () => assert.fail("não deve persistir ciclo encerrado"),
    publishCycle: () => assert.fail("não deve publicar ciclo encerrado"),
  } as never;
  const useCases = new PlanningCycleUseCases(repository);
  assert.equal(
    await useCases.updateCycle("ciclo-1", { nome: "novo" }, "prefeitura-a"),
    null,
  );
  assert.equal(await useCases.publishCycle("ciclo-1", "prefeitura-a"), null);
});

test("caso de uso de visita valida e padroniza a data antes da porta de persistência", async () => {
  let received: Record<string, unknown> | undefined;
  const repository = {
    createVisit: (payload: Record<string, unknown>) => {
      received = payload;
      return Promise.resolve({
        outcome: "created" as const,
        record: { id: "visita-1", ...payload },
      });
    },
  } as unknown as AceOperationsRepository;
  let transactionMunicipality: string | undefined;
  const useCases = new AceOperationUseCases(repository, {
    execute: async (operation) => operation(),
    executeForTenant: async (municipalityId, operation) => {
      transactionMunicipality = municipalityId;
      return operation();
    },
  });
  await useCases.createVisit(
    { imovelId: "imovel-1", cicloId: "ciclo-1", dataAtividade: "2026-11-19" },
    "ace-1",
    "prefeitura-a",
    "operacao-1",
  );
  assert.equal(received?.dataAtividade, "2026-11-19");
  assert.deepEqual(received?.datasTentativas, ["2026-11-19"]);
  assert.equal(received?.acesso, "REALIZADO");
  assert.equal(transactionMunicipality, "prefeitura-a");
  await assert.rejects(
    useCases.createVisit(
      { imovelId: "imovel-1", cicloId: "ciclo-1", dataAtividade: "2026-02-30" },
      "ace-1",
      "prefeitura-a",
      "op-2",
    ),
  );
});

test("caso de uso de estoque recusa saída que excede saldo antes de persistir", async () => {
  const repository = {
    recordStockMovement: () =>
      assert.fail("não deve persistir movimento inválido"),
  } as never;
  const useCases = new StockOperationsUseCases(repository);
  assert.equal(
    await useCases.recordStockMovement(
      {
        id: "produto-1",
        municipalityId: "prefeitura-a",
        nome: "Larvicida",
        saldo: 2,
        unidade: "l",
      },
      { produtoId: "produto-1", tipo: "SAIDA", quantidade: 3 },
      "prefeitura-a",
      "gestor-1",
    ),
    null,
  );
});
