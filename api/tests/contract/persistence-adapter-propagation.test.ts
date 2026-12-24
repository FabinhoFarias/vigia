import assert from "node:assert/strict";
import test from "node:test";
import { RelationalMockResidentPrivacyRepository } from "../../core/adapters/mock/relational-mock-resident-privacy-repository";
import { createMockDatabase } from "../../database/mock/create-mock-database";
import { PersistenceConstraintError } from "../../database/mock/relational-memory-database";
import { RelationalOperationalWorkflowStore } from "../../database/mock/relational-operational-workflow-store";
import { RelationalMockPlanningCycleWrites } from "../../modules/gestao/adapters/mock/relational-mock-planning-cycle-writes";
import { MockOperationalReportRepository } from "../../modules/gestao/adapters/mock/mock-operational-report-repository";
import { RelationalMockStockRepository } from "../../modules/estoque/adapters/mock/relational-mock-stock-repository";
import { RelationalMockSanitationRepository } from "../../modules/gestao/adapters/mock/relational-mock-sanitation-repository";
import { RelationalMockTerritoryReader } from "../../modules/territorios/adapters/mock/relational-territory-reader";

function assertPersistenceFailure(
  error: unknown,
  code: PersistenceConstraintError["code"],
  statusCode: number,
) {
  assert.ok(error instanceof PersistenceConstraintError);
  assert.equal(error.code, code);
  assert.equal(error.statusCode, statusCode);
}

test("planning e saneamento propagam ausência e FK como erros tipados", async () => {
  const database = createMockDatabase();
  const planning = new RelationalMockPlanningCycleWrites(database);
  const sanitation = new RelationalMockSanitationRepository(database);

  await assert.rejects(planning.listCycles(""), (error) => {
    assertPersistenceFailure(error, "PERSISTENCE_TENANT_REQUIRED", 400);
    return true;
  });
  await assert.rejects(
    planning.updateCycle("lagoa-de-itaenga", " ", { nome: "Inválido" }),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_CHECK_CONFLICT", 400);
      return true;
    },
  );

  await assert.rejects(
    planning.updateCycle("lagoa-de-itaenga", "cycle-missing", {
      nome: "Ciclo inexistente",
    }),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_NOT_FOUND", 404);
      return true;
    },
  );
  await assert.rejects(
    planning.addCycleAction("lagoa-de-itaenga", "cycle-missing", "u-4", {
      title: "Ação inválida",
    } as never),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_FK_CONFLICT", 409);
      return true;
    },
  );
  const recifeCycle = database.relational.findMany("ciclo", "recife")[0];
  assert.ok(recifeCycle);
  const recifeCycleBefore = database.relational.findById(
    "ciclo",
    recifeCycle.id,
    "recife",
  );
  await assert.rejects(
    planning.updateCycle("lagoa-de-itaenga", recifeCycle.id, {
      nome: "Tentativa cross-tenant",
    }),
    (error) => {
      // A store detecta a chave em outro tenant sem permitir a alteração.
      assertPersistenceFailure(error, "PERSISTENCE_TENANT_MISMATCH", 409);
      return true;
    },
  );
  assert.deepEqual(
    database.relational.findById("ciclo", recifeCycle.id, "recife"),
    recifeCycleBefore,
  );
  await assert.rejects(sanitation.listOccurrences(""), (error) => {
    assertPersistenceFailure(error, "PERSISTENCE_TENANT_REQUIRED", 400);
    return true;
  });
  await assert.rejects(
    sanitation.updateStatus("lagoa-de-itaenga", "", "RESOLVIDO", "u-4"),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_CHECK_CONFLICT", 400);
      return true;
    },
  );
  await assert.rejects(
    sanitation.updateStatus(
      "lagoa-de-itaenga",
      "occurrence-missing",
      "RESOLVIDO",
      "u-4",
    ),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_NOT_FOUND", 404);
      return true;
    },
  );
  await assert.rejects(
    sanitation.createOccurrence(
      "lagoa-de-itaenga",
      "u-4",
      {
        tipo: "PONTO_VETORIAL",
        endereco: "Rua de teste",
        territorioId: "bairro-lagoa-centro",
        responsavel: "Equipe de campo",
        prazo: "2026-12-30",
      },
      {
        id: "bairro-lagoa-centro",
        municipalityId: "lagoa-de-itaenga",
        nome: "Centro",
        secretariaId: "secretaria-inexistente",
      },
    ),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_FK_CONFLICT", 409);
      return true;
    },
  );
  await assert.rejects(
    sanitation.createOccurrence(
      "lagoa-de-itaenga",
      "u-4",
      {
        tipo: "PONTO_VETORIAL",
        endereco: "Rua de teste",
        territorioId: "bairro-recife-centro",
        responsavel: "Equipe de campo",
        prazo: "2026-12-30",
      },
      {
        id: "bairro-recife-centro",
        municipalityId: "recife",
        nome: "Centro",
        secretariaId: "secretaria-recife",
      },
    ),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_TENANT_MISMATCH", 409);
      return true;
    },
  );
});

test("seed operacional não escolhe autor implícito para compor registros", () => {
  const database = createMockDatabase();
  assert.throws(
    () =>
      new RelationalOperationalWorkflowStore(database, {
        cycleActions: [
          {
            id: "seed-action-without-author",
            municipalityId: "lagoa-de-itaenga",
            cycleId: "ciclo-2026-6",
          },
        ],
      }),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_FK_CONFLICT", 409);
      return true;
    },
  );
});

test("relatórios rejeitam IDs vazios e não sintetizam campos de origem", async () => {
  const properties = {
    async list() {
      return [
        {
          id: "property-1",
          municipalityId: "lagoa-de-itaenga",
        },
      ];
    },
  };
  const store = {
    async visits() {
      return [
        {
          id: undefined,
          municipalityId: "lagoa-de-itaenga",
          imovelId: "property-1",
          aceId: "u-4",
          cicloId: "ciclo-1",
        },
      ];
    },
    async returns() {
      return [];
    },
  };
  const reports = new MockOperationalReportRepository(
    properties as never,
    store as never,
  );

  await assert.rejects(
    reports.snapshot({ municipalityId: "lagoa-de-itaenga", cycleId: "" }),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_CHECK_CONFLICT", 400);
      return true;
    },
  );
  await assert.rejects(
    reports.snapshot({
      municipalityId: "lagoa-de-itaenga",
      cycleId: "ciclo-1",
    }),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_CHECK_CONFLICT", 409);
      return true;
    },
  );
  await assert.rejects(reports.snapshot({ municipalityId: "" }), (error) => {
    assertPersistenceFailure(error, "PERSISTENCE_TENANT_REQUIRED", 400);
    return true;
  });
});

test("território, estoque e privacidade propagam escopo e IDs inválidos", async () => {
  const database = createMockDatabase();
  const territories = new RelationalMockTerritoryReader(database);
  const stock = new RelationalMockStockRepository(database);
  const privacy = new RelationalMockResidentPrivacyRepository(database);

  await assert.rejects(territories.get("", "territory-1"), (error) => {
    assertPersistenceFailure(error, "PERSISTENCE_TENANT_REQUIRED", 400);
    return true;
  });
  const neighborhood = database.relational.findMany(
    "bairro",
    "lagoa-de-itaenga",
  )[0];
  assert.ok(neighborhood);
  database.relational.update("bairro", neighborhood.id, "lagoa-de-itaenga", {
    codigo: "",
  });
  await assert.rejects(
    territories.list("lagoa-de-itaenga", "BAIRRO"),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_CHECK_CONFLICT", 409);
      return true;
    },
  );
  await assert.rejects(stock.getProduct("", "product-1"), (error) => {
    assertPersistenceFailure(error, "PERSISTENCE_TENANT_REQUIRED", 400);
    return true;
  });
  await assert.rejects(
    stock.recordMovement(
      "lagoa-de-itaenga",
      "u-4",
      {
        id: "missing-product",
        municipalityId: "lagoa-de-itaenga",
        nome: "Produto ausente",
        saldo: 0,
        unidade: "DOSE",
      },
      { tipo: "ENTRADA", quantidade: 1 } as never,
    ),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_NOT_FOUND", 404);
      return true;
    },
  );
  const localProductIds = new Set(
    database.relational
      .findMany("produto_insumo", "lagoa-de-itaenga")
      .map((product) => product.id),
  );
  const foreignProduct = database.api.estoque.find(
    (product) =>
      product.municipalityId === "recife" && !localProductIds.has(product.id),
  );
  assert.ok(foreignProduct);
  await assert.rejects(
    stock.recordMovement(
      "lagoa-de-itaenga",
      "u-4",
      {
        id: foreignProduct.id,
        municipalityId: foreignProduct.municipalityId,
        nome: foreignProduct.nome,
        saldo: foreignProduct.saldo,
        unidade: foreignProduct.unidade,
      },
      { tipo: "ENTRADA", quantidade: 1 } as never,
    ),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_TENANT_MISMATCH", 409);
      return true;
    },
  );
  await assert.rejects(privacy.residents("", "lagoa-de-itaenga"), (error) => {
    assertPersistenceFailure(error, "PERSISTENCE_CHECK_CONFLICT", 400);
    return true;
  });
  await assert.rejects(privacy.residents("property-1", "recife"), (error) => {
    assertPersistenceFailure(error, "PERSISTENCE_TENANT_MISMATCH", 409);
    return true;
  });
  const resident = database.relational.findMany(
    "morador_responsavel",
    "lagoa-de-itaenga",
  )[0];
  assert.ok(resident);
  database.relational.update(
    "morador_responsavel",
    resident.id,
    "lagoa-de-itaenga",
    { cpf_cifrado: "" },
  );
  await assert.rejects(
    privacy.residents(String(resident.imovel_id), "lagoa-de-itaenga"),
    (error) => {
      assertPersistenceFailure(error, "PERSISTENCE_CHECK_CONFLICT", 409);
      return true;
    },
  );
});
