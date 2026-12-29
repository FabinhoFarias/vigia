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
