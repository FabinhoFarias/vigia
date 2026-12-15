import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { InMemoryDomainEventBus } from "@/api/core/adapters/mock/in-memory-domain-event-bus";
import {
  ACTIVE_READ_CACHE_TTL_MS,
  CLOSED_READ_CACHE_TTL_MS,
  ScopedReadCache,
} from "@/api/core/adapters/cache/scoped-read-cache";

describe("ScopedReadCache", () => {
  test("respects TTL and isolates tenants and cycles", () => {
    let now = 1_000;
    const cache = new ScopedReadCache(() => now);
    cache.set(
      "itaenga",
      { total: 3 },
      { tenantId: "lagoa-de-itaenga", cycleId: "ativo" },
      ACTIVE_READ_CACHE_TTL_MS,
    );
    cache.set(
      "recife",
      { total: 9 },
      { tenantId: "recife", cycleId: "ativo" },
      CLOSED_READ_CACHE_TTL_MS,
    );
    assert.deepEqual(cache.get("itaenga"), { total: 3 });
    assert.equal(cache.get<{ total: number }>("recife")?.total, 9);
    now += ACTIVE_READ_CACHE_TTL_MS + 1;
    assert.equal(cache.get("itaenga"), undefined);
    assert.equal(cache.get<{ total: number }>("recife")?.total, 9);
  });

  test("invalida o ciclo da prefeitura ao receber VisitRecorded", async () => {
    const cache = new ScopedReadCache();
    const bus = new InMemoryDomainEventBus();
    bus.subscribe("VisitRecorded", (event) => {
      const cycleId = String(event.payload.cycleId ?? "");
      if (cycleId) cache.invalidateTenantCycle(event.prefeituraId, cycleId);
    });
    cache.set("target", 1, {
      tenantId: "lagoa-de-itaenga",
      cycleId: "ciclo-1",
    });
    cache.set("other-cycle", 2, {
      tenantId: "lagoa-de-itaenga",
      cycleId: "ciclo-2",
    });
    cache.set("other-tenant", 3, { tenantId: "recife", cycleId: "ciclo-1" });
    await bus.publish({
      eventId: "event-1",
      eventName: "VisitRecorded",
      occurredAt: new Date().toISOString(),
      plataformaId: "platform-1",
      prefeituraId: "lagoa-de-itaenga",
      payload: { cycleId: "ciclo-1" },
    });
    assert.equal(cache.get("target"), undefined);
    assert.equal(cache.get("other-cycle"), 2);
    assert.equal(cache.get("other-tenant"), 3);
  });
});
