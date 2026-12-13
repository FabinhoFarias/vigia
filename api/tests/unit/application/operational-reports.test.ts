import assert from "node:assert/strict";
import { test } from "node:test";
import type { Property } from "../../../backend/domain/geography/property";
import type { OperationalRecord } from "../../../backend/domain/shared/operational-record";
import { generateDailyOperationalReport } from "../../../modules/gestao/application/daily-report";
import {
  generateCycleOperationalReport,
  generateWeeklyOperationalReport,
} from "../../../modules/gestao/application/periodic-reports";

const property = (id: string, type = "RESIDENCIAL", block = 1) =>
  ({
    id,
    municipalityId: "lagoa-de-itaenga",
    street: "Rua das Palmeiras",
    number: "10",
    block,
    neighborhood: "Centro",
    type,
    assignedAceId: "ace-1",
  }) as Property;

const visit = (
  id: string,
  propertyId: string,
  date: string,
  outcome: "REALIZADO" | "FECHADO" | "RECUSA" = "REALIZADO",
  deposits = 2,
) =>
  ({
    id,
    municipalityId: "lagoa-de-itaenga",
    imovelId: propertyId,
    aceId: "ace-1",
    cicloId: "cycle-1",
    acesso: outcome,
    dataAtividade: `${date}T09:15:00.000Z`,
    createdAt: `${date}T09:15:00.000Z`,
    formulario: {
      depositos: { A1: deposits },
      quantidadeTubitos: 1,
      imovelInspecionado: true,
      imovelTratado: true,
      larvicida1Tipo: "BTI",
      larvicida1Quantidade: 3,
    },
  }) as OperationalRecord;

const metadata = {
  municipalityId: "lagoa-de-itaenga",
  cycleId: "cycle-1",
  aceId: "ace-1",
  assignedProperties: [property("p1"), property("p2", "COMERCIAL", 2)],
  returns: [],
  generatedAt: "2026-12-13T12:00:00.000Z",
  generationId: "report-1",
};

test("boletim diário gera as linhas e totais diretamente dos registros", () => {
  const report = generateDailyOperationalReport({
    ...metadata,
    municipalityName: "Lagoa de Itaenga",
    requestedDate: "2026-11-19",
    aceName: "ACE Um",
    properties: metadata.assignedProperties,
    visits: [
      visit("v1", "p1", "2026-11-19"),
      visit("v2", "p2", "2026-11-19", "RECUSA", 4),
    ],
    territories: [{ nome: "Centro", zona: "Urbana" }],
  });
  assert.equal(report.data, "2026-11-19");
  assert.equal(report.visitas, 2);
  assert.equal(report.rows.length, 2);
  assert.equal(report.totals.inspectedDeposits, 6);
  assert.equal(report.metadata.agente, "ACE Um");
  assert.equal(report.rows[0]?.[7], "RES");
});

test("relatório semanal aplica período e mantém cobertura entre zero e cem", () => {
  const report = generateWeeklyOperationalReport({
    ...metadata,
    visits: [
      visit("v1", "p1", "2026-11-17"),
      visit("v2", "p2", "2026-11-19", "FECHADO"),
      visit("v3", "p1", "2026-11-24"),
    ],
    startDate: "2026-11-16",
    endDate: "2026-11-22",
  });
  assert.equal(report.visitas, 2);
  assert.equal(report.periodo, "2026-11-16/2026-11-22");
  assert.ok(report.cobertura >= 0 && report.cobertura <= 100);
  assert.equal(report.dias.length, 2);
});

test("relatório de ciclo não contabiliza mais de uma visita por imóvel na cobertura", () => {
  const report = generateCycleOperationalReport({
    ...metadata,
    visits: [
      visit("v1", "p1", "2026-11-17"),
      visit("v2", "p1", "2026-11-18"),
      visit("v3", "p2", "2026-11-19"),
    ],
  });
  assert.equal(report.visitas, 3);
  assert.equal(report.cobertura, 100);
  assert.equal(report.cicloId, "cycle-1");
});
