import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryAceOperationsRepository } from "../../modules/campo/adapters/mock/mock-ace-operations-repository";
import { RelationalMockSyncOperationRepository } from "../../modules/campo/adapters/mock/relational-mock-sync-operation-repository";
import { RelationalOperationalWorkflowStore } from "../../database/mock/relational-operational-workflow-store";
import { createMockDatabase } from "../../database/mock/create-mock-database";
import { PersistenceConstraintError } from "../../database/mock/relational-memory-database";

test("visitas, anexos, pendências e sincronização persistem nas tabelas relacionais", async () => {
  const database = createMockDatabase();
  const ace = new InMemoryAceOperationsRepository(database);
  const syncRepository = new RelationalMockSyncOperationRepository(database);
  const payload = {
    imovelId: "property-1",
    cicloId: "ciclo-2026-6",
    acesso: "REALIZADO" as const,
    dataAtividade: "2026-11-23",
    deposito_A1: 2,
  };
  const first = await ace.createVisit(
    payload,
    "u-4",
    "lagoa-de-itaenga",
    "teste-visita-01",
  );
  const replay = await ace.createVisit(
    payload,
    "u-4",
    "lagoa-de-itaenga",
    "teste-visita-01",
  );
  const conflict = await ace.createVisit(
    { ...payload, deposito_A1: 3 },
    "u-4",
    "lagoa-de-itaenga",
    "teste-visita-01",
  );
  assert.equal(first.outcome, "created");
  assert.equal(replay.outcome, "replayed");
  assert.equal(conflict.outcome, "conflict");
  await assert.rejects(
    ace.visit(first.record.id, "recife"),
    (error) =>
      error instanceof Error &&
      "code" in error &&
      error.code === "PERSISTENCE_TENANT_MISMATCH",
  );
  assert.equal(
    database.relational.findMany("visita", "lagoa-de-itaenga", {
      operation_uuid: "teste-visita-01",
    }).length,
    1,
  );
  assert.equal(
    database.relational.findMany("observacao_deposito", "lagoa-de-itaenga", {
      visita_id: first.record.id,
    }).length,
    1,
  );
  const attachment = await ace.createAttachment(
    first.record.id,
    {
      nome: "foto.jpg",
      tipoMime: "image/jpeg",
      tamanhoBytes: 1024,
      userId: "u-4",
    },
    "lagoa-de-itaenga",
  );
  assert.ok(attachment?.id);
  const occurrence = await ace.createOccurrence(
    first.record.id,
    { tipo: "RISCO_AMBIENTAL", descricao: "Foco encontrado" },
    "lagoa-de-itaenga",
  );
  assert.ok(occurrence?.id);
  const pending = await ace.createReturn(
    { imovelId: "property-1", cicloId: "ciclo-2026-6", motivo: "RETORNO" },
    "u-4",
    "lagoa-de-itaenga",
  );
  assert.equal(
    (await ace.returns({ municipalityId: "lagoa-de-itaenga" })).some(
      (item) => item.id === pending.id,
    ),
    true,
  );
  const sync = await syncRepository.synchronize(
    "sync-teste-01",
    { userId: "u-4", entidade: "visita", registroId: first.record.id },
    "lagoa-de-itaenga",
  );
  const syncReplay = await syncRepository.synchronize(
    "sync-teste-01",
    { userId: "u-4", entidade: "visita", registroId: first.record.id },
    "lagoa-de-itaenga",
  );
  assert.equal(sync.outcome, "created");
  assert.equal(syncReplay.outcome, "replayed");
  assert.equal(
    (await syncRepository.list("lagoa-de-itaenga")).length >= 1,
    true,
  );
});

test("laboratório normaliza recipiente, cadeia de custódia, resultado e retificação por prefeitura", () => {
  const database = createMockDatabase();
  const workflow = new RelationalOperationalWorkflowStore(database);
  const received = workflow.receiveSample(
    "amostra-001",
    "lagoa-de-itaenga",
    "u-4",
    { observacao: "Recebida" },
  );
  assert.equal(received?.status, "RECEBIDA");
  const started = workflow.startSampleAnalysis(
    "amostra-001",
    "lagoa-de-itaenga",
    "u-4",
  );
  assert.equal(started?.status, "EM_ANALISE");
  const first = workflow.completeSampleAnalysis(
    "amostra-001",
    "lagoa-de-itaenga",
    "u-4",
    {
      resultado: "POSITIVO",
      contagensEspecime: [{ especie: "Aedes aegypti", quantidade: 3 }],
    },
  );
  assert.equal(first?.status, "ANALISADA");
  const second = workflow.completeSampleAnalysis(
    "amostra-001",
    "lagoa-de-itaenga",
    "u-4",
    { resultado: "NEGATIVO", observacaoResultado: "Laudo retificado" },
  );
  assert.equal(second?.resultado, "NEGATIVO");
  const results = database.relational
    .findMany("resultado_analise", "lagoa-de-itaenga", {
      amostra_id: "amostra-001",
    })
    .sort((a, b) => Number(a.versao) - Number(b.versao));
  assert.equal(results.length, 2);
  assert.equal(results[1]?.substitui_resultado_id, results[0]?.id);
  assert.equal(
    database.relational.findMany("contagem_especime", "lagoa-de-itaenga", {
      resultado_id: results[0]!.id,
    }).length,
    1,
  );
  assert.throws(
    () => database.relational.findById("amostra", "amostra-001", "recife"),
    (error) =>
      error instanceof Error &&
      error.name === "PersistenceConstraintError" &&
      "code" in error &&
      error.code === "PERSISTENCE_TENANT_MISMATCH",
  );
  assert.equal(
    database.relational.findMany("movimento_amostra", "lagoa-de-itaenga", {
      amostra_id: "amostra-001",
    }).length >= 4,
    true,
  );
});

test("workflow de ocorrência e movimento de estoque usa relações e mantém tenant", () => {
  const database = createMockDatabase();
  const workflow = new RelationalOperationalWorkflowStore(database);
  const initialMovementCount =
    workflow.stockMovements("lagoa-de-itaenga").length;
  const initialStock = database.relational.findById(
    "produto_insumo",
    "bti-granulado",
    "lagoa-de-itaenga",
  );
  const movement = workflow.recordStockMovement(
    initialStock!,
    { tipo: "ENTRADA", quantidade: 5 },
    "lagoa-de-itaenga",
    "u-4",
  );
  assert.ok(movement?.id);
  assert.equal(
    database.relational.findById(
      "produto_insumo",
      "bti-granulado",
      "lagoa-de-itaenga",
    )?.saldo,
    845,
  );
  assert.equal(
    workflow.stockMovements("lagoa-de-itaenga").length,
    initialMovementCount + 1,
  );
  const territory = database.api.territorios.find(
    (item) => item.municipalityId === "lagoa-de-itaenga",
  )!;
  const occurrence = workflow.createSanitationOccurrence(
    { tipo: "ÁGUA_PARADA", descricao: "Ponto novo" },
    "lagoa-de-itaenga",
    "u-4",
    territory,
  );
  assert.equal(
    workflow
      .sanitationRows("lagoa-de-itaenga")
      .some((item) => item.id === occurrence.id),
    true,
  );
  const updated = workflow.updateSanitationStatus(
    occurrence.id,
    "lagoa-de-itaenga",
    "RESOLVIDO",
    "u-4",
    "Vistoriado",
  );
  assert.equal(updated?.status, "RESOLVIDO");
  assert.equal(
    database.relational.findMany("evento_tratativa", "lagoa-de-itaenga", {
      ocorrencia_id: occurrence.id,
    }).length,
    1,
  );
  assert.throws(
    () =>
      workflow.updateSanitationStatus(
        occurrence.id,
        "recife",
        "ABERTO",
        "recife-admin",
      ),
    (error) =>
      error instanceof Error &&
      "code" in error &&
      error.code === "PERSISTENCE_TENANT_MISMATCH",
  );
});

test("lote de escrita restaura todas as tabelas quando uma FK falha", async () => {
  const database = createMockDatabase();
  const before = database.relational.revision;
  await assert.rejects(
    database.relational.execute(() => {
      database.relational.insert("acao_ciclo", "lagoa-de-itaenga", {
        id: "acao-transacional",
        prefeitura_id: "lagoa-de-itaenga",
        ciclo_id: "ciclo-2026-6",
        autor_id: "vinculo:u-2",
      });
      database.relational.insert("evento_tratativa", "lagoa-de-itaenga", {
        id: "evento-fk-invalida",
        prefeitura_id: "lagoa-de-itaenga",
        ocorrencia_id: "ocorrencia-inexistente",
        autor_id: "vinculo:u-2",
      });
    }),
    PersistenceConstraintError,
  );
  assert.equal(
    database.relational.findById(
      "acao_ciclo",
      "acao-transacional",
      "lagoa-de-itaenga",
    ),
    null,
  );
  assert.equal(database.relational.revision, before);
});

test("lote offline agrega operações idempotentes sem cruzar prefeitura", async () => {
  const database = createMockDatabase();
  const municipalityId = "lagoa-de-itaenga";
  await database.relational.execute(() => {
    database.relational.insert("lote_sincronizacao", municipalityId, {
      id: "lote-demo-01",
      prefeitura_id: municipalityId,
      operation_uuid: "lote-op-01",
      autor_id: "vinculo:u-4",
      estado: "RECEBIDO",
      recebido_em: "2026-11-23T12:00:00Z",
    });
    database.relational.insert("sync_operacoes", municipalityId, {
      id: "sync-lote-op-01",
      prefeitura_id: municipalityId,
      operation_uuid: "item-op-01",
      autor_id: "vinculo:u-4",
      lote_sincronizacao_id: "lote-demo-01",
      entidade: "visita",
      estado: "SINCRONIZADO",
    });
    database.relational.insert("item_lote_sincronizacao", municipalityId, {
      id: "item-lote-demo-01",
      prefeitura_id: municipalityId,
      lote_id: "lote-demo-01",
      operacao_id: "sync-lote-op-01",
      estado: "SINCRONIZADO",
    });
  });
  assert.equal(
    database.relational.findMany("item_lote_sincronizacao", municipalityId, {
      lote_id: "lote-demo-01",
    }).length,
    1,
  );
  assert.equal(
    database.relational.findMany("item_lote_sincronizacao", "recife", {
      lote_id: "lote-demo-01",
    }).length,
    0,
  );
  assert.throws(
    () =>
      database.relational.insert("item_lote_sincronizacao", "recife", {
        id: "item-lote-cross-tenant",
        prefeitura_id: "recife",
        lote_id: "lote-demo-01",
        operacao_id: "sync-lote-op-01",
        estado: "PENDENTE",
      }),
    PersistenceConstraintError,
  );
});
