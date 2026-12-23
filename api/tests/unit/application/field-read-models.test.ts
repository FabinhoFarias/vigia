import assert from "node:assert/strict";
import { test } from "node:test";
import type { OperationalRecord } from "../../../core/domain/operational-record";
import {
  FieldReadModels,
  isVisitWithinCycleWindow,
  type FieldCycleWindow,
} from "../../../modules/campo/application/field-read-models";

test("filtra visitas pela janela inclusiva do ciclo e limita o ciclo ativo à referência", () => {
  const active: FieldCycleWindow = {
    id: "active",
    municipalityId: "m1",
    inicio: "2026-11-01",
    fim: "2026-12-31",
    status: "ATIVO",
  };
  const closed: FieldCycleWindow = {
    ...active,
    id: "closed",
    inicio: "2026-09-01",
    fim: "2026-10-31",
    status: "ENCERRADO",
  };
  const visit = (visitadoEm: string) =>
    ({ id: visitadoEm, visitadoEm }) as OperationalRecord;

  assert.equal(
    isVisitWithinCycleWindow(visit("2026-11-01"), active, "2026-12-15"),
    true,
  );
  assert.equal(
    isVisitWithinCycleWindow(visit("2026-12-15"), active, "2026-12-15"),
    true,
  );
  assert.equal(
    isVisitWithinCycleWindow(visit("2026-12-16"), active, "2026-12-15"),
    false,
  );
  assert.equal(
    isVisitWithinCycleWindow(visit("2026-10-31"), active, "2026-12-15"),
    false,
  );
  assert.equal(
    isVisitWithinCycleWindow(visit("2026-10-31"), closed, "2026-12-15"),
    true,
  );
  assert.equal(
    isVisitWithinCycleWindow(visit("2026-11-01"), closed, "2026-12-15"),
    false,
  );
});

test("índices de visitas são compartilhados e invalidados após gravação", async () => {
  const cycle: FieldCycleWindow = {
    id: "active",
    municipalityId: "m1",
    inicio: "2026-11-01",
    fim: "2026-12-31",
    status: "ATIVO",
  };
  let visits: OperationalRecord[] = [
    {
      id: "old",
      imovelId: "property-1",
      cicloId: cycle.id,
      acesso: "FECHADO",
      dataAtividade: "2026-12-10",
      visitadoEm: "2026-12-10T10:00:00-03:00",
    },
  ];
  let reads = 0;
  const readModels = new FieldReadModels({
    aceOperations: {
      visits: async () => {
        reads += 1;
        return visits;
      },
      visit: async () => null,
    },
    propertyQueries: {
      list: { execute: async () => [] },
      get: { execute: async () => null },
    },
    cycles: async () => [cycle],
    cycleKeyForId: async () => "2026-6",
  });

  assert.equal(
    (await readModels.latestVisitIndexByProperty("m1")).get("property-1")?.id,
    "old",
  );
  assert.equal(
    (await readModels.visitIndexByPropertyAndCycle("m1")).get("property-1")?.[
      "2026-6"
    ]?.id,
    "old",
  );
  assert.equal(reads, 1, "os dois read models compartilham uma leitura");

  visits = [
    ...visits,
    {
      id: "new",
      imovelId: "property-1",
      cicloId: cycle.id,
      acesso: "REALIZADO",
      dataAtividade: "2026-12-15",
      visitadoEm: "2026-12-15T10:00:00-03:00",
    },
  ];
  readModels.invalidateVisitIndexes("m1");
  assert.equal(
    (await readModels.latestVisitIndexByProperty("m1")).get("property-1")?.id,
    "new",
  );
  assert.equal(
    (await readModels.visitIndexByPropertyAndCycle("m1")).get("property-1")?.[
      "2026-6"
    ]?.id,
    "new",
  );
  assert.equal(reads, 2);
});

test("não atribui visita sem ciclo ao ciclo ativo por fallback", async () => {
  const cycle: FieldCycleWindow = {
    id: "active",
    municipalityId: "m1",
    inicio: "2026-11-01",
    fim: "2026-12-31",
    status: "ATIVO",
  };
  const visits = [
    { id: "without-cycle", imovelId: "property-1", visitadoEm: "2026-12-10" },
    {
      id: "in-cycle",
      imovelId: "property-1",
      cicloId: cycle.id,
      visitadoEm: "2026-12-11",
    },
  ] as OperationalRecord[];
  const readModels = new FieldReadModels({
    aceOperations: {
      visits: async () => visits,
      visit: async () => null,
    },
    propertyQueries: {
      list: { execute: async () => [] },
      get: { execute: async () => null },
    },
    cycles: async () => [cycle],
    cycleKeyForId: async () => "2026-6",
  });

  const selectedCycleVisits = await readModels.visitsInCycle(
    visits,
    "m1",
    cycle.id,
  );
  assert.deepEqual(
    selectedCycleVisits.map((visit) => visit.id),
    ["in-cycle"],
  );
  const allCycleVisits = await readModels.visitsInCycle(visits, "m1");
  assert.deepEqual(
    allCycleVisits.map((visit) => visit.id),
    ["in-cycle"],
  );
});
