import assert from "node:assert/strict";
import { test } from "node:test";
import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { Property } from "../../../modules/territorios/domain/property";
import { generateDailyOperationalReport } from "../../../modules/gestao/application/daily-report";
import {
  generateCycleOperationalReport,
  generateWeeklyOperationalReport,
} from "../../../modules/gestao/application/periodic-reports";

const properties = ["p1", "p2", "p3"].map(
  (id, index) =>
    ({
      id,
      municipalityId: "m1",
      street: "Rua",
      number: String(index),
      block: 1,
      neighborhood: "Centro",
      type: "RESIDENCIAL",
      assignedAceId: "ace-1",
    }) as Property,
);
const outcomes = ["REALIZADO", "FECHADO", "RECUSA"] as const;
const visits = outcomes.map(
  (acesso, index) =>
    ({
      id: `v${index}`,
      municipalityId: "m1",
      imovelId: properties[index]!.id,
      aceId: "ace-1",
      cicloId: "c1",
      acesso,
      dataAtividade: `2026-11-${index === 0 ? "22" : index === 1 ? "23" : "24"}T09:00:00.000Z`,
      createdAt: "2026-11-24T09:00:00.000Z",
      formulario: {},
    }) as OperationalRecord,
);
const base = {
  municipalityId: "m1",
  cycleId: "c1",
  aceId: "ace-1",
  assignedProperties: properties,
  returns: [],
  generatedAt: "2026-11-25T00:00:00.000Z",
  generationId: "r1",
};

test("consolidados diário, semanal e de ciclo preservam os resultados em seus limites de data", () => {
  const daily = generateDailyOperationalReport({
    ...base,
    municipalityName: "Município",
    requestedDate: "2026-11-24",
    aceName: "ACE",
    properties,
    visits,
    territories: [],
  });
  const weekly = generateWeeklyOperationalReport({
    ...base,
    visits,
    startDate: "2026-11-23",
    endDate: "2026-11-29",
  });
  const cycle = generateCycleOperationalReport({ ...base, visits });
  assert.equal(daily.visitas, 1);
  assert.equal(daily.rows.length, daily.visitas);
  assert.equal(weekly.visitas, 2);
  assert.equal(
    weekly.concluidas + weekly.fechados + weekly.recusas,
    weekly.visitas,
  );
  assert.equal(cycle.visitas, 3);
  assert.equal(
    cycle.concluidas + cycle.fechados + cycle.recusas,
    cycle.visitas,
  );
});

test("indicadores de infestação e imóveis desocupados são calculados pelos registros", () => {
  const input = {
    ...base,
    visits: [
      {
        id: "positive",
        imovelId: "p1",
        acesso: "REALIZADO",
        formulario: {
          depositosPositivos: { A2: 1, D2: 1 },
          quantidadeTubitos: 1,
          imovelTratado: true,
        },
      },
      {
        id: "vacant",
        imovelId: "p2",
        acesso: "DESOCUPADO",
        formulario: { imovelDesocupado: true },
      },
      { id: "refused", imovelId: "p3", acesso: "RECUSA", formulario: {} },
    ] as OperationalRecord[],
  };
  const report = generateCycleOperationalReport(input);
  assert.equal(report.visitas, 3);
  assert.equal(
    report.concluidas + report.fechados + report.recusas + report.desocupados,
    report.visitas,
  );
  assert.equal(report.desocupados, 1);
  assert.equal(report.totals.focosPositivos, 2);
  assert.equal(report.totals.imoveisPositivos, 1);
  assert.equal(report.totals.iip, 33.33);
  assert.equal(report.totals.ib, 66.67);
  assert.equal(report.totals.samples, 1);
  assert.equal(report.totals.treated, 1);
});
