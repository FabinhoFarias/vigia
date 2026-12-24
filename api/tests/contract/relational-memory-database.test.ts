import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  PersistenceConstraintError,
  RelationalMemoryDatabase,
} from "../../database/mock/relational-memory-database";
import { createMockDatabase } from "../../database/mock/create-mock-database";

function makeDatabase() {
  return new RelationalMemoryDatabase({
    plataforma: [
      { id: "platform-a", prefeitura_id: "pref-a" },
      { id: "platform-b", prefeitura_id: "pref-b" },
    ],
    municipio: [
      { id: "city-a", prefeitura_id: "pref-a", codigo_ibge: "000001" },
      { id: "city-b", prefeitura_id: "pref-b", codigo_ibge: "000002" },
    ],
    prefeitura: [
      {
        id: "pref-a",
        prefeitura_id: "pref-a",
        plataforma_id: "platform-a",
        municipio_id: "city-a",
      },
      {
        id: "pref-b",
        prefeitura_id: "pref-b",
        plataforma_id: "platform-b",
        municipio_id: "city-b",
      },
    ],
    bairro: [
      {
        id: "neighborhood-a",
        prefeitura_id: "pref-a",
        municipio_id: "city-a",
        codigo: "CENTRO",
      },
      {
        id: "neighborhood-b",
        prefeitura_id: "pref-b",
        municipio_id: "city-b",
        codigo: "CENTRO",
      },
    ],
  });
}

function assertCode(
  operation: () => unknown,
  code: PersistenceConstraintError["code"],
) {
  assert.throws(
    operation,
    (error) =>
      error instanceof PersistenceConstraintError && error.code === code,
  );
}

function runRepositoryContractTests(factory: () => RelationalMemoryDatabase) {
  test("exige prefeitura em leitura e rejeita acesso explícito cross-tenant", () => {
    const database = factory();
    assertCode(
      () => database.findById("bairro", "neighborhood-a", "pref-b"),
      "PERSISTENCE_TENANT_MISMATCH",
    );
    assert.throws(
      () => database.findById("bairro", "neighborhood-a", ""),
      (error) =>
        error instanceof PersistenceConstraintError &&
        error.code === "PERSISTENCE_TENANT_REQUIRED" &&
        error.statusCode === 400,
    );
    assert.equal(database.findById("bairro", "missing", "pref-b"), null);
    assert.deepEqual(
      database.findMany("bairro", "pref-b").map((row) => row.id),
      ["neighborhood-b"],
    );
    assertCode(
      () => database.update("bairro", "neighborhood-a", "pref-b", {}),
      "PERSISTENCE_TENANT_MISMATCH",
    );
    assertCode(
      () => database.delete("bairro", "neighborhood-a", "pref-b"),
      "PERSISTENCE_TENANT_MISMATCH",
    );
  });

  test("devolve cópias e não permite mutação por referência", () => {
    const database = factory();
    const row = database.findById("bairro", "neighborhood-a", "pref-a");
    assert.ok(row);
    row.codigo = "ALTERADO";
    assert.equal(
      database.findById("bairro", "neighborhood-a", "pref-a")?.codigo,
      "CENTRO",
    );
    const saved = database.update("bairro", "neighborhood-a", "pref-a", {
      nome: "Centro",
    });
    saved.nome = "Fora do banco";
    assert.equal(
      database.findById("bairro", "neighborhood-a", "pref-a")?.nome,
      "Centro",
    );
  });

  test("rejeita referência inexistente ou de outra prefeitura", () => {
    const database = factory();
    assertCode(
      () =>
        database.insert("bairro", "pref-a", {
          id: "bad-fk",
          prefeitura_id: "pref-a",
          municipio_id: "missing-city",
        }),
      "PERSISTENCE_FK_CONFLICT",
    );
    assertCode(
      () =>
        database.insert("bairro", "pref-a", {
          id: "cross-fk",
          prefeitura_id: "pref-a",
          municipio_id: "city-b",
        }),
      "PERSISTENCE_TENANT_MISMATCH",
    );
    assertCode(
      () =>
        database.insert("bairro", "pref-a", {
          id: "wrong-tenant",
          prefeitura_id: "pref-b",
          municipio_id: "city-a",
        }),
      "PERSISTENCE_TENANT_MISMATCH",
    );
  });

  test("aplica unicidade por prefeitura", () => {
    const database = factory();
    assertCode(
      () =>
        database.insert("bairro", "pref-a", {
          id: "duplicate",
          prefeitura_id: "pref-a",
          municipio_id: "city-a",
          codigo: "CENTRO",
        }),
      "PERSISTENCE_UNIQUE_CONFLICT",
    );
    assert.doesNotThrow(() =>
      database.insert("bairro", "pref-b", {
        id: "other-tenant-code",
        prefeitura_id: "pref-b",
        municipio_id: "city-b",
        codigo: "BAIRRO-2",
      }),
    );
  });

  test("aplica chave composta (prefeitura, id) sem cruzar linhas homônimas", () => {
    const database = factory();
    for (const [prefeituraId, municipioId, name] of [
      ["pref-a", "city-a", "Centro A"],
      ["pref-b", "city-b", "Centro B"],
    ])
      database.insert("bairro", prefeituraId!, {
        id: "shared-neighborhood-id",
        prefeitura_id: prefeituraId!,
        municipio_id: municipioId!,
        codigo: `SHARED-${prefeituraId}`,
        nome: name!,
      });

    assert.equal(
      database.findById("bairro", "shared-neighborhood-id", "pref-a")?.nome,
      "Centro A",
    );
    assert.equal(
      database.findById("bairro", "shared-neighborhood-id", "pref-b")?.nome,
      "Centro B",
    );
    database.update("bairro", "shared-neighborhood-id", "pref-a", {
      nome: "Centro A atualizado",
    });
    assert.equal(
      database.findById("bairro", "shared-neighborhood-id", "pref-b")?.nome,
      "Centro B",
    );
  });

  test("rejeita identificador de recurso vazio em leituras e escritas", () => {
    const database = factory();
    for (const operation of [
      () => database.findById("bairro", "", "pref-a"),
      () =>
        database.insert("bairro", "pref-a", {
          id: "",
          prefeitura_id: "pref-a",
          municipio_id: "city-a",
          codigo: "INVALIDO",
        }),
    ])
      assert.throws(
        operation,
        (error) =>
          error instanceof PersistenceConstraintError &&
          error.code === "PERSISTENCE_CHECK_CONFLICT" &&
          error.statusCode === 400,
      );
  });

  test("rollback restaura todas as tabelas após erro", async () => {
    const database = factory();
    await assert.rejects(
      database.execute(async () => {
        database.insert("bairro", "pref-a", {
          id: "temporary",
          prefeitura_id: "pref-a",
          municipio_id: "city-a",
          codigo: "TEMP",
        });
        await Promise.resolve();
        throw new Error("forçar rollback");
      }),
      /forçar rollback/,
    );
    assert.equal(database.findById("bairro", "temporary", "pref-a"), null);
  });

  test("transação tenant-bound bloqueia acesso cruzado e desfaz gravações", async () => {
    const database = factory();
    await assert.rejects(
      database.executeForTenant("pref-a", async () => {
        database.insert("bairro", "pref-a", {
          id: "transaction-local",
          prefeitura_id: "pref-a",
          municipio_id: "city-a",
          codigo: "TRANSACTION-LOCAL",
        });
        await Promise.resolve();
        database.findMany("bairro", "pref-b");
      }),
      (error) =>
        error instanceof PersistenceConstraintError &&
        error.code === "PERSISTENCE_TENANT_MISMATCH",
    );
    assert.equal(
      database.findById("bairro", "transaction-local", "pref-a"),
      null,
    );
  });

  test("fork do template compartilha leitura e isola escrita e rollback", () => {
    const template = createMockDatabase().relational;
    const first = template.fork();
    const second = template.fork();
    const municipalityId = "lagoa-de-itaenga";
    const row = {
      id: "bairro-fork-isolado",
      prefeitura_id: municipalityId,
      municipio_id: municipalityId,
      codigo: "FORK-ISOLADO",
      nome: "Bairro de teste do fork",
      status: "ATIVO",
    };

    assert.equal(
      first.findMany("bairro", municipalityId).length,
      second.findMany("bairro", municipalityId).length,
    );
    assert.throws(() =>
      first.executeSync(() => {
        first.insert("bairro", municipalityId, row);
        throw new Error("rollback do fork");
      }),
    );
    assert.equal(first.findById("bairro", row.id, municipalityId), null);

    first.insert("bairro", municipalityId, row);
    assert.equal(
      first.findById("bairro", row.id, municipalityId)?.nome,
      row.nome,
    );
    assert.equal(second.findById("bairro", row.id, municipalityId), null);
    assert.equal(template.findById("bairro", row.id, municipalityId), null);
  });

  test("impede remoção de registro ainda referenciado", () => {
    const database = factory();
    assertCode(
      () => database.delete("municipio", "city-a", "pref-a"),
      "PERSISTENCE_CHECK_CONFLICT",
    );
  });

  test("traduz remoção ausente como not found, igual ao adapter Prisma", () => {
    const database = factory();
    assert.throws(
      () => database.delete("bairro", "inexistente", "pref-a"),
      (error) =>
        error instanceof PersistenceConstraintError &&
        error.code === "PERSISTENCE_NOT_FOUND" &&
        error.statusCode === 404,
    );
  });

  test("idempotência de visita repete o mesmo registro e barra reenvio divergente", () => {
    const database = createMockDatabase();
    const prefeituraId = "lagoa-de-itaenga";
    const imovel = database.properties.find(
      (item) => item.municipalityId === prefeituraId,
    );
    const ciclo = database.api.ciclos.find(
      (item) => item.municipalityId === prefeituraId,
    );
    assert.ok(imovel && ciclo);
    const expedienteId = "expediente-idempotencia-teste";
    const vinculoId = `vinculo:${imovel.assignedAceId ?? "u-4"}`;
    const unidadeId = imovel.unidadeId;
    database.relational.insert("expediente", prefeituraId, {
      id: expedienteId,
      prefeitura_id: prefeituraId,
      unidade_responsavel_id: unidadeId,
      vinculo_usuario_id: vinculoId,
      data_atividade: "2026-11-20",
      tipo_expediente: "CAMPO",
      status_expediente: "ENCERRADA",
    });
    const visita = {
      id: "visita-idempotencia-teste",
      prefeitura_id: prefeituraId,
      imovel_id: imovel.id,
      ciclo_id: ciclo.id,
      expediente_id: expedienteId,
      modalidade_versao_id: `modalidade:${prefeituraId}:levantamento-indice`,
      autor_id: vinculoId,
      digitador_id: vinculoId,
      acesso: "REALIZADO",
      datas_tentativas: ["2026-11-20"],
    };

    assert.equal(
      database.relational.insertIdempotent(
        "visita",
        prefeituraId,
        "op-teste-001",
        vinculoId,
        visita,
      ).outcome,
      "created",
    );
    const replay = database.relational.insertIdempotent(
      "visita",
      prefeituraId,
      "op-teste-001",
      vinculoId,
      visita,
    );
    assert.equal(replay.outcome, "replayed");
    assert.equal(replay.record.id, visita.id);
    assert.equal(
      database.relational.insertIdempotent(
        "visita",
        prefeituraId,
        "op-teste-001",
        vinculoId,
        { ...visita, acesso: "RECUSA" },
      ).outcome,
      "conflict",
    );
  });
}

describe("contrato de repositórios relacionais in-memory", () => {
  runRepositoryContractTests(makeDatabase);
});
