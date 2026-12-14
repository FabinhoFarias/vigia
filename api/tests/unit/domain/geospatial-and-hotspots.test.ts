import assert from "node:assert/strict";
import test from "node:test";
import {
  eventsWithinRadiusAndWindow,
  isCoordinateWithinBounds,
} from "../../../modules/territorios/domain/geospatial";
import {
  mockMapBounds,
  mockLocationEvents,
} from "../../../database/mock/data/hotspots";

const bounds = mockMapBounds["lagoa-de-itaenga"];

test("rejeita coordenadas inválidas e fora dos limites municipais", () => {
  for (const point of [
    { latitude: 0, longitude: 0 },
    { latitude: Number.NaN, longitude: -35.29 },
    { latitude: 91, longitude: 0 },
    { latitude: -8.1, longitude: -35.29 },
    { latitude: -7.94, longitude: -34.9 },
  ])
    assert.equal(isCoordinateWithinBounds(point, bounds), false);
  assert.equal(
    isCoordinateWithinBounds({ latitude: -7.94, longitude: -35.29 }, bounds),
    true,
  );
});

test("hotspots respeitam raio geográfico e janela temporal", () => {
  const events = mockLocationEvents.filter(
    (event) => event.municipalityId === "lagoa-de-itaenga",
  );
  const nearby = eventsWithinRadiusAndWindow(
    events,
    { latitude: -7.944, longitude: -35.284 },
    250,
    {
      start: "2026-11-22T10:00:00-03:00",
      end: "2026-11-22T10:30:00-03:00",
    },
  );
  assert.deepEqual(
    nearby.map((event) => event.kind),
    ["foco"],
  );
  assert.throws(
    () =>
      eventsWithinRadiusAndWindow(
        events,
        { latitude: -7.944, longitude: -35.284 },
        -1,
        {
          start: "2026-11-22T11:00:00Z",
          end: "2026-11-22T10:00:00Z",
        },
      ),
    RangeError,
  );
});
