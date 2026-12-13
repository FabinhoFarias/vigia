import assert from "node:assert/strict";
import { test } from "node:test";
import modelo from "../../database/schema/modelo-relacional.json";
import { createMockDatabase } from "../../database/mock/create-mock-database";

test("seed relacional fornece todos os campos obrigatórios do modelo Prisma", () => {
  const rowsByEntity = createMockDatabase().relational.exportSeed();
  const missing: string[] = [];

  for (const entity of modelo.entities) {
    const rows = rowsByEntity[entity.name as keyof typeof rowsByEntity] ?? [];
    for (const [index, row] of rows.entries()) {
      for (const attribute of entity.attributes) {
        if (
          attribute.nullability === "required" &&
          (row as Record<string, unknown>)[attribute.name] === undefined
        ) {
          missing.push(`${entity.name}[${index}].${attribute.name}`);
        }
      }
    }
  }

  assert.deepEqual(missing, []);
});

test("aplicações e cargas de produto usam os nomes canônicos das chaves", () => {
  const rowsByEntity = createMockDatabase().relational.exportSeed();
  const productRows = rowsByEntity.produto_insumo;
  const controlActionRows = rowsByEntity.registro_acao_controle;
  const loadRows = rowsByEntity.carga_produto;
  const applicationRows = rowsByEntity.aplicacao_produto;

  assert.ok(productRows?.length, "o mock deve conter produtos de insumo");
  assert.ok(
    controlActionRows?.length,
    "o mock deve conter registros de ações de controle",
  );
  assert.ok(loadRows?.length, "o mock deve conter cargas de produto");

  const products = new Set(productRows.map((row) => String(row.id)));
  const controlActions = new Set(
    controlActionRows.map((row) => String(row.id)),
  );
  const loads = new Set(loadRows.map((row) => String(row.id)));

  assert.ok(
    loadRows.every((row) => products.has(String(row.produto_insumo_id))),
  );
  assert.ok(
    applicationRows?.every(
      (row) =>
        products.has(String(row.produto_insumo_id)) &&
        controlActions.has(String(row.registro_acao_id)) &&
        loads.has(String(row.carga_id)),
    ),
  );
});
