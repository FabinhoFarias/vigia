import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  DEFAULT_MUNICIPAL_TIME_ZONE,
  municipalYear,
  resolveMunicipalTimeZone,
} from "../../../core/domain/brazil-date-time";

test("fuso municipal inválido ou ausente usa America/Sao_Paulo; override válido é respeitado", () => {
  assert.equal(DEFAULT_MUNICIPAL_TIME_ZONE, "America/Sao_Paulo");
  assert.equal(resolveMunicipalTimeZone(undefined), "America/Sao_Paulo");
  assert.equal(
    resolveMunicipalTimeZone("not-a-time-zone"),
    "America/Sao_Paulo",
  );
  assert.equal(resolveMunicipalTimeZone("America/Recife"), "America/Recife");
});

test("a virada local de 31/12 para 01/01 troca o ano municipal", () => {
  const justBeforeMidnight = new Date("2027-01-01T02:59:59.000Z");
  const midnight = new Date("2027-01-01T03:00:00.000Z");
  assert.equal(municipalYear(justBeforeMidnight, "America/Sao_Paulo"), 2026);
  assert.equal(municipalYear(midnight, "America/Sao_Paulo"), 2027);
  assert.equal(
    municipalYear(new Date("2026-12-31T13:30:00.000Z"), "Pacific/Kiritimati"),
    2027,
  );
});

test("contrato de provisionamento cria seis bimestres somente para ano vazio e usa conflito idempotente composto", async () => {
  const source = await readFile(
    new URL(
      "../../../database/prisma-adapters/prisma-planning-cycle-repository.ts",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(source, /Array\.from\(\{ length: 6 \}/);
  assert.match(source, /periodo_inicio: databaseDate\(year, number \* 2, 1\)/);
  assert.match(source, /if \(existing\.length === 0\)/);
  assert.match(source, /conflictOn: \["prefeitura_id", "id"\]/);
  assert.match(source, /cyclesModel\.upsert\(/);
  assert.match(source, /update: \{\}/);
});
