import assert from "node:assert/strict";
import { test } from "node:test";
import modelo from "../../database/schema/modelo-relacional.json";
import { createMockDatabase } from "../../database/mock/create-mock-database";
import {
  prismaNumericFromSeed,
  prismaTimestampFromSeed,
} from "../../database/prisma/seed-value-normalization";

Reflect.set(process.env, "NODE_ENV", "test");
Reflect.set(process.env, "VIGIA_RESIDENT_DATA_PROTECTION_KEY", "x".repeat(32));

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

test("seed Prisma converte números em BigNumber sem perder a precisão decimal", async () => {
  assert.equal(
    (await prismaNumericFromSeed(12.5, "visita.precisao")).toString(),
    "12.5",
  );
  assert.equal(
    (
      await prismaNumericFromSeed(
        "12345678901234567890.123456789",
        "produto.quantidade",
      )
    ).toString(),
    "12345678901234567890.123456789",
  );
  await assert.rejects(
    prismaNumericFromSeed("não-numérico", "produto.quantidade"),
    /produto\.quantidade é inválido/,
  );
});

test("seed Prisma converte timestamps de sincronização para Date válido", () => {
  const timestamp = prismaTimestampFromSeed(
    "2026-12-24T11:31:00-03:00",
    "sync_operacoes.recebido_em",
  );
  assert.ok(timestamp instanceof Date);
  assert.equal(timestamp.toISOString(), "2026-12-24T14:31:00.000Z");
  assert.equal(
    prismaTimestampFromSeed(timestamp, "sync_operacoes.processado_em").getTime(),
    timestamp.getTime(),
  );
  assert.throws(
    () => prismaTimestampFromSeed("data inválida", "sync_operacoes.recebido_em"),
    /sync_operacoes\.recebido_em é inválido/,
  );
});
