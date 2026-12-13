import assert from "node:assert/strict";
import { test } from "node:test";
import { Cycle } from "../../../backend/domain/planning/cycle";
import { Visit } from "../../../backend/domain/field-operations/visit";

test("Cycle rejeita período invertido e protege ciclos encerrados", () => {
  assert.throws(() =>
    Cycle.rehydrate({
      id: "c1",
      municipalityId: "p1",
      nome: "Ciclo",
      inicio: "2026-12-01",
      fim: "2026-11-01",
      status: "ATIVO",
      atividades: [],
    }),
  );
  const cycle = Cycle.rehydrate({
    id: "c1",
    municipalityId: "p1",
    nome: "Ciclo",
    inicio: "2026-11-01",
    fim: "2026-12-31",
    status: "ENCERRADO",
    atividades: [],
  });
  assert.throws(() => cycle.publish(), /somente para leitura/);
});

test("Visit mantém datas únicas, ordenadas e no formato ISO", () => {
  const visit = Visit.rehydrate({
    id: "v1",
    municipalityId: "p1",
    propertyId: "i1",
    cycleId: "c1",
    aceId: "u1",
    outcome: "FECHADO",
    attemptDates: ["2026-11-20"],
  });
  visit.addAttemptDate("2026-11-18");
  visit.addAttemptDate("2026-11-20");
  assert.deepEqual(visit.attemptDates, ["2026-11-18", "2026-11-20"]);
  assert.throws(() => visit.addAttemptDate("18/11/2026"));
});
