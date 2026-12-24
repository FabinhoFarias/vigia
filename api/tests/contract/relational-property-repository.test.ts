import assert from "node:assert/strict";
import { test } from "node:test";
import { MockPropertyRepository } from "../../modules/territorios/adapters/mock/mock-property-repository";
import { InMemoryAceOperationsRepository } from "../../modules/campo/adapters/mock/mock-ace-operations-repository";
import { createMockDatabase } from "../../database/mock/create-mock-database";

test("repositório de imóveis consulta as tabelas relacionais e monta a projeção", async () => {
  const database = createMockDatabase();
  const repository = new MockPropertyRepository(database);
  const fixture = database.properties.find(
    (property) =>
      property.municipalityId === "lagoa-de-itaenga" &&
      property.assignedAceId !== null,
  );
  assert.ok(fixture);

  const row = database.relational.findById(
    "imovel",
    fixture.id,
    "lagoa-de-itaenga",
  );
  assert.ok(row);
  const version = database.relational.findMany(
    "versao_cadastro_imovel",
    "lagoa-de-itaenga",
    { imovel_id: fixture.id },
  )[0];
  assert.ok(version);
  database.relational.update(
    "versao_cadastro_imovel",
    version.id,
    "lagoa-de-itaenga",
    { numero: "9999" },
  );

  // A lista antiga é apenas a origem do seed; consultas não a leem depois.
  database.properties.splice(0, database.properties.length);
  const property = await repository.findById(fixture.id, "lagoa-de-itaenga");
  assert.ok(property);
  assert.equal(property.number, "9999");
  assert.equal(property.street, fixture.street);
  assert.equal(property.neighborhood, fixture.neighborhood);
  assert.equal(property.block, fixture.block);
  assert.equal(property.sector, fixture.sector);
  assert.equal(property.assignedAceId, fixture.assignedAceId);
});

test("coordenadas derivadas só aparecem com modo demo explícito", async () => {
  const database = createMockDatabase();
  const fixture = database.properties.find(
    (property) => property.municipalityId === "lagoa-de-itaenga",
  );
  assert.ok(fixture);

  const normalRepository = new MockPropertyRepository(database, false);
  const demoRepository = new MockPropertyRepository(database, true);
  const normal = await normalRepository.findById(
    fixture.id,
    fixture.municipalityId,
  );
  const demo = await demoRepository.findById(
    fixture.id,
    fixture.municipalityId,
  );

  assert.ok(normal);
  assert.ok(demo);
  assert.equal(normal.latitude, undefined);
  assert.equal(normal.longitude, undefined);
  assert.equal(normal.pontoMapa, undefined);
  assert.equal(typeof demo.latitude, "number");
  assert.equal(typeof demo.longitude, "number");
  assert.ok(demo.pontoMapa);
});

test("alterar uma atribuição atualiza a projeção relacional de imóveis", async () => {
  const database = createMockDatabase();
  const properties = new MockPropertyRepository(database);
  const assignments = new InMemoryAceOperationsRepository({}, database);
  const before = await properties.list({
    municipalityId: "lagoa-de-itaenga",
    block: 1,
  });
  assert.ok(before.length > 0);
  assert.ok(before.some((property) => property.assignedAceId === "u-4"));

  await assignments.upsertAssignment(
    {
      quarteiraoId: "quarteirao-1",
      aceId: "u-10",
      cicloId: "ciclo-2026-6",
    },
    "lagoa-de-itaenga",
  );

  const after = await properties.list({
    municipalityId: "lagoa-de-itaenga",
    block: 1,
  });
  assert.ok(after.length > 0);
  assert.ok(after.every((property) => property.assignedAceId === "u-10"));
  const recifeBefore = await properties.list({
    municipalityId: "recife",
    block: 1,
  });
  assert.ok(
    database.relational
      .findMany("planejamento", "lagoa-de-itaenga", {
        ciclo_id: "ciclo-2026-6",
      })
      .some((planning) =>
        database.relational
          .findMany("atribuicao", "lagoa-de-itaenga", {
            planejamento_id: planning.id,
          })
          .some((assignment) => assignment.responsavel_id === "vinculo:u-10"),
      ),
  );

  await assignments.upsertAssignment(
    {
      quarteiraoId: "quarteirao-1",
      aceId: null,
      cicloId: "ciclo-2026-6",
    },
    "lagoa-de-itaenga",
  );
  const cleared = await properties.list({
    municipalityId: "lagoa-de-itaenga",
    block: 1,
  });
  assert.ok(cleared.every((property) => property.assignedAceId === null));
  assert.deepEqual(
    await properties.list({ municipalityId: "recife", block: 1 }),
    recifeBefore,
  );
});

test("lista relacional aplica filtros e escopo municipal", async () => {
  const database = createMockDatabase();
  const repository = new MockPropertyRepository(database);
  const expected = database.properties.filter(
    (property) => property.municipalityId === "recife",
  ).length;
  const recife = await repository.list({ municipalityId: "recife" });
  const ace = recife.find((property) => property.assignedAceId);
  assert.equal(recife.length, expected);
  assert.ok(ace);

  const assigned = await repository.list({
    municipalityId: "recife",
    assignedAceId: ace.assignedAceId ?? undefined,
  });
  assert.ok(assigned.length > 0);
  assert.ok(
    assigned.every((property) => property.assignedAceId === ace.assignedAceId),
  );
  assert.ok(assigned.every((property) => property.municipalityId === "recife"));
  assert.deepEqual(
    await repository.list({
      municipalityId: "lagoa-de-itaenga",
      assignedAceId: "recife-u-4",
    }),
    [],
  );
});

test("gravar visita preserva a projeção cadastral quente de imóveis", async () => {
  const database = createMockDatabase();
  const properties = new MockPropertyRepository(database);
  const operations = new InMemoryAceOperationsRepository(database);
  const fixture = database.properties.find(
    (property) =>
      property.municipalityId === "lagoa-de-itaenga" &&
      property.assignedAceId !== null,
  );
  assert.ok(fixture?.assignedAceId);
  await properties.findById(fixture.id, fixture.municipalityId);
  const projectionRevision = database.relational.propertyProjectionRevision;

  await operations.createVisit(
    {
      imovelId: fixture.id,
      cicloId: "ciclo-2026-6",
      acesso: "REALIZADO",
      dataAtividade: "2026-12-15",
      deposito_A1: 1,
    },
    fixture.assignedAceId,
    fixture.municipalityId,
    "property-cache-visit-001",
  );

  assert.equal(
    database.relational.propertyProjectionRevision,
    projectionRevision,
    "eventos operacionais não devem invalidar a projeção cadastral",
  );
  assert.equal(
    (await properties.findById(fixture.id, fixture.municipalityId))?.number,
    fixture.number,
  );
});
