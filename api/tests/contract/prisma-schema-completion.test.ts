import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const apiRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
test("schema operacional declara os fluxos de domínio adicionados", async () => {
  const schema = await readFile(
    path.join(apiRoot, "database/prisma/schema.prisma"),
    "utf8",
  );
  for (const model of [
    "SyncOperation",
    "SyncBatch",
    "CycleAction",
    "StockMovement",
    "StockMovement",
    "LaboratorySample",
    "ReportReview",
    "ResidentResponsible",
    "PrivacyAudit",
    "ServiceClient",
    "IntegrationOutbox",
  ])
    assert.match(schema, new RegExp(`model ${model}\\s*\\{`));

  assert.match(
    schema,
    /enum STATUS_TAREFA\s*\{[\s\S]*?AWAITING_APPROVAL[\s\S]*?APPROVED/,
  );
  assert.match(schema, /enum PRIORIDADE_TAREFA\s*\{[\s\S]*?LOW[\s\S]*?URGENT/);
  assert.match(
    schema,
    /@@(?:unique\(\[prefeitura_id, operation_uuid\]\)|index\(\[prefeitura_id, operation_uuid\][^\n]*unique:\s*true\))/,
  );
  assert.match(schema, /cpf_blind_index/);
  assert.match(schema, /posicao\s+Raw\(sql`geometry\(Point,4326\)`\)/);
});

test("seed cobre delegates fora do catálogo e deriva sync de visitas existentes", async () => {
  const seed = await readFile(
    path.join(apiRoot, "database/prisma/seed.ts"),
    "utf8",
  );
  for (const [model, table] of [
    ["syncBatch", "lote_sincronizacao"],
    ["syncBatchItem", "item_lote_sincronizacao"],
    ["cycleAction", "acao_ciclo"],
    ["collectionContainer", "recipiente_coleta"],
    ["laboratorySample", "amostra"],
    ["sampleMovement", "movimento_amostra"],
    ["analysisResult", "resultado_analise"],
    ["specimenCount", "contagem_especime"],
    ["reportReview", "revisao_relatorio"],
    ["residentResponsible", "morador_responsavel"],
    ["privacyAudit", "auditoria_privacidade"],
    ["serviceClient", "service_client"],
    ["municipalPrivacyPolicy", "politica_visibilidade"],
    ["integrationOutbox", "outbox_integracao"],
  ]) {
    assert.match(
      seed,
      new RegExp(`${model}:\\s*\\{\\s*table: "${table}"`),
      `mapeamento de seed Prisma 8 ausente: ${model} -> ${table}`,
    );
  }
  assert.match(seed, /prismaModel\(client, entityName\)\.upsert/);
  assert.match(seed, /prismaModel\(client, definition\.table\)\.upsert/);
  assert.match(seed, /municipalityIds/);
  assert.match(seed, /municipalityIds\.length < 2/);
  assert.match(seed, /política municipal de/);
  assert.match(seed, /prismaModel\(client, "sync_operacoes"\)\.upsert/);
});
