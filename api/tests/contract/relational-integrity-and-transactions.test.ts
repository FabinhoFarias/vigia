import assert from "node:assert/strict";
import test from "node:test";
import { createMockDatabase } from "../../database/mock/create-mock-database";
import { PersistenceConstraintError } from "../../database/mock/relational-memory-database";
import { InMemoryAceOperationsRepository } from "../../modules/campo/adapters/mock/mock-ace-operations-repository";
import { InternalStockDeductionAdapter } from "../../modules/campo/adapters/mock/internal-stock-deduction-adapter";
import { AceOperationUseCases } from "../../modules/campo/application/ace-operations";
import { RelationalMockTerritoryReader } from "../../modules/territorios/adapters/mock/relational-territory-reader";
import { RelationalMockOrganizationDirectory } from "../../core/adapters/mock/relational-organization-directory";

test("mock relacional rejeita chaves estrangeiras ausentes ou de outro município", () => {
  const db = createMockDatabase().relational;
  assert.throws(
    () =>
      db.insert("visita", "lagoa-de-itaenga", {
        id: "visita-fk-invalida",
        prefeitura_id: "lagoa-de-itaenga",
        imovel_id: "inexistente",
        ciclo_id: "ciclo-2026-6",
        autor_id: "u-4",
        acesso: "REALIZADO",
      }),
    (error) =>
      error instanceof PersistenceConstraintError &&
      error.code === "PERSISTENCE_FK_CONFLICT",
  );
  assert.throws(
    () => db.findById("imovel", "property-1", "recife"),
    (error) =>
      error instanceof PersistenceConstraintError &&
      error.code === "PERSISTENCE_TENANT_MISMATCH",
  );
});

test("leitores mockados fora das tabelas relacionais também exigem tenant", async () => {
  const database = createMockDatabase();
  const territories = new RelationalMockTerritoryReader(database);
  const organization = new RelationalMockOrganizationDirectory(database);
  for (const operation of [
    territories.listTerritories(""),
    territories.mapBounds(""),
    territories.listLocationEvents(""),
    organization.listUsers(""),
    organization.getOrganization(""),
  ])
    await assert.rejects(
      operation,
      (error) =>
        error instanceof PersistenceConstraintError &&
        error.code === "PERSISTENCE_TENANT_REQUIRED",
    );
});

test("replay concorrente de operação grava visita e baixa de estoque uma única vez", async () => {
  const db = createMockDatabase();
  const ace = new InMemoryAceOperationsRepository(
    db,
    undefined,
    new InternalStockDeductionAdapter(db),
  );
  const operations = new AceOperationUseCases(ace, db.relational);
  const payload = {
    imovelId: "property-1",
    cicloId: "ciclo-2026-6",
    acesso: "REALIZADO" as const,
    larvicida1Tipo: "BTI",
    larvicida1Quantidade: 1,
  };
  const results = await Promise.all(
    Array.from({ length: 3 }, () =>
      Promise.resolve().then(() =>
        operations.createVisit(
          payload,
          "u-4",
          "lagoa-de-itaenga",
          "offline-replay-1",
        ),
      ),
    ),
  );
  assert.equal(
    results.filter((result) => result.outcome === "created").length,
    1,
  );
  assert.equal(
    db.relational.findMany("visita", "lagoa-de-itaenga", {
      operation_uuid: "offline-replay-1",
    }).length,
    1,
  );
  assert.equal(
    db.relational
      .findMany("movimentacao_estoque", "lagoa-de-itaenga")
      .filter((row) =>
        String(row.operation_uuid).startsWith("offline-replay-1:"),
      ).length,
    1,
  );
});

test("rollback de operação composta restaura visita, aplicação e saldo", async () => {
  const db = createMockDatabase().relational;
  const municipalityId = "lagoa-de-itaenga";
  const seedVisit = db.findMany("visita", municipalityId)[0];
  const seedApplication = db.findMany("aplicacao_produto", municipalityId)[0];
  assert.ok(seedVisit && seedApplication);
  const initialBalance = db.findById(
    "produto_insumo",
    "bti-granulado",
    municipalityId,
  )?.saldo;
  await assert.rejects(
    db.execute(async () => {
      db.insert("visita", municipalityId, {
        ...seedVisit,
        id: "visita-atomic",
        operation_uuid: "atomic-rollback-visit",
      });
      db.update("produto_insumo", "bti-granulado", municipalityId, {
        saldo: Number(initialBalance) - 2,
      });
      db.insert("aplicacao_produto", municipalityId, {
        ...seedApplication,
        id: "aplicacao-atomic",
        visita_id: "visita-atomic",
        operation_uuid: "atomic-rollback-dose",
      });
      throw new Error("falha simulada após baixa e coleta");
    }),
    /falha simulada/,
  );
  assert.equal(db.findById("visita", "visita-atomic", municipalityId), null);
  assert.equal(
    db.findById("aplicacao_produto", "aplicacao-atomic", municipalityId),
    null,
  );
  assert.equal(
    db.findById("produto_insumo", "bti-granulado", municipalityId)?.saldo,
    initialBalance,
  );
});
