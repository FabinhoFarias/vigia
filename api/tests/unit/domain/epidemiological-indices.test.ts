import assert from "node:assert/strict";
import test from "node:test";
import { calculateEpidemiologicalIndices } from "../../../modules/territorios/domain/epidemiological-indices";

test("IIP e IB arredondam para uma casa e tratam denominador zero", () => {
  assert.deepEqual(
    calculateEpidemiologicalIndices({
      propertiesWorked: 0,
      positiveProperties: 0,
      positiveContainers: 0,
    }),
    { iip: 0, ib: 0, risk: "SATISFATORIO" },
  );
  assert.deepEqual(
    calculateEpidemiologicalIndices({
      propertiesWorked: 6,
      positiveProperties: 1,
      positiveContainers: 2,
    }),
    { iip: 16.7, ib: 33.3, risk: "RISCO_SURTO" },
  );
});

test("classifica as faixas oficiais de risco por IIP", () => {
  assert.equal(
    calculateEpidemiologicalIndices({
      propertiesWorked: 1000,
      positiveProperties: 9,
      positiveContainers: 1,
    }).risk,
    "SATISFATORIO",
  );
  assert.equal(
    calculateEpidemiologicalIndices({
      propertiesWorked: 100,
      positiveProperties: 1,
      positiveContainers: 1,
    }).risk,
    "ALERTA",
  );
  assert.equal(
    calculateEpidemiologicalIndices({
      propertiesWorked: 1000,
      positiveProperties: 39,
      positiveContainers: 1,
    }).risk,
    "ALERTA",
  );
  assert.equal(
    calculateEpidemiologicalIndices({
      propertiesWorked: 100,
      positiveProperties: 4,
      positiveContainers: 1,
    }).risk,
    "RISCO_SURTO",
  );
});

test("rejeita contagens impossíveis", () => {
  assert.throws(
    () =>
      calculateEpidemiologicalIndices({
        propertiesWorked: 1,
        positiveProperties: 2,
        positiveContainers: 0,
      }),
    RangeError,
  );
  assert.throws(
    () =>
      calculateEpidemiologicalIndices({
        propertiesWorked: -1,
        positiveProperties: 0,
        positiveContainers: 0,
      }),
    RangeError,
  );
});
