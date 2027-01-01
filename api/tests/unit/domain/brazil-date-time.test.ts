import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MUNICIPAL_TIME_ZONE,
  municipalDateIso,
  municipalYear,
  resolveMunicipalTimeZone,
} from "../../../core/domain/brazil-date-time";

test("usa Brasília como fallback para fuso ausente ou inválido", () => {
  assert.equal(DEFAULT_MUNICIPAL_TIME_ZONE, "America/Sao_Paulo");
  assert.equal(
    resolveMunicipalTimeZone(undefined),
    DEFAULT_MUNICIPAL_TIME_ZONE,
  );
  assert.equal(
    resolveMunicipalTimeZone("fuso-invalido"),
    DEFAULT_MUNICIPAL_TIME_ZONE,
  );
});

test("aceita o fuso configurado pela prefeitura", () => {
  const instant = new Date("2026-12-31T16:00:00.000Z");
  assert.equal(municipalDateIso(instant, "Asia/Tokyo"), "2027-01-01");
  assert.equal(municipalYear(instant, "Asia/Tokyo"), 2027);
  assert.equal(municipalDateIso(instant), "2026-12-31");
});

test("resolve o ano municipal correto na virada de 31/12 para 01/01", () => {
  assert.equal(municipalYear(new Date("2027-01-01T02:59:00.000Z")), 2026);
  assert.equal(municipalYear(new Date("2027-01-01T03:01:00.000Z")), 2027);
});
