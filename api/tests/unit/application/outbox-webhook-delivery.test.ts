import assert from "node:assert/strict";
import { test } from "node:test";
import { createMockDatabase } from "../../../database/mock/create-mock-database";
import { OutboxWebhookStockAdapter } from "../../../modules/campo/adapters/mock/outbox-webhook-stock-adapter";

test("outbox registra evento pendente idempotente e confirma entrega", async () => {
  const database = createMockDatabase();
  const adapter = new OutboxWebhookStockAdapter(database);
  const dose = {
    prefeituraId: "lagoa-de-itaenga",
    plataformaId: "plataforma-principal",
    operationUuid: "outbox-dose-001",
    visitaId: "visita-001",
    imovelId: "property-1",
    responsavelId: "vinculo:u-4",
    insumoCodigo: "BTI",
    produtoId: "bti-granulado",
    unidadeMedida: "DOSE",
    quantidadeDoses: 2,
    ocorridoEm: "2026-12-14T12:00:00.000Z",
  };
  await adapter.registrarDose(dose);
  await adapter.registrarDose(dose);
  let events = database.relational.findMany(
    "outbox_integracao",
    dose.prefeituraId,
    { operation_uuid: dose.operationUuid },
  );
  assert.equal(events.length, 1);
  assert.equal(events[0]?.estado, "PENDENTE");
  assert.deepEqual(
    adapter.markDelivered(
      dose.prefeituraId,
      dose.operationUuid,
      "2026-12-14T12:05:00.000Z",
    )?.estado,
    "ENTREGUE",
  );
  assert.deepEqual(
    adapter.markDelivered(
      dose.prefeituraId,
      dose.operationUuid,
      "2026-12-14T12:06:00.000Z",
    )?.entregue_em,
    "2026-12-14T12:05:00.000Z",
  );
  events = database.relational.findMany(
    "outbox_integracao",
    dose.prefeituraId,
    { operation_uuid: dose.operationUuid },
  );
  assert.equal(events.length, 1);
  assert.equal(
    adapter.markDelivered(
      "recife",
      dose.operationUuid,
      "2026-12-14T12:10:00.000Z",
    ),
    null,
  );
});
