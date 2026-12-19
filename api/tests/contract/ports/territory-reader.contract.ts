import assert from "node:assert/strict";
import { test } from "node:test";
import type { TerritoryReader } from "../../../modules/territorios/application/territory-reader";

export function territoryReaderContract(factory: () => TerritoryReader) {
  test("territory reader keeps reads within municipality", async () => {
    const reader = factory();
    const territories = await reader.listTerritories("lagoa-de-itaenga");
    assert.ok(territories.length > 0);
    assert.ok(
      territories.every(
        (territory) => territory.municipalityId === "lagoa-de-itaenga",
      ),
    );
    assert.equal(await reader.get("recife", territories[0]!.id), null);
    const publicTerritories = await reader.list("lagoa-de-itaenga");
    assert.ok(publicTerritories.length > 0);
    assert.ok(
      publicTerritories.every(
        (territory) => territory.municipalityId === "lagoa-de-itaenga",
      ),
    );
    const events = await reader.listLocationEvents("recife");
    assert.ok(events.every((event) => event.municipalityId === "recife"));
    const bounds = await reader.mapBounds("recife");
    if (bounds)
      assert.ok(
        Number.isFinite(bounds.minLat) && Number.isFinite(bounds.maxLon),
      );
  });
}
