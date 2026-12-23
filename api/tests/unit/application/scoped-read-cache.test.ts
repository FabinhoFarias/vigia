import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { InMemoryDomainEventBus } from "@/api/core/adapters/mock/in-memory-domain-event-bus";
import {
  ACTIVE_READ_CACHE_TTL_MS,
  CLOSED_READ_CACHE_TTL_MS,
  ScopedReadCache,
  resolveReadCacheTtlMs,
} from "@/api/core/adapters/cache/scoped-read-cache";
import { buildReadCacheKey } from "@/api/core/adapters/http/scoped-read-response";

describe("ScopedReadCache", () => {
  test("respects TTL and isolates tenants and cycles", async () => {
    let now = 1_000;
    const cache = new ScopedReadCache(() => now);
    await cache.set(
      "itaenga",
      { total: 3 },
      { tenantId: "lagoa-de-itaenga", cycleId: "ativo" },
      ACTIVE_READ_CACHE_TTL_MS,
    );
    await cache.set(
      "recife",
      { total: 9 },
      { tenantId: "recife", cycleId: "ativo" },
      CLOSED_READ_CACHE_TTL_MS,
    );
    assert.deepEqual(await cache.get("itaenga"), { total: 3 });
    assert.equal((await cache.get<{ total: number }>("recife"))?.total, 9);
    now += ACTIVE_READ_CACHE_TTL_MS + 1;
    assert.equal(await cache.get("itaenga"), undefined);
    assert.equal((await cache.get<{ total: number }>("recife"))?.total, 9);
  });

  test("chave separa tenant, ciclo, papel, recorte e assinatura da política", () => {
    const base = {
      scope: {
        tenantId: "tenant-a",
        cycleId: "cycle-1",
        role: "AGENTE_CAMPO",
        visibilityScope: "ace-1",
        policyVersion: "privacy-v1",
      },
      resource: "property-detail",
      query: { include: "residents" },
    };
    const variants = [
      { ...base, scope: { ...base.scope, tenantId: "tenant-b" } },
      { ...base, scope: { ...base.scope, cycleId: "cycle-2" } },
      { ...base, scope: { ...base.scope, role: "GESTOR" } },
      { ...base, scope: { ...base.scope, visibilityScope: "ace-2" } },
      { ...base, scope: { ...base.scope, policyVersion: "privacy-v2" } },
    ];
    const keys = [base, ...variants].map(buildReadCacheKey);
    assert.equal(new Set(keys).size, keys.length);
  });

  test("invalida o ciclo da prefeitura ao receber VisitRecorded", async () => {
    const cache = new ScopedReadCache();
    const bus = new InMemoryDomainEventBus();
    bus.subscribe("VisitRecorded", async (event) => {
      const cycleId = String(event.payload.cycleId ?? "");
      if (cycleId)
        await cache.invalidateTenantCycle(event.prefeituraId, cycleId);
    });
    await cache.set("target", 1, {
      tenantId: "lagoa-de-itaenga",
      cycleId: "ciclo-1",
    });
    await cache.set("other-cycle", 2, {
      tenantId: "lagoa-de-itaenga",
      cycleId: "ciclo-2",
    });
    await cache.set("other-tenant", 3, {
      tenantId: "recife",
      cycleId: "ciclo-1",
    });
    await bus.publish({
      eventId: "event-1",
      eventName: "VisitRecorded",
      occurredAt: new Date().toISOString(),
      plataformaId: "platform-1",
      prefeituraId: "lagoa-de-itaenga",
      payload: { cycleId: "ciclo-1" },
    });
    assert.equal(await cache.get("target"), undefined);
    assert.equal(await cache.get("other-cycle"), 2);
    assert.equal(await cache.get("other-tenant"), 3);
  });

  test("permite TTL explícito por tipo de ciclo e invalida todas as leituras do tenant", async () => {
    assert.equal(
      resolveReadCacheTtlMs(false, {
        API_READ_CACHE_ACTIVE_TTL_SECONDS: "45",
      }),
      45_000,
    );
    assert.equal(
      resolveReadCacheTtlMs(true, {
        API_READ_CACHE_CLOSED_TTL_SECONDS: "120",
      }),
      120_000,
    );
    assert.throws(
      () =>
        resolveReadCacheTtlMs(false, {
          API_READ_CACHE_ACTIVE_TTL_SECONDS: "0",
        }),
      /inteiro de segundos positivo/,
    );

    const cache = new ScopedReadCache();
    await cache.set("tenant-a-role-1", 1, { tenantId: "tenant-a" });
    await cache.set("tenant-a-role-2", 2, { tenantId: "tenant-a" });
    await cache.set("tenant-b-role-1", 3, { tenantId: "tenant-b" });
    await cache.invalidateTenant("tenant-a");
    assert.equal(await cache.get("tenant-a-role-1"), undefined);
    assert.equal(await cache.get("tenant-a-role-2"), undefined);
    assert.equal(await cache.get("tenant-b-role-1"), 3);
  });
});
