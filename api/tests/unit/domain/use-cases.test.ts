import assert from "node:assert/strict";
import test from "node:test";
import {
  AceOperationUseCases,
  WorkflowUseCases,
} from "../../../../api/backend/application/use-cases/municipal-operations";
import type { AceOperationsRepository } from "../../../../api/backend/application/ports/outbound/ace-operations-repository";
import type { WorkflowRepository } from "../../../../api/backend/application/ports/outbound/workflow-repository";

const validCycle = {
  id: "ciclo-1",
  municipalityId: "prefeitura-a",
  nome: "Ciclo 1",
  inicio: "2026-01-01",
  fim: "2026-02-28",
  status: "PLANEJADO",
  atividades: ["LI"],
};

test("caso de uso não publica nem altera ciclo encerrado", () => {
  const repository = {
    findCycle: () => ({ ...validCycle, status: "ENCERRADO" }),
    updateCycle: () => assert.fail("não deve persistir ciclo encerrado"),
    publishCycle: () => assert.fail("não deve publicar ciclo encerrado"),
  } as unknown as WorkflowRepository;
  const useCases = new WorkflowUseCases(repository);
  assert.equal(
    useCases.updateCycle("ciclo-1", { nome: "novo" }, "prefeitura-a"),
    null,
  );
  assert.equal(useCases.publishCycle("ciclo-1", "prefeitura-a"), null);
});

test("caso de uso de visita valida e padroniza a data antes da porta de persistência", () => {
  let received: Record<string, unknown> | undefined;
  const repository = {
    createVisit: (payload: Record<string, unknown>) => {
      received = payload;
      return {
        outcome: "created" as const,
        record: { id: "visita-1", ...payload },
      };
    },
  } as unknown as AceOperationsRepository;
  const useCases = new AceOperationUseCases(repository);
  useCases.createVisit(
    { imovelId: "imovel-1", cicloId: "ciclo-1", dataAtividade: "2026-11-19" },
    "ace-1",
    "prefeitura-a",
    "operacao-1",
  );
  assert.equal(received?.dataAtividade, "2026-11-19");
  assert.deepEqual(received?.datasTentativas, ["2026-11-19"]);
  assert.equal(received?.acesso, "REALIZADO");
  assert.throws(() =>
    useCases.createVisit(
      { imovelId: "imovel-1", cicloId: "ciclo-1", dataAtividade: "2026-02-30" },
      "ace-1",
      "prefeitura-a",
      "op-2",
    ),
  );
});

test("caso de uso de estoque recusa saída que excede saldo antes de persistir", () => {
  const repository = {
    recordStockMovement: () =>
      assert.fail("não deve persistir movimento inválido"),
  } as unknown as WorkflowRepository;
  const useCases = new WorkflowUseCases(repository);
  assert.equal(
    useCases.recordStockMovement(
      {
        id: "produto-1",
        municipalityId: "prefeitura-a",
        nome: "Larvicida",
        saldo: 2,
        unidade: "l",
      },
      { tipo: "SAIDA", quantidade: 3 },
      "prefeitura-a",
      "gestor-1",
    ),
    null,
  );
});
