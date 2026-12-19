import assert from "node:assert/strict";
import { test } from "node:test";
import { RelationalOperationalWorkflowStore } from "../../database/mock/relational-operational-workflow-store";
import { createMockDatabase } from "../../database/mock/create-mock-database";

test("criar, editar e publicar ciclos mantém catálogo e tabela relacional alinhados", () => {
  const database = createMockDatabase();
  const workflows = new RelationalOperationalWorkflowStore(database);
  const created = workflows.createCycle(
    {
      nome: "Ciclo demonstrativo 2027",
      inicio: "2027-01-01",
      fim: "2027-02-28",
      atividades: ["LEVANTAMENTO_INDICE"],
    },
    "lagoa-de-itaenga",
    "u-1",
  );

  assert.ok(
    database.relational.findById("ciclo", created.id, "lagoa-de-itaenga"),
  );

  workflows.updateCycle(
    created.id,
    { inicio: "2027-01-02", fim: "2027-02-27" },
    "lagoa-de-itaenga",
  );
  const updated = database.relational.findById(
    "ciclo",
    created.id,
    "lagoa-de-itaenga",
  );
  assert.equal(updated?.periodo_inicio, "2027-01-02");
  assert.equal(updated?.periodo_fim, "2027-02-27");

  workflows.publishCycle(created.id, "lagoa-de-itaenga");
  assert.equal(
    database.relational.findById("ciclo", created.id, "lagoa-de-itaenga")
      ?.status,
    "ATIVO",
  );
});
