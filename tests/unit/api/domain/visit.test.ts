import assert from "node:assert/strict";
import test from "node:test";
import { Visit } from "../../../../api/backend/domain/field-operations/visit";
import { DomainError } from "../../../../api/backend/domain/shared/domain-error";

const visitRecord = {
  id: "visita-1",
  municipalityId: "prefeitura-a",
  propertyId: "imovel-1",
  cycleId: "ciclo-1",
  aceId: "ace-1",
  outcome: "REALIZADO" as const,
  attemptDates: ["2026-11-19", "2026-11-17", "2026-11-19"],
};

test("visita organiza datas de tentativa, sem duplicatas", () => {
  const visit = Visit.rehydrate(visitRecord);
  assert.deepEqual(visit.attemptDates, ["2026-11-17", "2026-11-19"]);
  visit.addAttemptDate("2026-11-22");
  assert.deepEqual(visit.toRecord().attemptDates, [
    "2026-11-17",
    "2026-11-19",
    "2026-11-22",
  ]);
});

test("visita rejeita data impossível, resultado e identidade incompletos", () => {
  assert.throws(
    () => Visit.rehydrate({ ...visitRecord, attemptDates: ["2026-02-30"] }),
    DomainError,
  );
  assert.throws(
    () => Visit.rehydrate({ ...visitRecord, outcome: "OUTRO" as never }),
    DomainError,
  );
  assert.throws(
    () => Visit.rehydrate({ ...visitRecord, aceId: " " }),
    DomainError,
  );
});
