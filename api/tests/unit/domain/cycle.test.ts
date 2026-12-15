import assert from "node:assert/strict";
import test from "node:test";
import {
  Cycle,
  normalizeCycleId,
  resolveCycleId,
} from "../../../modules/gestao/domain/cycle";
import { DomainError } from "../../../../api/core/domain/domain-error";

const cycleRecord = {
  id: "ciclo-1",
  municipalityId: "prefeitura-a",
  nome: "Janeiro–fevereiro / 2026",
  inicio: "2026-01-01",
  fim: "2026-02-28",
  status: "PLANEJADO",
  atividades: ["Levantamento de índice"],
};

test("ciclo valida o período e copia as atividades", () => {
  const cycle = Cycle.rehydrate({
    ...cycleRecord,
    atividades: [...cycleRecord.atividades],
  });
  assert.deepEqual(cycle.toRecord().atividades, cycleRecord.atividades);
  assert.throws(
    () => Cycle.rehydrate({ ...cycleRecord, fim: "2026-02-30" }),
    DomainError,
  );
  assert.throws(
    () => Cycle.rehydrate({ ...cycleRecord, inicio: "2026-03-01" }),
    DomainError,
  );
});

test("ciclo permite atualizar período válido e publicar", () => {
  const cycle = Cycle.rehydrate(cycleRecord);
  cycle.update({ nome: "Ciclo revisado", atividades: ["Tratamento"] });
  cycle.publish();
  assert.equal(cycle.nome, "Ciclo revisado");
  assert.equal(cycle.status, "ATIVO");
  assert.deepEqual(cycle.atividades, ["Tratamento"]);
});

test("ciclo encerrado é somente leitura", () => {
  const cycle = Cycle.rehydrate({ ...cycleRecord, status: "ENCERRADO" });
  assert.throws(
    () => cycle.update({ nome: "Alteração" }),
    (error) => error instanceof DomainError && error.code === "CYCLE_CLOSED",
  );
  assert.throws(
    () => cycle.publish(),
    (error) => error instanceof DomainError && error.code === "CYCLE_CLOSED",
  );
});

test("normaliza e resolve chaves públicas para o ciclo canônico do tenant", () => {
  assert.equal(normalizeCycleId("2026-6"), "ciclo-2026-6");
  assert.equal(normalizeCycleId("ciclo-2026-6"), "ciclo-2026-6");
  assert.equal(normalizeCycleId("recife-ciclo-2026-6"), "recife-ciclo-2026-6");
  assert.equal(normalizeCycleId("  "), undefined);

  const cycles = [
    { id: "ciclo-2026-6", municipalityId: "lagoa", inicio: "2026-11-01" },
    {
      id: "recife-ciclo-2026-6",
      municipalityId: "recife",
      inicio: "2026-11-01",
    },
  ];
  assert.equal(resolveCycleId("2026-6", cycles, "lagoa"), "ciclo-2026-6");
  assert.equal(
    resolveCycleId("2026-6", cycles, "recife"),
    "recife-ciclo-2026-6",
  );
  assert.equal(resolveCycleId("2026-6", cycles, "missing"), undefined);
});
